import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatPercentage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MockTestResultPage({
  params,
}: {
  params: { testId: string; attemptId: string };
}) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const admin = createSupabaseAdminClient();
  const isAdmin = session.roles.includes("super_admin") || session.roles.includes("admin");

  const [attRes, ansRes] = await Promise.all([
    admin
      .from("mock_test_attempts")
      .select("*, mock_tests(title, company_name)")
      .eq("id", params.attemptId)
      .maybeSingle(),
    admin
      .from("mock_test_answers")
      .select("id, is_correct, marks_awarded, answer_text, questions(prompt, subject, explanation), coding_problems(title)")
      .eq("attempt_id", params.attemptId),
  ]);

  if (!attRes.data || (!isAdmin && attRes.data.student_id !== session.userId)) {
    notFound();
  }

  const att = attRes.data as unknown as {
    id: string;
    total_marks: number;
    marks_obtained: number;
    percentage: number;
    correct_count: number;
    incorrect_count: number;
    unanswered_count: number;
    accuracy_percent: number;
    time_taken_seconds: number;
    passed: boolean;
    coding_passed_tests: number;
    coding_total_tests: number;
    coding_marks_obtained: number;
    submitted_at: string | null;
    mock_tests?: { title?: string; company_name?: string | null } | null;
  };

  const rows = (ansRes.data ?? []) as unknown as Array<{
    id: string;
    is_correct: boolean | null;
    marks_awarded: number;
    questions?: { prompt?: string; subject?: string | null; explanation?: string | null } | null;
    coding_problems?: { title?: string } | null;
  }>;

  const subjectAgg = new Map<string, { total: number; correct: number }>();
  for (const r of rows) {
    if (r.is_correct === null) continue;
    const subj = r.coding_problems ? "Coding" : (r.questions?.subject || "General");
    const cur = subjectAgg.get(subj) ?? { total: 0, correct: 0 };
    cur.total += 1;
    if (r.is_correct) cur.correct += 1;
    subjectAgg.set(subj, cur);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={`/mock-tests/${params.testId}`} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Mock Test
      </Link>

      <Card>
        <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b border-border">
          <div>
            <CardTitle className="text-2xl">{att.mock_tests?.title ?? "Mock Test Result"}</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {att.submitted_at ? `Submitted ${formatDateTime(att.submitted_at)}` : "Completed"}
              {att.mock_tests?.company_name ? ` · ${att.mock_tests.company_name}` : ""}
            </p>
          </div>
          <Badge variant={att.passed ? "success" : "destructive"} className="text-xs px-3 py-1">
            {att.passed ? "PASSED" : "NEEDS IMPROVEMENT"}
          </Badge>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-muted-foreground">Score</div><div className="mt-1 font-heading text-xl font-bold tabular-nums">{att.marks_obtained}/{att.total_marks}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-muted-foreground">Percentage</div><div className="mt-1 font-heading text-xl font-bold tabular-nums">{formatPercentage(att.percentage)}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-muted-foreground">Accuracy</div><div className="mt-1 font-heading text-xl font-bold tabular-nums">{formatPercentage(att.accuracy_percent)}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-muted-foreground">Time Taken</div><div className="mt-1 font-heading text-xl font-bold tabular-nums">{Math.floor(att.time_taken_seconds / 60)}m {att.time_taken_seconds % 60}s</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-emerald-600 dark:text-emerald-400">Correct</div><div className="mt-1 text-lg font-bold tabular-nums">{att.correct_count}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-destructive">Incorrect</div><div className="mt-1 text-lg font-bold tabular-nums">{att.incorrect_count}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-muted-foreground">Unanswered</div><div className="mt-1 text-lg font-bold tabular-nums">{att.unanswered_count}</div></div>
          <div className="rounded-lg border border-border p-3 text-center"><div className="text-xs text-primary">Coding Cases</div><div className="mt-1 text-lg font-bold tabular-nums">{att.coding_passed_tests}/{att.coding_total_tests}</div></div>
        </CardContent>
      </Card>

      {subjectAgg.size > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Subject Breakdown</CardTitle></CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2">
            {Array.from(subjectAgg.entries()).map(([subject, s]) => (
              <div key={subject} className="flex items-center justify-between rounded-lg border border-border p-3 text-xs">
                <span className="font-medium text-foreground">{subject}</span>
                <Badge variant="outline" className="tabular-nums">
                  {s.correct}/{s.total} ({Math.round((s.correct / s.total) * 100)}%)
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {rows.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Response Review</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {rows.map((r, idx) => (
              <div key={r.id} className="rounded-lg border border-border bg-background/40 p-3.5 text-xs space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium text-foreground">
                    #{idx + 1} {r.coding_problems?.title ? `[Coding] ${r.coding_problems.title}` : r.questions?.prompt}
                  </div>
                  <span className={`inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums ${r.is_correct === true ? "text-success" : r.is_correct === false ? "text-destructive" : "text-muted-foreground"}`}>
                    {r.is_correct === true ? <CheckCircle2 className="h-3.5 w-3.5" /> : r.is_correct === false ? <XCircle className="h-3.5 w-3.5" /> : null}
                    {r.marks_awarded} pts
                  </span>
                </div>
                {r.questions?.explanation && (
                  <p className="text-muted-foreground">Explanation: {r.questions.explanation}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
