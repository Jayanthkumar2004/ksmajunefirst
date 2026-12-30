import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import {
  normalizeOpportunityPayload,
  opportunitySchema,
  OPPORTUNITY_PUBLIC_SELECT,
  OPPORTUNITY_STATUSES,
} from "@/lib/opportunities";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const quickActionSchema = z.object({
  action: z.enum([
    "toggle_publish",
    "toggle_enabled",
    "toggle_featured",
    "toggle_verified",
    "mark_expired",
    "duplicate",
    "set_status",
  ]),
  value: z.union([z.boolean(), z.enum(OPPORTUNITY_STATUSES)]).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: existing, error: fetchErr } = await admin
    .from("opportunities")
    .select(OPPORTUNITY_PUBLIC_SELECT)
    .eq("id", params.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
  }

  // Handle quick toggle / duplicate actions cleanly
  const quick = quickActionSchema.safeParse(raw);
  if (quick.success) {
    const row = existing as unknown as Record<string, unknown>;
    if (quick.data.action === "duplicate") {
      const { id: _id, created_at: _c, updated_at: _u, ...copy } = row;
      void _id;
      void _c;
      void _u;
      const { data: dup, error: dupErr } = await admin
        .from("opportunities")
        .insert({
          ...copy,
          title: `${String(copy.title)} (Copy)`,
          is_published: false,
          is_featured: false,
          created_by: auth.ctx.userId,
        })
        .select(OPPORTUNITY_PUBLIC_SELECT)
        .single();

      if (dupErr) {
        return NextResponse.json({ error: dupErr.message }, { status: 400 });
      }
      await writeAuditLog({
        actorId: auth.ctx.userId,
        action: "opportunity.duplicate",
        entityType: "opportunity",
        entityId: (dup as { id: string }).id,
        metadata: { sourceId: params.id },
      });
      return NextResponse.json({ item: dup }, { status: 201 });
    }

    let updates: Record<string, unknown> = {};
    switch (quick.data.action) {
      case "toggle_publish": {
        const nextVal = typeof quick.data.value === "boolean" ? quick.data.value : !row.is_published;
        if (nextVal && !row.application_url) {
          return NextResponse.json(
            { error: "Add an official application URL before publishing this opportunity." },
            { status: 400 },
          );
        }
        updates = { is_published: nextVal };
        break;
      }
      case "toggle_enabled":
        updates = { is_enabled: typeof quick.data.value === "boolean" ? quick.data.value : !row.is_enabled };
        break;
      case "toggle_featured":
        updates = { is_featured: typeof quick.data.value === "boolean" ? quick.data.value : !row.is_featured };
        break;
      case "toggle_verified": {
        const nextVerified = typeof quick.data.value === "boolean" ? quick.data.value : !row.is_verified;
        updates = {
          is_verified: nextVerified,
          last_verified_at: nextVerified ? new Date().toISOString() : null,
          ...(nextVerified && row.status === "pending_verification" ? { status: "open" } : {}),
        };
        break;
      }
      case "mark_expired":
        updates = { status: "expired" };
        break;
      case "set_status":
        if (typeof quick.data.value === "string") {
          updates = { status: quick.data.value };
        }
        break;
    }

    const { data: updated, error: updErr } = await admin
      .from("opportunities")
      .update(updates)
      .eq("id", params.id)
      .select(OPPORTUNITY_PUBLIC_SELECT)
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: `opportunity.${quick.data.action}`,
      entityType: "opportunity",
      entityId: params.id,
      newValues: updates,
    });
    return NextResponse.json({ item: updated });
  }

  // Full edit update
  const parsed = opportunitySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const payload = normalizeOpportunityPayload(parsed.data);
  const { data: updated, error: updErr } = await admin
    .from("opportunities")
    .update(payload)
    .eq("id", params.id)
    .select(OPPORTUNITY_PUBLIC_SELECT)
    .single();

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "opportunity.update",
    entityType: "opportunity",
    entityId: params.id,
    newValues: { title: payload.title, status: payload.status, is_published: payload.is_published },
  });

  return NextResponse.json({ item: updated });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("opportunities")
    .select("id, title, company_name")
    .eq("id", params.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
  }

  const { error } = await admin.from("opportunities").delete().eq("id", params.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "opportunity.delete",
    entityType: "opportunity",
    entityId: params.id,
    previousValues: existing as Record<string, unknown>,
  });

  return NextResponse.json({ ok: true });
}
