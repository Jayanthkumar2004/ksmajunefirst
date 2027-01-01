import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, AlertCircle, Building2, Clock, FileText, ShieldCheck } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StartMockButton } from "@/components/mock-tests/start-mock-button";
import { TEST_FORMAT_LABELS, inferTestFormat } from "@/lib/mock-tests";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { formatDateTime, formatPercentage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MockTestDetailPage({ params }: { params: { testId: string } }) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [initialTestRes, linksRes, attRes] = await Promise.all([
    supabase
      .from("mock_tests")
      .select(
        "id, title, description, company_name, test_format, difficulty, duration_minutes, total_marks, passing_percentage, negative_marking_enabled, default_negative_marks, instructions, max_attempts, status, is_enabled, password_protected, fullscreen_enabled, fullscreen_mandatory, mock_test_categories(name)",
      )
      .eq("id", params.testId)
      .eq("status", "published")
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase.from("mock_test_questions").select("id, coding_problem_id").eq("mock_test_id", params.testId),
    supabase
      .from("mock_test_attempts")
      .select("id, attempt_number, status, percentage, marks_obtained, total_marks, passed, started_at, expires_at")
      .eq("mock_test_id", params.testId)
      .eq("student_id", session.userId)
      .order("created_at", { ascending: false }),
  ]);

  let testRes = initialTestRes;
  if (testRes.error && isMissingSchemaError(testRes.error)) {
    const fb = await supabase
      .from("mock_tests")
      .select(
        "id, title, description, company_name, difficulty, duration_minutes, total_marks, passing_percentage, negative_marking_enabled, default_negative_marks, instructions, max_attempts, status, is_enabled, password_protected, fullscreen_enabled, fullscreen_mandatory, mock_test_categories(name)",
      )
      .eq("id", params.testId)
      .eq("status", "published")
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .maybeSingle();
    if (!fb.error) testRes = fb as unknown as typeof initialTestRes;
  }

  if (testRes.error || !testRes.data) notFound();

  const test = testRes.data as unknown as {
    id: string;
    title: string;
    description: string | null;
    company_name: string | null;
    test_format?: string | null;
    difficulty: string;
    duration_minutes: number;
    total_marks: number;
    passing_percentage: number;
    negative_marking_enabled: boolean;
    default_negative_marks: number;
    instructions: string | null;
    max_attempts: number;
    password_protected?: boolean;
    fullscreen_enabled?: boolean;
    fullscreen_mandatory?: boolean;
    mock_test_categories?: { name?: string } | null;
  };
  const links = (linksRes.data ?? []) as Array<{ id: string; coding_problem_id: string | null }>;
  const attempts = (attRes.data ?? []) as Array<{
    id: string;
    attempt_number: number;
    status: string;
    percentage: number;
    marks_obtained: number;
    total_marks: number;
    passed: boolean;
    started_at: string;
    expires_at: string;
  }>;

  const activeAttempt = attempts.find(
    (a) => a.status === "in_progress" && new Date(a.expires_at).getTime() > Date.now(),
  );
  const attemptsExhausted = !activeAttempt && attempts.length >= test.max_attempts;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/mock-tests" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Mock Test Center
      </Link>

      <Card>
        <CardHeader className="space-y-3 border-b border-border">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{test.mock_test_categories?.name ?? "Mock Test"}</Badge>
            <Badge variant="info">
              {TEST_FORMAT_LABELS[inferTestFormat(test.test_format, links.length, links.filter((l) => Boolean(l.coding_problem_id)).length)]}
            </Badge>
            <Badge variant={test.difficulty === "hard" ? "destructive" : test.difficulty === "medium" ? "warning" : "success"} className="capitalize">
              {test.difficulty}
            </Badge>
            {test.company_name && (
              <Badge variant="secondary" className="gap-1">
                <Building2 className="h-3 w-3" /> {test.company_name}
              </Badge>
            )}
          </div>
          <CardTitle className="text-2xl">{test.title}</CardTitle>
          {test.description && <p className="text-sm text-muted-foreground">{test.description}</p>}
        </CardHeader>

        <CardContent className="space-y-5 p-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
              <Clock className="mx-auto h-4 w-4 text-primary" />
              <div className="mt-1 text-lg font-bold tabular-nums">{test.duration_minutes}m</div>
              <div className="text-[11px] text-muted-foreground">Duration</div>
            </div>
            <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
              <FileText className="mx-auto h-4 w-4 text-primary" />
              <div className="mt-1 text-lg font-bold tabular-nums">{links.length}</div>
              <div className="text-[11px] text-muted-foreground">Questions</div>
            </div>
            <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
              <ShieldCheck className="mx-auto h-4 w-4 text-success" />
              <div className="mt-1 text-lg font-bold tabular-nums">{test.total_marks}</div>
              <div className="text-[11px] text-muted-foreground">Total Marks</div>
            </div>
            <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
              <AlertCircle className="mx-auto h-4 w-4 text-warning" />
              <div className="mt-1 text-lg font-bold tabular-nums">{test.passing_percentage}%</div>
              <div className="text-[11px] text-muted-foreground">Passing</div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-elevated/30 p-4 text-xs space-y-1.5">
            <div className="font-semibold text-foreground">Examination Instructions</div>
            <p className="whitespace-pre-line text-muted-foreground">
              {test.instructions || "Read every question carefully. Your answers are auto-saved continuously to Supabase and submitted automatically when time expires."}
            </p>
            <ul className="list-disc pl-4 text-muted-foreground space-y-1 pt-1">
              <li>Negative Marking: {test.negative_marking_enabled ? `Enabled (default -${test.default_negative_marks} per wrong answer)` : "Disabled"}</li>
              <li>Attempts allowed: {test.max_attempts} ({attempts.length} used)</li>
              <li>Supports optional browser Fullscreen mode (you can exit fullscreen safely anytime).</li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {links.length === 0 ? (
              <p className="text-xs text-warning">No questions assigned to this test yet.</p>
            ) : attemptsExhausted ? (
              <p className="text-xs text-destructive">Maximum attempts reached for this test.</p>
            ) : (
              <StartMockButton
                testId={test.id}
                label={activeAttempt ? "Resume In-Progress Test" : "Confirm & Start Test"}
                passwordProtected={Boolean(test.password_protected)}
                fullscreenEnabled={Boolean(test.fullscreen_enabled)}
                fullscreenMandatory={Boolean(test.fullscreen_mandatory)}
              />
            )}
          </div>
        </CardContent>
      </Card>

      {attempts.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader><CardTitle className="text-base">Previous Attempts</CardTitle></CardHeader>
          <div className="divide-y divide-border">
            {attempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">Attempt #{a.attempt_number}</div>
                  <div className="text-muted-foreground">{formatDateTime(a.started_at)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {a.status === "in_progress" ? (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/mock-tests/${test.id}/attempt/${a.id}`}>Resume</Link>
                    </Button>
                  ) : (
                    <>
                      <Badge variant={a.passed ? "success" : "destructive"} className="tabular-nums">
                        {a.marks_obtained}/{a.total_marks} ({formatPercentage(a.percentage)})
                      </Badge>
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/mock-tests/${test.id}/result/${a.id}`}>View Result</Link>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
