import Link from "next/link";
import { Calendar, Target, Users } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/dashboard/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatPercentage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MentorDashboardPage() {
  const session = await requireRole(["super_admin", "admin", "mentor"]);
  const supabase = createSupabaseServerClient();

  const [assignedRes, meetingsRes] = await Promise.all([
    supabase
      .from("mentor_assignments")
      .select("student_id, profiles(full_name, email)")
      .eq("mentor_id", session.userId),
    supabase
      .from("meetings")
      .select("id")
      .eq("status", "scheduled")
      .gte("scheduled_start", new Date().toISOString()),
  ]);

  const mentees = (assignedRes.data ?? []) as unknown as Array<{
    student_id: string;
    profiles: { full_name: string; email: string } | null;
  }>;

  const menteeIds = mentees.map((m) => m.student_id);
  const weakRes =
    menteeIds.length > 0
      ? await supabase
          .from("student_topic_performance")
          .select("student_id, topic, accuracy_percent, total_attempts, profiles(full_name)")
          .in("student_id", menteeIds)
          .gte("total_attempts", 3)
          .lt("accuracy_percent", 60)
          .order("accuracy_percent", { ascending: true })
          .limit(15)
      : { data: [] };

  const weakRows = (weakRes.data ?? []) as unknown as Array<{
    student_id: string;
    topic: string;
    accuracy_percent: number;
    total_attempts: number;
    profiles: { full_name: string } | null;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">
            Mentor Hub – {session.profile.full_name}
          </h2>
          <p className="text-sm text-muted-foreground">
            Monitor assigned learners, weak areas, and doubt-clearing sessions.
          </p>
        </div>
        <Button variant="royal" size="sm" asChild>
          <Link href="/admin/meetings">Schedule Doubt Session</Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Assigned Students" value={mentees.length} icon={<Users className="h-5 w-5" />} accent="purple" />
        <StatCard label="Weak Topic Alerts" value={weakRows.length} icon={<Target className="h-5 w-5" />} accent="red" />
        <StatCard label="Upcoming Sessions" value={meetingsRes.data?.length ?? 0} icon={<Calendar className="h-5 w-5" />} accent="blue" />
      </div>

      <Card className="border-royal-100/80">
        <CardHeader>
          <CardTitle>Learners Needing Targeted Support</CardTitle>
        </CardHeader>
        <CardContent>
          {weakRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Not enough assessment data yet to flag weak areas for your mentees.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {weakRows.map((w, i) => (
                <div key={`${w.student_id}-${w.topic}-${i}`} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <div className="font-medium text-royal-950">{w.profiles?.full_name ?? "Student"}</div>
                    <div className="text-xs text-muted-foreground">Topic: {w.topic} ({w.total_attempts} attempts)</div>
                  </div>
                  <Badge variant="destructive">{formatPercentage(w.accuracy_percent)}</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
