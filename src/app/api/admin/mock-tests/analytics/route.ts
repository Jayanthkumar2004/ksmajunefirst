import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const testId = searchParams.get("testId") || "all";
  const passFilter = searchParams.get("pass") || "all";
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const admin = createSupabaseAdminClient();
  let attQuery = admin
    .from("mock_test_attempts")
    .select(
      "id, mock_test_id, student_id, attempt_number, status, started_at, submitted_at, total_marks, marks_obtained, percentage, correct_count, incorrect_count, unanswered_count, accuracy_percent, time_taken_seconds, passed, coding_passed_tests, coding_total_tests, coding_marks_obtained, profiles(id, full_name, email), mock_tests(id, title, company_name, category_id)",
    )
    .order("started_at", { ascending: false })
    .limit(300);

  if (testId !== "all") attQuery = attQuery.eq("mock_test_id", testId);
  if (passFilter === "pass") attQuery = attQuery.eq("passed", true);
  if (passFilter === "fail") attQuery = attQuery.eq("passed", false);

  const [attRes, ansRes, logsRes] = await Promise.all([
    attQuery,
    admin
      .from("mock_test_answers")
      .select("question_id, is_correct, marks_awarded, questions(prompt, subject, difficulty)")
      .not("question_id", "is", null)
      .limit(2000),
    admin
      .from("audit_logs")
      .select("id, actor_id, action, entity_type, entity_id, metadata, created_at, profiles(full_name)")
      .in("entity_type", ["mock_test", "mock_test_category", "question"])
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  if (attRes.error) {
    if (isMissingSchemaError(attRes.error)) {
      return NextResponse.json({ migrationRequired: true, attempts: [], summary: null, hardestQuestions: [], subjectStats: [], auditLogs: [] }, { status: 503 });
    }
    return NextResponse.json({ error: attRes.error.message }, { status: 400 });
  }

  type AttemptRow = {
    id: string;
    student_id: string;
    status: string;
    percentage: number;
    passed: boolean;
    profiles: { full_name?: string; email?: string } | null;
    mock_tests: { title?: string; company_name?: string | null } | null;
  };

  let attempts = (attRes.data ?? []) as unknown as AttemptRow[];
  if (q) {
    attempts = attempts.filter((a) => {
      const hay = `${a.profiles?.full_name ?? ""} ${a.profiles?.email ?? ""} ${a.mock_tests?.title ?? ""} ${a.mock_tests?.company_name ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  const completed = attempts.filter((a) => a.status !== "in_progress");
  const uniqueStudents = new Set(attempts.map((a) => a.student_id));
  const scores = completed.map((a) => Number(a.percentage || 0));
  const avgScore = scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : 0;
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
  const passCount = completed.filter((a) => a.passed).length;
  const passRate = completed.length > 0 ? (passCount / completed.length) * 100 : 0;

  // Hardest questions & subject stats from real graded responses
  const qStats = new Map<string, { prompt: string; subject: string; total: number; wrong: number }>();
  const sStats = new Map<string, { subject: string; total: number; correct: number }>();

  for (const r of (ansRes.data ?? []) as unknown as Array<{
    question_id: string;
    is_correct: boolean | null;
    questions: { prompt?: string; subject?: string | null } | null;
  }>) {
    if (r.is_correct === null) continue;
    const subj = r.questions?.subject || "General";
    const sCur = sStats.get(subj) ?? { subject: subj, total: 0, correct: 0 };
    sCur.total += 1;
    if (r.is_correct) sCur.correct += 1;
    sStats.set(subj, sCur);

    const qCur = qStats.get(r.question_id) ?? {
      prompt: r.questions?.prompt ?? "Question",
      subject: subj,
      total: 0,
      wrong: 0,
    };
    qCur.total += 1;
    if (!r.is_correct) qCur.wrong += 1;
    qStats.set(r.question_id, qCur);
  }

  const hardestQuestions = Array.from(qStats.entries())
    .map(([id, v]) => ({
      id,
      prompt: v.prompt,
      subject: v.subject,
      attempts: v.total,
      incorrectRate: v.total > 0 ? Number(((v.wrong / v.total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.incorrectRate - a.incorrectRate || b.attempts - a.attempts)
    .slice(0, 10);

  const subjectStats = Array.from(sStats.values())
    .map((v) => ({
      subject: v.subject,
      attempts: v.total,
      accuracy: v.total > 0 ? Number(((v.correct / v.total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);

  return NextResponse.json({
    summary: {
      totalStudentsAttempted: uniqueStudents.size,
      totalCompletedAttempts: completed.length,
      avgScore: Number(avgScore.toFixed(1)),
      highestScore: Number(highestScore.toFixed(1)),
      lowestScore: Number(lowestScore.toFixed(1)),
      passRate: Number(passRate.toFixed(1)),
    },
    attempts,
    hardestQuestions,
    subjectStats,
    auditLogs: logsRes.data ?? [],
  });
}
