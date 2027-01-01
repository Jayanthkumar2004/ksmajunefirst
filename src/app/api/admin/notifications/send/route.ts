import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  EXPIRY_PRESETS,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_TYPES,
  TARGET_SCOPES,
  computeExpiresAtIso,
  computeExpiryHours,
  type ExpiryPresetKey,
} from "@/lib/notifications";
import { resolveNotificationRecipients } from "@/lib/notifications-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const expiryPresetKeys = EXPIRY_PRESETS.map((p) => p.key) as [ExpiryPresetKey, ...ExpiryPresetKey[]];

const campaignSchema = z.object({
  title: z.string().trim().min(3).max(160),
  body: z.string().trim().min(3).max(2000),
  actionUrl: z.string().trim().max(300).optional().or(z.literal("")),
  notificationType: z.enum(NOTIFICATION_TYPES).default("announcement"),
  priority: z.enum(NOTIFICATION_PRIORITIES).default("normal"),
  targetScope: z.enum(TARGET_SCOPES),
  targetId: z.string().uuid().optional().nullable().or(z.literal("")),
  targetUserIds: z.array(z.string().uuid()).default([]),
  expiryPreset: z.enum(expiryPresetKeys).default("24h"),
  customDays: z.coerce.number().int().min(0).max(365).optional(),
  customHours: z.coerce.number().int().min(0).max(23).optional(),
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

  const {
    title,
    body,
    actionUrl,
    notificationType,
    priority,
    targetScope,
    targetId,
    targetUserIds,
    expiryPreset,
    customDays,
    customHours,
    scheduledFor,
    saveAsDraft,
  } = parsed.data;

  if ((targetScope === "course" || targetScope === "batch" || targetScope === "user") && !targetId) {
    return NextResponse.json({ error: `Target ID is required for "${targetScope}" audience.` }, { status: 400 });
  }
  if (targetScope === "selected_users" && targetUserIds.length === 0) {
    return NextResponse.json({ error: "Select at least one student for Selected Students audience." }, { status: 400 });
  }

  const durationHours = computeExpiryHours(expiryPreset, customDays, customHours);
  if (durationHours <= 0 || durationHours > 8760) {
    return NextResponse.json(
      { error: "Expiry duration must be between 1 hour and 365 days." },
      { status: 400 },
    );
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
  const nowIso = new Date().toISOString();
  const sentAtIso = status === "sent" ? nowIso : null;
  const expiresAtIso = status === "sent" ? computeExpiresAtIso(nowIso, durationHours) : null;

  // Resolve target recipients only when publishing immediately
  let recipientIds: string[] = [];
  if (status === "sent") {
    recipientIds = await resolveNotificationRecipients(admin, targetScope, targetId, targetUserIds);
  }

  const baseCampaign = {
    title,
    body,
    action_url: actionUrl || null,
    target_scope: targetScope,
    target_id: targetScope === "all" || targetScope === "selected_users" || targetScope === "admin_only" ? null : targetId || null,
    scheduled_for: scheduledIso,
    status,
    recipient_count: recipientIds.length,
    created_by: auth.ctx.userId,
    sent_at: sentAtIso,
  };

  let { data: campaign, error: campErr } = await admin
    .from("notification_campaigns")
    .insert({
      ...baseCampaign,
      notification_type: notificationType,
      priority,
      target_user_ids: targetScope === "selected_users" ? targetUserIds : [],
      expiry_preset: expiryPreset,
      expiry_duration_hours: durationHours,
      expires_at: expiresAtIso,
      is_active: true,
    })
    .select("*")
    .single();

  if (campErr && isMissingSchemaError(campErr)) {
    // Graceful legacy fallback if migration 0021 not yet run
    const legacyScope = targetScope === "selected_users" || targetScope === "admin_only" ? "all" : targetScope;
    const fb = await admin
      .from("notification_campaigns")
      .insert({ ...baseCampaign, target_scope: legacyScope })
      .select("*")
      .single();
    campaign = fb.data;
    campErr = fb.error;
  }

  if (campErr || !campaign) {
    return NextResponse.json({ error: campErr?.message || "Could not create campaign" }, { status: 400 });
  }

  if (status === "sent" && recipientIds.length > 0) {
    const extRows = recipientIds.map((uid) => ({
      user_id: uid,
      campaign_id: campaign.id,
      type: notificationType,
      priority,
      title,
      body,
      action_url: actionUrl || null,
      published_at: sentAtIso,
      expires_at: expiresAtIso,
      is_active: true,
    }));
    let { error: notifErr } = await admin.from("notifications").insert(extRows);

    if (notifErr && isMissingSchemaError(notifErr)) {
      const legacyRows = recipientIds.map((uid) => ({
        user_id: uid,
        type: notificationType,
        title,
        body,
        action_url: actionUrl || null,
      }));
      const fb = await admin.from("notifications").insert(legacyRows);
      notifErr = fb.error;
    }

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
    entityId: campaign.id,
    newValues: {
      title,
      notificationType,
      priority,
      targetScope,
      status,
      expiryDurationHours: durationHours,
      expiresAt: expiresAtIso,
      recipientCount: recipientIds.length,
    },
  });

  return NextResponse.json({ ok: true, campaign, deliveredCount: recipientIds.length });
}
