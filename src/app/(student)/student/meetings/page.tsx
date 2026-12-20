import { Calendar, ExternalLink } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StudentMeetingsPage() {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("meetings")
    .select("id, title, description, scheduled_start, scheduled_end, meeting_url, status")
    .order("scheduled_start", { ascending: true });

  const meetings = (data ?? []) as Array<{
    id: string;
    title: string;
    description: string | null;
    scheduled_start: string;
    scheduled_end: string;
    meeting_url: string;
    status: string;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Live Meetings</h2>
        <p className="text-sm text-muted-foreground">Join scheduled mentor sessions and live lectures.</p>
      </div>
      {meetings.length === 0 ? (
        <EmptyState title="No meetings scheduled" description="Upcoming live sessions will appear here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {meetings.map((m) => (
            <Card key={m.id} className="border-royal-100/80">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Calendar className="h-4 w-4 text-royal-600" /> {m.title}
                  </CardTitle>
                  <Badge variant={m.status === "cancelled" ? "destructive" : "success"}>{m.status}</Badge>
                </div>
                <CardDescription>
                  {formatDateTime(m.scheduled_start)} → {formatDateTime(m.scheduled_end)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {m.description && <p className="text-sm text-muted-foreground">{m.description}</p>}
                {m.status !== "cancelled" && (
                  <Button variant="royal" size="sm" asChild>
                    <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                      Join Session <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
