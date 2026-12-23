import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AnswerBreakdownPie } from "@/components/charts/performance-charts";
import { EmptyState } from "@/components/dashboard/empty-state";
import { PrintReportButton } from "@/components/dashboard/print-report-button";
import { formatDateTime, formatPercentage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StudentResultsPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("exam_results")
    .select(
      "id, total_marks, marks_obtained, percentage, correct_count, incorrect_count, unanswered_count, time_taken_seconds, passed, calculated_at, exams(title)",
    )
    .eq("student_id", session.userId)
    .eq("is_released", true)
    .order("calculated_at", { ascending: false });

  const results = (data ?? []) as unknown as Array<{
    id: string;
    total_marks: number;
    marks_obtained: number;
    percentage: number;
    correct_count: number;
    incorrect_count: number;
    unanswered_count: number;
    time_taken_seconds: number;
    passed: boolean;
    calculated_at: string;
    exams: { title: string } | null;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">My Results & Reports</h2>
          <p className="text-sm text-muted-foreground">
            Released examination scores, question breakdowns, and printable PDF reports.
          </p>
        </div>
        {results.length > 0 && <PrintReportButton />}
      </div>

      {results.length === 0 ? (
        <EmptyState
          title="No released results yet"
          description="Results appear here automatically for instant exams or once released by an administrator."
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {results.map((r) => (
            <Card key={r.id} className="border-royal-100/80">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{r.exams?.title ?? "Examination"}</CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(r.calculated_at)}</p>
                  </div>
                  <Badge variant={r.passed ? "success" : "destructive"}>
                    {r.passed ? "PASSED" : "NEEDS IMPROVEMENT"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 text-sm">
                  <div className="font-heading text-3xl font-bold text-royal-950">
                    {formatPercentage(r.percentage)}
                  </div>
                  <div className="text-muted-foreground">
                    Score: <strong className="text-foreground">{r.marks_obtained} / {r.total_marks}</strong>
                  </div>
                  <div className="space-y-1 pt-2 text-xs">
                    <div className="font-medium text-emerald-700 dark:text-emerald-400">Correct: {r.correct_count}</div>
                    <div className="font-medium text-red-600 dark:text-red-400">Incorrect: {r.incorrect_count}</div>
                    <div className="text-muted-foreground">Unanswered: {r.unanswered_count}</div>
                    <div className="text-muted-foreground">
                      Time taken: {Math.floor(r.time_taken_seconds / 60)}m {r.time_taken_seconds % 60}s
                    </div>
                  </div>
                </div>
                <AnswerBreakdownPie
                  correct={r.correct_count}
                  incorrect={r.incorrect_count}
                  unanswered={r.unanswered_count}
                />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
