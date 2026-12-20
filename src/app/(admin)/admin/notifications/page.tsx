import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  NotificationsManager,
  type NotificationCampaignRow,
} from "@/components/forms/notifications-manager";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, batchesRes, campaignsRes] = await Promise.all([
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("batches").select("id, name").order("name"),
    supabase
      .from("notification_campaigns")
      .select("id, title, body, action_url, target_scope, target_id, scheduled_for, status, recipient_count, sent_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Notifications & Announcements</h2>
        <p className="text-sm text-muted-foreground">
          Create drafts, broadcast or schedule targeted Realtime alerts, edit campaigns, and track delivery status.
        </p>
      </div>
      <NotificationsManager
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        batches={(batchesRes.data ?? []) as Array<{ id: string; name: string }>}
        initialCampaigns={(campaignsRes.data ?? []) as NotificationCampaignRow[]}
      />
    </div>
  );
}
