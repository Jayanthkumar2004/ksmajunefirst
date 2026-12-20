import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const campaignSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(3).max(2000),
  actionUrl: z.string().trim().max(300).optional().or(z.literal("")),
  targetScope: z.enum(["all", "course", "batch", "user"]),
  targetId: z.string().uuid().optional().or(z.literal("")),
  scheduledFor: z.string().optional().nullable(),
  saveAsDraft: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = campaignSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const { title, body, actionUrl, targetScope, targetId, scheduledFor, saveAsDraft } = parsed.data;
  if (targetScope !== "all" && !targetId) {
    return NextResponse.json({ error: `Target ID is required for "${targetScope}" audience.` }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const isDraft = Boolean(saveAsDraft);
  const scheduledDate = scheduledFor ? new Date(scheduledFor) : null;
  if (scheduledDate && Number.isNaN(scheduledDate.getTime())) {
    return NextResponse.json({ error: "Invalid scheduled time" }, { status: 400 });
  }
  const scheduledIso = scheduledDate ? scheduledDate.toISOString() : null;
  const isScheduled = !isDraft && Boolean(scheduledDate && scheduledDate.getTime() > Date.now());
  const status = isDraft ? "draft" : isScheduled ? "scheduled" : "sent";

  // Resolve target recipients
  let recipientIds: string[] = [];
  if (status === "sent") {
    if (targetScope === "all") {
      const { data } = await admin.from("profiles").select("id").eq("is_active", true).is("deleted_at", null);
      recipientIds = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
    } else if (targetScope === "course" && targetId) {
      const { data } = await admin.from("student_enrollments").select("student_id").eq("course_id", targetId);
      recipientIds = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
    } else if (targetScope === "batch" && targetId) {
      const { data } = await admin.from("student_enrollments").select("student_id").eq("batch_id", targetId);
      recipientIds = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
    } else if (targetScope === "user" && targetId) {
      recipientIds = [targetId];
    }
    recipientIds = Array.from(new Set(recipientIds));
  }

  const { data: campaign, error: campErr } = await admin
    .from("notification_campaigns")
    .insert({
      title,
      body,
      action_url: actionUrl || null,
      target_scope: targetScope,
      target_id: targetScope === "all" ? null : targetId || null,
      scheduled_for: scheduledIso,
      status,
      recipient_count: recipientIds.length,
      created_by: auth.ctx.userId,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    })
    .select("*")
    .single();

  if (campErr) return NextResponse.json({ error: campErr.message }, { status: 400 });

  if (status === "sent" && recipientIds.length > 0) {
    const rows = recipientIds.map((uid) => ({
      user_id: uid,
      type: "announcement",
      title,
      body,
      action_url: actionUrl || null,
    }));
    const { error: notifErr } = await admin.from("notifications").insert(rows);
    if (notifErr) {
      await admin
        .from("notification_campaigns")
        .update({ status: "failed", recipient_count: 0 })
        .eq("id", campaign.id);
      return NextResponse.json({ error: notifErr.message }, { status: 500 });
    }
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: isDraft
      ? "NOTIFICATION_DRAFT_CREATED"
      : isScheduled
        ? "NOTIFICATION_SCHEDULED"
        : "NOTIFICATION_BROADCAST_SENT",
    entityType: "notification_campaigns",
    entityId: campaign?.id ?? null,
    newValues: { title, targetScope, status, recipientCount: recipientIds.length },
  });

  return NextResponse.json({ ok: true, campaign, deliveredCount: recipientIds.length });
}
