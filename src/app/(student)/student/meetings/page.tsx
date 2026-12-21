import { Calendar, ExternalLink } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent } from "@/components/ui/card";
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
    .select("id, title, description, scheduled_start, scheduled_end, meeting_url, materials_url, status")
    .order("scheduled_start", { ascending: false });

  const meetings = (data ?? []) as Array<{
    id: string;
    title: string;
    description: string | null;
    scheduled_start: string;
    scheduled_end: string;
    meeting_url: string;
    materials_url: string | null;
    status: string;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Live Meetings</h2>
        <p className="text-sm text-muted-foreground">Join scheduled mentor sessions and live lectures.</p>
      </div>
      {meetings.length === 0 ? (
        <EmptyState title="No meetings scheduled" description="Upcoming live sessions will appear here." />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {meetings.map((m) => (
            <Card key={m.id} className="overflow-hidden border-border shadow-sm">
              {m.materials_url && (
                <a
                  href={m.materials_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block border-b border-border bg-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={m.materials_url}
                    alt={m.title}
                    className="max-h-72 w-full object-contain"
                  />
                </a>
              )}
              <CardContent className="space-y-3.5 p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-heading text-base font-bold leading-snug text-foreground sm:text-lg">
                    {m.title}
                  </h3>
                  <Badge
                    variant={m.status === "cancelled" ? "destructive" : m.status === "completed" ? "secondary" : "success"}
                    className="shrink-0 capitalize"
                  >
                    {m.status}
                  </Badge>
                </div>

                <div className="space-y-1 text-sm">
                  <div className="flex items-center gap-2 font-medium text-foreground">
                    <Calendar className="h-4 w-4 shrink-0 text-primary" />
                    <span>
                      {formatDateTime(m.scheduled_start)} &rarr; {formatDateTime(m.scheduled_end)}
                    </span>
                  </div>
                </div>

                {m.description && (
                  <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                    {m.description}
                  </p>
                )}

                {m.status !== "cancelled" && (
                  <div className="space-y-2.5 pt-1">
                    <a
                      href={m.meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block break-all text-xs font-medium text-primary underline underline-offset-2"
                    >
                      {m.meeting_url}
                    </a>
                    <Button variant="royal" size="sm" asChild>
                      <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                        Join Session <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
