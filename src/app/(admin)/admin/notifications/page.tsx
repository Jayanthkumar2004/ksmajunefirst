import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  NotificationsManager,
  type NotificationCampaignRow,
} from "@/components/forms/notifications-manager";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireRole(["super_admin", "admin"]);
  const admin = createSupabaseAdminClient();

  const [coursesRes, batchesRes, initialCampRes, studentsRes, readStatsRes] = await Promise.all([
    admin.from("courses").select("id, title").order("title"),
    admin.from("batches").select("id, name").order("name"),
    admin
      .from("notification_campaigns")
      .select(
        "id, title, body, action_url, notification_type, priority, target_scope, target_id, target_user_ids, expiry_preset, expiry_duration_hours, expires_at, is_active, scheduled_for, status, recipient_count, sent_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("profiles")
      .select("id, full_name, email")
      .eq("is_active", true)
      .order("full_name")
      .limit(300),
    admin
      .from("notifications")
      .select("campaign_id, is_read")
      .not("campaign_id", "is", null)
      .limit(5000),
  ]);

  let campaignsRes = initialCampRes;
  const migrationRequired = isMissingSchemaError(initialCampRes.error);
  if (migrationRequired) {
    const fb = await admin
      .from("notification_campaigns")
      .select(
        "id, title, body, action_url, target_scope, target_id, scheduled_for, status, recipient_count, sent_at, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (!fb.error) campaignsRes = fb as unknown as typeof initialCampRes;
  }

  const readMap = new Map<string, { read: number; unread: number }>();
  if (!readStatsRes.error) {
    for (const r of (readStatsRes.data ?? []) as Array<{ campaign_id: string | null; is_read: boolean }>) {
      if (!r.campaign_id) continue;
      const cur = readMap.get(r.campaign_id) ?? { read: 0, unread: 0 };
      if (r.is_read) cur.read += 1;
      else cur.unread += 1;
      readMap.set(r.campaign_id, cur);
    }
  }

  const initialCampaigns: NotificationCampaignRow[] = (
    (campaignsRes.data ?? []) as unknown as Array<Record<string, unknown>>
  ).map((c) => {
    const stats = readMap.get(String(c.id)) ?? { read: 0, unread: 0 };
    return {
      id: String(c.id),
      title: String(c.title ?? ""),
      body: String(c.body ?? ""),
      action_url: (c.action_url as string | null) ?? null,
      notification_type: String(c.notification_type ?? "announcement"),
      priority: (c.priority as "normal" | "important" | "urgent") ?? "normal",
      target_scope: (c.target_scope as NotificationCampaignRow["target_scope"]) ?? "all",
      target_id: (c.target_id as string | null) ?? null,
      target_user_ids: Array.isArray(c.target_user_ids) ? (c.target_user_ids as string[]) : [],
      expiry_preset: (c.expiry_preset as NotificationCampaignRow["expiry_preset"]) ?? "24h",
      expiry_duration_hours: Number(c.expiry_duration_hours ?? 24),
      expires_at: (c.expires_at as string | null) ?? null,
      is_active: c.is_active === undefined ? true : Boolean(c.is_active),
      scheduled_for: (c.scheduled_for as string | null) ?? null,
      status: (c.status as NotificationCampaignRow["status"]) ?? "draft",
      recipient_count: Number(c.recipient_count ?? 0),
      sent_at: (c.sent_at as string | null) ?? null,
      created_at: String(c.created_at ?? ""),
      read_count: stats.read,
      unread_count: stats.unread,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Notification Management</h2>
        <p className="text-sm text-muted-foreground">
          Create, schedule, expire, target, and track real-time notifications with automatic 24-hour default expiry.
        </p>
      </div>
      <NotificationsManager
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        batches={(batchesRes.data ?? []) as Array<{ id: string; name: string }>}
        students={(studentsRes.data ?? []) as Array<{ id: string; full_name: string; email: string }>}
        initialCampaigns={initialCampaigns}
        migrationRequired={migrationRequired}
      />
    </div>
  );
}
