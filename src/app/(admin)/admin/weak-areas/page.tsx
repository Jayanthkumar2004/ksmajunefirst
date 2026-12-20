import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatPercentage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminWeakAreasPage() {
  await requireRole(["super_admin", "admin", "instructor", "mentor"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("student_topic_performance")
    .select("topic, subject, total_attempts, accuracy_percent")
    .gte("total_attempts", 3)
    .lt("accuracy_percent", 60);

  const grouped = new Map<string, { subject: string; students: number; avgSum: number }>();
  for (const row of (data ?? []) as Array<{
    topic: string;
    subject: string;
    accuracy_percent: number;
  }>) {
    const prev = grouped.get(row.topic) ?? { subject: row.subject, students: 0, avgSum: 0 };
    grouped.set(row.topic, {
      subject: row.subject,
      students: prev.students + 1,
      avgSum: prev.avgSum + Number(row.accuracy_percent),
    });
  }

  const weakList = Array.from(grouped.entries())
    .map(([topic, info]) => ({
      topic,
      subject: info.subject,
      students: info.students,
      avgAccuracy: info.avgSum / info.students,
    }))
    .sort((a, b) => b.students - a.students);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Weak Area Analysis</h2>
        <p className="text-sm text-muted-foreground">
          Aggregated from topics with at least 3 student attempts and accuracy below 60%.
        </p>
      </div>
      <Card className="border-royal-100/80">
        <CardHeader>
          <CardTitle>Cohort Weak Topics</CardTitle>
        </CardHeader>
        <CardContent>
          {weakList.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Not enough data yet. Students need at least 3 graded attempts per topic before weak-area classification activates.
            </p>
          ) : (
            <div className="space-y-3">
              {weakList.map((w) => (
                <div key={w.topic} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/20 bg-destructive/10 p-4">
                  <div>
                    <div className="font-semibold text-foreground">{w.topic}</div>
                    <div className="text-xs text-muted-foreground">
                      Subject: {w.subject} · Avg accuracy: {formatPercentage(w.avgAccuracy)}
                    </div>
                  </div>
                  <Badge variant="destructive">{w.students} students need improvement</Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
