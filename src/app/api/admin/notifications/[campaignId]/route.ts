import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const patchCampaignSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  body: z.string().trim().min(3).max(2000).optional(),
  actionUrl: z.string().trim().max(300).optional().nullable().or(z.literal("")),
  targetScope: z.enum(["all", "course", "batch", "user"]).optional(),
  targetId: z.string().uuid().optional().nullable().or(z.literal("")),
  scheduledFor: z.string().optional().nullable(),
  status: z.enum(["draft", "scheduled", "sent", "failed"]).optional(),
  sendNow: z.boolean().optional(),
});

async function resolveRecipients(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  targetScope: string,
  targetId: string | null,
): Promise<string[]> {
  let ids: string[] = [];
  if (targetScope === "all") {
    const { data } = await admin.from("profiles").select("id").eq("is_active", true).is("deleted_at", null);
    ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
  } else if (targetScope === "course" && targetId) {
    const { data } = await admin.from("student_enrollments").select("student_id").eq("course_id", targetId);
    ids = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
  } else if (targetScope === "batch" && targetId) {
    const { data } = await admin.from("student_enrollments").select("student_id").eq("batch_id", targetId);
    ids = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
  } else if (targetScope === "user" && targetId) {
    ids = [targetId];
  }
  return Array.from(new Set(ids));
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { campaignId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  if (!uuidSchema.safeParse(params.campaignId).success) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const parsed = patchCampaignSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin
    .from("notification_campaigns")
    .select("*")
    .eq("id", params.campaignId)
    .single();
  if (!prev) {
    return NextResponse.json({ error: "Notification campaign not found" }, { status: 404 });
  }

  const v = parsed.data;
  const nextScope = v.targetScope ?? (prev.target_scope as string);
  const nextTargetId =
    nextScope === "all"
      ? null
      : v.targetId !== undefined
        ? v.targetId || null
        : ((prev.target_id as string | null) ?? null);

  if (nextScope !== "all" && !nextTargetId) {
    return NextResponse.json({ error: `Target ID is required for "${nextScope}" audience.` }, { status: 400 });
  }

  const nextTitle = v.title ?? (prev.title as string);
  const nextBody = v.body ?? (prev.body as string);
  const nextActionUrl =
    v.actionUrl !== undefined ? v.actionUrl || null : ((prev.action_url as string | null) ?? null);

  let nextScheduledFor: string | null = (prev.scheduled_for as string | null) ?? null;
  if (v.scheduledFor !== undefined) {
    if (!v.scheduledFor) {
      nextScheduledFor = null;
    } else {
      const d = new Date(v.scheduledFor);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: "Invalid scheduled time" }, { status: 400 });
      }
      nextScheduledFor = d.toISOString();
    }
  }

  const updates: Record<string, unknown> = {
    title: nextTitle,
    body: nextBody,
    action_url: nextActionUrl,
    target_scope: nextScope,
    target_id: nextTargetId,
    scheduled_for: nextScheduledFor,
  };

  let deliveredCount = 0;

  if (v.sendNow) {
    const recipientIds = await resolveRecipients(admin, nextScope, nextTargetId);
    if (recipientIds.length > 0) {
      const rows = recipientIds.map((uid) => ({
        user_id: uid,
        type: "announcement",
        title: nextTitle,
        body: nextBody,
        action_url: nextActionUrl,
      }));
      const { error: notifErr } = await admin.from("notifications").insert(rows);
      if (notifErr) {
        await admin
          .from("notification_campaigns")
          .update({ status: "failed" })
          .eq("id", params.campaignId);
        return NextResponse.json({ error: notifErr.message }, { status: 500 });
      }
    }
    deliveredCount = recipientIds.length;
    updates.status = "sent";
    updates.recipient_count = recipientIds.length;
    updates.sent_at = new Date().toISOString();
  } else if (v.status !== undefined) {
    updates.status = v.status;
  }

  const { data: updated, error } = await admin
    .from("notification_campaigns")
    .update(updates)
    .eq("id", params.campaignId)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: v.sendNow ? "NOTIFICATION_BROADCAST_SENT" : "NOTIFICATION_UPDATED",
    entityType: "notification_campaigns",
    entityId: params.campaignId,
    previousValues: prev,
    newValues: updates,
  });

  return NextResponse.json({ ok: true, campaign: updated, deliveredCount });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { campaignId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  if (!uuidSchema.safeParse(params.campaignId).success) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin
    .from("notification_campaigns")
    .select("id, title, target_scope, status, recipient_count")
    .eq("id", params.campaignId)
    .single();
  if (!prev) {
    return NextResponse.json({ error: "Notification campaign not found" }, { status: 404 });
  }

  const { error } = await admin
    .from("notification_campaigns")
    .delete()
    .eq("id", params.campaignId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "NOTIFICATION_DELETED",
    entityType: "notification_campaigns",
    entityId: params.campaignId,
    previousValues: prev,
  });

  return NextResponse.json({ ok: true });
}
