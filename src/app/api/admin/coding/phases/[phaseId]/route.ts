import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchPhaseSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isEnabled: z.boolean().optional(),
  isPublished: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { phaseId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchPhaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin
    .from("coding_phases")
    .select("*")
    .eq("id", params.phaseId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!prev) {
    return NextResponse.json({ error: "Coding phase not found" }, { status: 404 });
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description || null;
  if (parsed.data.difficulty !== undefined) updates.difficulty = parsed.data.difficulty;
  if (parsed.data.sortOrder !== undefined) updates.sort_order = parsed.data.sortOrder;
  if (parsed.data.isEnabled !== undefined) updates.is_enabled = parsed.data.isEnabled;
  if (parsed.data.isPublished !== undefined) updates.is_published = parsed.data.isPublished;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ phase: prev });
  }

  const { data: updated, error } = await admin
    .from("coding_phases")
    .update(updates)
    .eq("id", params.phaseId)
    .select("*")
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: error?.message || "Failed to update coding phase" }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "CODING_PHASE_UPDATED",
    entityType: "coding_phases",
    entityId: params.phaseId,
    previousValues: {
      name: prev.name,
      difficulty: prev.difficulty,
      sort_order: prev.sort_order,
      is_enabled: prev.is_enabled,
      is_published: prev.is_published,
    },
    newValues: updates,
  });

  return NextResponse.json({ phase: updated });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { phaseId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const admin = createSupabaseAdminClient();

  const { data: prev } = await admin
    .from("coding_phases")
    .select("*")
    .eq("id", params.phaseId)
    .maybeSingle();

  if (!prev) {
    return NextResponse.json({ error: "Coding phase not found" }, { status: 404 });
  }

  // Safely detach coding questions first so zero questions or student submissions are lost!
  await admin
    .from("coding_problems")
    .update({ phase_id: null })
    .eq("phase_id", params.phaseId);

  if (permanent) {
    if (!auth.ctx.roles.includes("super_admin")) {
      return NextResponse.json(
        { error: "Only Super Admins can permanently delete coding phases." },
        { status: 403 },
      );
    }
    const { error } = await admin.from("coding_phases").delete().eq("id", params.phaseId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  } else {
    const { error } = await admin
      .from("coding_phases")
      .update({
        deleted_at: new Date().toISOString(),
        is_enabled: false,
        is_published: false,
      })
      .eq("id", params.phaseId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: permanent ? "CODING_PHASE_PERMANENTLY_DELETED" : "CODING_PHASE_DELETED",
    entityType: "coding_phases",
    entityId: params.phaseId,
    previousValues: { name: prev.name, difficulty: prev.difficulty },
  });

  return NextResponse.json({ ok: true, mode: permanent ? "permanent" : "soft" });
}
