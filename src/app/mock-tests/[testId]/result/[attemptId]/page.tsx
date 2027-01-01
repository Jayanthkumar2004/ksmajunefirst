import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatPercentage } from "@/lib/utils";
import { TEST_FORMAT_LABELS, inferTestFormat, type SectionBreakdownItem } from "@/lib/mock-tests";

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
      .select("*, mock_tests(title, company_name, test_format)")
      .eq("id", params.attemptId)
      .maybeSingle(),
    admin
      .from("mock_test_answers")
      .select("id, is_correct, marks_awarded, answer_text, code_language, questions(prompt, subject, explanation), coding_problems(title)")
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
    coding_total_marks?: number;
    mcq_marks_obtained?: number;
    mcq_total_marks?: number;
    section_breakdown?: SectionBreakdownItem[];
    submitted_at: string | null;
    mock_tests?: { title?: string; company_name?: string | null; test_format?: string | null } | null;
  };

  const rows = (ansRes.data ?? []) as unknown as Array<{
    id: string;
    is_correct: boolean | null;
    marks_awarded: number;
    code_language?: string | null;
    questions?: { prompt?: string; subject?: string | null; explanation?: string | null } | null;
    coding_problems?: { title?: string } | null;
  }>;

  const sectionBreakdown = Array.isArray(att.section_breakdown) ? att.section_breakdown : [];
  const codingRowCount = rows.filter((r) => Boolean(r.coding_problems)).length;
  const resolvedFormat = inferTestFormat(att.mock_tests?.test_format, rows.length, codingRowCount);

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
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{att.submitted_at ? `Submitted ${formatDateTime(att.submitted_at)}` : "Completed"}</span>
              {att.mock_tests?.company_name && <span>&middot; {att.mock_tests.company_name}</span>}
              <Badge variant="outline" className="text-[10px]">{TEST_FORMAT_LABELS[resolvedFormat]}</Badge>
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

      {(att.mcq_total_marks ?? 0) > 0 || (att.coding_total_marks ?? 0) > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {(att.mcq_total_marks ?? 0) > 0 && (
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <div className="text-xs text-muted-foreground">MCQ / Objective Score</div>
                  <div className="mt-1 font-heading text-xl font-bold tabular-nums">
                    {att.mcq_marks_obtained ?? 0} / {att.mcq_total_marks}
                  </div>
                </div>
                <Badge variant="outline" className="tabular-nums">
                  {Math.round(((att.mcq_marks_obtained ?? 0) / (att.mcq_total_marks || 1)) * 100)}%
                </Badge>
              </CardContent>
            </Card>
          )}
          {(att.coding_total_marks ?? 0) > 0 && (
            <Card>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <div className="text-xs text-muted-foreground">Coding Round Score</div>
                  <div className="mt-1 font-heading text-xl font-bold tabular-nums">
                    {att.coding_marks_obtained ?? 0} / {att.coding_total_marks}
                  </div>
                </div>
                <Badge variant="info" className="tabular-nums">
                  {att.coding_passed_tests}/{att.coding_total_tests} cases
                </Badge>
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      {sectionBreakdown.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">Section-Wise Breakdown</CardTitle></CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2">
            {sectionBreakdown.map((sec, idx) => (
              <div key={`${sec.section_id ?? idx}`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-foreground">{sec.section_title}</div>
                  <div className="text-[10px] text-muted-foreground tabular-nums">
                    {sec.correct} correct &middot; {sec.incorrect} wrong &middot; {sec.unanswered} skipped
                  </div>
                </div>
                <Badge variant="outline" className="shrink-0 tabular-nums">
                  {sec.marks_obtained}/{sec.total_marks}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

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
                    #{idx + 1} {r.coding_problems?.title ? `[Coding${r.code_language ? ` · ${r.code_language.toUpperCase()}` : ""}] ${r.coding_problems.title}` : r.questions?.prompt}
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
