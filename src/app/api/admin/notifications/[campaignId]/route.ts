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

const uuidSchema = z.string().uuid();
const expiryPresetKeys = EXPIRY_PRESETS.map((p) => p.key) as [ExpiryPresetKey, ...ExpiryPresetKey[]];

const patchCampaignSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  body: z.string().trim().min(3).max(2000).optional(),
  actionUrl: z.string().trim().max(300).optional().nullable().or(z.literal("")),
  notificationType: z.enum(NOTIFICATION_TYPES).optional(),
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
  targetScope: z.enum(TARGET_SCOPES).optional(),
  targetId: z.string().uuid().optional().nullable().or(z.literal("")),
  targetUserIds: z.array(z.string().uuid()).optional(),
  expiryPreset: z.enum(expiryPresetKeys).optional(),
  customDays: z.coerce.number().int().min(0).max(365).optional(),
  customHours: z.coerce.number().int().min(0).max(23).optional(),
  scheduledFor: z.string().optional().nullable(),
  status: z.enum(["draft", "scheduled", "sent", "failed", "expired", "inactive"]).optional(),
  isActive: z.boolean().optional(),
  sendNow: z.boolean().optional(),
});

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
    nextScope === "all" || nextScope === "selected_users" || nextScope === "admin_only"
      ? null
      : v.targetId !== undefined
        ? v.targetId || null
        : ((prev.target_id as string | null) ?? null);
  const nextTargetUserIds =
    nextScope === "selected_users"
      ? (v.targetUserIds ?? ((prev.target_user_ids as string[] | undefined) ?? []))
      : [];

  if ((nextScope === "course" || nextScope === "batch" || nextScope === "user") && !nextTargetId) {
    return NextResponse.json({ error: `Target ID is required for "${nextScope}" audience.` }, { status: 400 });
  }

  const nextTitle = v.title ?? (prev.title as string);
  const nextBody = v.body ?? (prev.body as string);
  const nextType = v.notificationType ?? ((prev.notification_type as string | undefined) ?? "announcement");
  const nextPriority = v.priority ?? ((prev.priority as string | undefined) ?? "normal");
  const nextActionUrl =
    v.actionUrl !== undefined ? v.actionUrl || null : ((prev.action_url as string | null) ?? null);
  const nextIsActive = v.isActive !== undefined ? v.isActive : Boolean(prev.is_active ?? true);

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

  const prevHours = Number(prev.expiry_duration_hours ?? 24) || 24;
  let nextHours = prevHours;
  let nextExpiresAt: string | null = (prev.expires_at as string | null) ?? null;
  let expiryChanged = false;

  if (v.expiryPreset !== undefined) {
    nextHours = computeExpiryHours(v.expiryPreset, v.customDays, v.customHours);
    if (nextHours <= 0 || nextHours > 8760) {
      return NextResponse.json({ error: "Expiry duration must be between 1 hour and 365 days." }, { status: 400 });
    }
    expiryChanged = true;
    const baseIso = (prev.sent_at as string | null) ?? new Date().toISOString();
    if (prev.status === "sent" || prev.status === "expired") {
      nextExpiresAt = computeExpiresAtIso(baseIso, nextHours);
    }
  }

  const baseUpdates: Record<string, unknown> = {
    title: nextTitle,
    body: nextBody,
    action_url: nextActionUrl,
    target_scope: nextScope,
    target_id: nextTargetId,
    scheduled_for: nextScheduledFor,
  };

  const extUpdates: Record<string, unknown> = {
    ...baseUpdates,
    notification_type: nextType,
    priority: nextPriority,
    target_user_ids: nextTargetUserIds,
    expiry_duration_hours: nextHours,
    is_active: nextIsActive,
    ...(v.expiryPreset !== undefined ? { expiry_preset: v.expiryPreset } : {}),
    ...(expiryChanged ? { expires_at: nextExpiresAt } : {}),
  };

  let deliveredCount = 0;

  if (v.sendNow) {
    const nowIso = new Date().toISOString();
    const pubExpiresIso = computeExpiresAtIso(nowIso, nextHours);
    const recipientIds = await resolveNotificationRecipients(admin, nextScope, nextTargetId, nextTargetUserIds);
    if (recipientIds.length > 0) {
      const extRows = recipientIds.map((uid) => ({
        user_id: uid,
        campaign_id: params.campaignId,
        type: nextType,
        priority: nextPriority,
        title: nextTitle,
        body: nextBody,
        action_url: nextActionUrl,
        published_at: nowIso,
        expires_at: pubExpiresIso,
        is_active: true,
      }));
      let { error: notifErr } = await admin.from("notifications").insert(extRows);
      if (notifErr && isMissingSchemaError(notifErr)) {
        const fb = await admin.from("notifications").insert(
          recipientIds.map((uid) => ({
            user_id: uid,
            type: nextType,
            title: nextTitle,
            body: nextBody,
            action_url: nextActionUrl,
          })),
        );
        notifErr = fb.error;
      }
      if (notifErr) {
        await admin.from("notification_campaigns").update({ status: "failed" }).eq("id", params.campaignId);
        return NextResponse.json({ error: notifErr.message }, { status: 500 });
      }
    }
    deliveredCount = recipientIds.length;
    baseUpdates.status = "sent";
    baseUpdates.recipient_count = recipientIds.length;
    baseUpdates.sent_at = nowIso;
    extUpdates.status = "sent";
    extUpdates.recipient_count = recipientIds.length;
    extUpdates.sent_at = nowIso;
    extUpdates.expires_at = pubExpiresIso;
    extUpdates.is_active = true;
  } else if (v.status !== undefined) {
    baseUpdates.status = v.status;
    extUpdates.status = v.status;
  } else if (expiryChanged && nextExpiresAt && prev.status === "expired" && new Date(nextExpiresAt).getTime() > Date.now()) {
    extUpdates.status = "sent";
  }

  let { data: updated, error } = await admin
    .from("notification_campaigns")
    .update(extUpdates)
    .eq("id", params.campaignId)
    .select("*")
    .single();

  if (error && isMissingSchemaError(error)) {
    const fb = await admin
      .from("notification_campaigns")
      .update(baseUpdates)
      .eq("id", params.campaignId)
      .select("*")
      .single();
    updated = fb.data;
    error = fb.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Sync delivered inbox rows if admin edited content, priority, active flag, or expiry
  if (!v.sendNow && (v.title !== undefined || v.body !== undefined || v.priority !== undefined || v.isActive !== undefined || expiryChanged)) {
    const syncPayload: Record<string, unknown> = {
      title: nextTitle,
      body: nextBody,
      priority: nextPriority,
      type: nextType,
      action_url: nextActionUrl,
      is_active: nextIsActive,
      ...(expiryChanged ? { expires_at: nextExpiresAt } : {}),
    };
    await admin.from("notifications").update(syncPayload).eq("campaign_id", params.campaignId);
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: v.sendNow ? "NOTIFICATION_BROADCAST_SENT" : "NOTIFICATION_UPDATED",
    entityType: "notification_campaigns",
    entityId: params.campaignId,
    previousValues: { title: prev.title, status: prev.status, expires_at: prev.expires_at },
    newValues: extUpdates,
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

  // Cascade deletes linked notification rows via FK (0021) or explicitly safe delete
  await admin.from("notifications").delete().eq("campaign_id", params.campaignId);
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
