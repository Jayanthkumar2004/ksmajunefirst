import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BroadcastNotificationForm } from "@/components/forms/notifications-manager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, batchesRes, campaignsRes] = await Promise.all([
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("batches").select("id, name").order("name"),
    supabase.from("notification_campaigns").select("*").order("created_at", { ascending: false }).limit(25),
  ]);

  const campaigns = (campaignsRes.data ?? []) as Array<{
    id: string;
    title: string;
    target_scope: string;
    recipient_count: number;
    status: string;
    created_at: string;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Notifications & Announcements</h2>
        <p className="text-sm text-muted-foreground">Broadcast or schedule targeted Realtime alerts and track delivery status.</p>
      </div>
      <BroadcastNotificationForm
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        batches={(batchesRes.data ?? []) as Array<{ id: string; name: string }>}
      />
      <Card className="border-royal-100/80">
        <CardHeader><CardTitle className="text-base">Campaign Delivery History</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border text-sm">
          {campaigns.length === 0 ? (
            <p className="py-4 text-muted-foreground">No broadcast campaigns sent yet.</p>
          ) : (
            campaigns.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="font-medium text-royal-950">{c.title}</div>
                  <div className="text-xs text-muted-foreground">Scope: {c.target_scope} · Recipients: {c.recipient_count}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === "sent" ? "success" : "warning"}>{c.status}</Badge>
                  <span className="text-[11px] text-muted-foreground">{formatDateTime(c.created_at)}</span>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
