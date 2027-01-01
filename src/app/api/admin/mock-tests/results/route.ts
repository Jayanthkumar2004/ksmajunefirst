import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { inferTestFormat, type SectionBreakdownItem } from "@/lib/mock-tests";
import { gradeMockTestAttempt } from "@/lib/mock-tests/grade-attempt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const recalcSchema = z.object({
  attemptId: z.string().uuid(),
});

interface RawAttempt {
  id: string;
  mock_test_id: string;
  student_id: string;
  attempt_number: number;
  status: string;
  started_at: string;
  submitted_at: string | null;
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
  mcq_marks_obtained?: number;
  mcq_total_marks?: number;
  coding_total_marks?: number;
  section_breakdown?: SectionBreakdownItem[];
  profiles?: { id?: string; full_name?: string; email?: string; student_code?: string | null } | null;
  mock_tests?: {
    id?: string;
    title?: string;
    company_name?: string | null;
    test_format?: string | null;
    category_id?: string | null;
  } | null;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  const sp = new URL(request.url).searchParams;
  const companyFilter = (sp.get("company") || "all").trim();
  const testIdFilter = sp.get("testId") || "all";
  const formatFilter = sp.get("testFormat") || "all";
  const passFilter = sp.get("pass") || "all";
  const q = (sp.get("q") || "").trim().toLowerCase();
  const dateFrom = sp.get("dateFrom") || "";
  const dateTo = sp.get("dateTo") || "";
  const minScoreRaw = sp.get("minScore");
  const maxScoreRaw = sp.get("maxScore");
  const minScore = minScoreRaw !== null && minScoreRaw !== "" ? Number(minScoreRaw) : null;
  const maxScore = maxScoreRaw !== null && maxScoreRaw !== "" ? Number(maxScoreRaw) : null;

  const admin = createSupabaseAdminClient();
  const EXTENDED_SELECT =
    "id, mock_test_id, student_id, attempt_number, status, started_at, submitted_at, total_marks, marks_obtained, percentage, correct_count, incorrect_count, unanswered_count, accuracy_percent, time_taken_seconds, passed, coding_passed_tests, coding_total_tests, coding_marks_obtained, mcq_marks_obtained, mcq_total_marks, coding_total_marks, section_breakdown, profiles(id, full_name, email), mock_tests(id, title, company_name, test_format, category_id)";
  const LEGACY_SELECT =
    "id, mock_test_id, student_id, attempt_number, status, started_at, submitted_at, total_marks, marks_obtained, percentage, correct_count, incorrect_count, unanswered_count, accuracy_percent, time_taken_seconds, passed, coding_passed_tests, coding_total_tests, coding_marks_obtained, profiles(id, full_name, email), mock_tests(id, title, company_name, category_id)";

  const buildAttQuery = (cols: string) => {
    let query = admin
      .from("mock_test_attempts")
      .select(cols)
      .order("submitted_at", { ascending: false, nullsFirst: false })
      .order("started_at", { ascending: false })
      .limit(500);
    if (testIdFilter !== "all") query = query.eq("mock_test_id", testIdFilter);
    if (passFilter === "pass") query = query.eq("passed", true).neq("status", "in_progress");
    if (passFilter === "fail") query = query.eq("passed", false).neq("status", "in_progress");
    return query;
  };

  const [initialAttRes, testsRes, linksRes] = await Promise.all([
    buildAttQuery(EXTENDED_SELECT),
    admin
      .from("mock_tests")
      .select("id, title, company_name, test_format")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    admin.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
  ]);

  let attRes = initialAttRes;
  if (attRes.error && isMissingSchemaError(attRes.error)) {
    const fb = await buildAttQuery(LEGACY_SELECT);
    if (!fb.error) attRes = fb as unknown as typeof initialAttRes;
  }

  let testsData = testsRes;
  if (testsData.error && isMissingSchemaError(testsData.error)) {
    const fb = await admin
      .from("mock_tests")
      .select("id, title, company_name")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!fb.error) testsData = fb as unknown as typeof testsRes;
  }

  if (attRes.error) {
    if (isMissingSchemaError(attRes.error)) {
      return NextResponse.json(
        {
          migrationRequired: true,
          results: [],
          tests: [],
          companies: [],
          summary: null,
          sectionPerformance: [],
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: attRes.error.message }, { status: 400 });
  }

  // Infer formats for legacy rows seamlessly
  const qCounts = new Map<string, { total: number; coding: number }>();
  for (const l of (linksRes.data ?? []) as Array<{ mock_test_id: string; coding_problem_id: string | null }>) {
    const cur = qCounts.get(l.mock_test_id) ?? { total: 0, coding: 0 };
    cur.total += 1;
    if (l.coding_problem_id) cur.coding += 1;
    qCounts.set(l.mock_test_id, cur);
  }

  const testOptions = ((testsData.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    company_name: string | null;
    test_format?: string | null;
  }>).map((t) => {
    const c = qCounts.get(t.id) ?? { total: 0, coding: 0 };
    return {
      id: t.id,
      title: t.title,
      company_name: t.company_name,
      test_format: inferTestFormat(t.test_format, c.total, c.coding),
    };
  });
  const testFormatMap = new Map(testOptions.map((t) => [t.id, t.test_format]));
  const companies = Array.from(
    new Set(testOptions.map((t) => t.company_name?.trim()).filter(Boolean) as string[]),
  ).sort((a, b) => a.localeCompare(b));

  let results = ((attRes.data ?? []) as unknown as RawAttempt[]).map((a) => {
    const c = qCounts.get(a.mock_test_id) ?? { total: 0, coding: 0 };
    const resolvedFormat =
      testFormatMap.get(a.mock_test_id) ??
      inferTestFormat(a.mock_tests?.test_format, c.total, c.coding);
    return {
      id: a.id,
      mock_test_id: a.mock_test_id,
      student_id: a.student_id,
      student_name: a.profiles?.full_name ?? "Student",
      student_email: a.profiles?.email ?? "",
      company_name: a.mock_tests?.company_name ?? null,
      test_title: a.mock_tests?.title ?? "Mock Test",
      test_format: resolvedFormat,
      attempt_number: a.attempt_number,
      status: a.status,
      total_marks: Number(a.total_marks || 0),
      marks_obtained: Number(a.marks_obtained || 0),
      percentage: Number(a.percentage || 0),
      correct_count: Number(a.correct_count || 0),
      incorrect_count: Number(a.incorrect_count || 0),
      unanswered_count: Number(a.unanswered_count || 0),
      accuracy_percent: Number(a.accuracy_percent || 0),
      time_taken_seconds: Number(a.time_taken_seconds || 0),
      passed: Boolean(a.passed),
      coding_passed_tests: Number(a.coding_passed_tests || 0),
      coding_total_tests: Number(a.coding_total_tests || 0),
      coding_marks_obtained: Number(a.coding_marks_obtained || 0),
      coding_total_marks: Number(a.coding_total_marks || 0),
      mcq_marks_obtained: Number(
        a.mcq_marks_obtained !== undefined
          ? a.mcq_marks_obtained
          : Math.max(0, Number(a.marks_obtained || 0) - Number(a.coding_marks_obtained || 0)),
      ),
      mcq_total_marks: Number(a.mcq_total_marks || 0),
      section_breakdown: Array.isArray(a.section_breakdown) ? a.section_breakdown : [],
      started_at: a.started_at,
      submitted_at: a.submitted_at,
    };
  });

  if (companyFilter !== "all") {
    results = results.filter(
      (r) => (r.company_name ?? "").toLowerCase() === companyFilter.toLowerCase(),
    );
  }
  if (formatFilter !== "all") {
    results = results.filter((r) => r.test_format === formatFilter);
  }
  if (q) {
    results = results.filter((r) => {
      const hay = `${r.student_name} ${r.student_email} ${r.student_id} ${r.test_title} ${r.company_name ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }
  if (dateFrom) {
    const fromMs = new Date(`${dateFrom}T00:00:00`).getTime();
    if (!Number.isNaN(fromMs)) {
      results = results.filter(
        (r) => new Date(r.submitted_at ?? r.started_at).getTime() >= fromMs,
      );
    }
  }
  if (dateTo) {
    const toMs = new Date(`${dateTo}T23:59:59.999`).getTime();
    if (!Number.isNaN(toMs)) {
      results = results.filter(
        (r) => new Date(r.submitted_at ?? r.started_at).getTime() <= toMs,
      );
    }
  }
  if (minScore !== null && !Number.isNaN(minScore)) {
    results = results.filter((r) => r.percentage >= minScore);
  }
  if (maxScore !== null && !Number.isNaN(maxScore)) {
    results = results.filter((r) => r.percentage <= maxScore);
  }

  const completed = results.filter((r) => r.status !== "in_progress");
  const uniqueStudents = new Set(results.map((r) => r.student_id));
  const scores = completed.map((r) => r.percentage);
  const avgScore = scores.length > 0 ? scores.reduce((s, v) => s + v, 0) / scores.length : 0;
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
  const passCount = completed.filter((r) => r.passed).length;
  const passRate = completed.length > 0 ? (passCount / completed.length) * 100 : 0;
  const avgCompletionSeconds =
    completed.length > 0
      ? Math.round(completed.reduce((s, r) => s + r.time_taken_seconds, 0) / completed.length)
      : 0;

  // Section-wise & MCQ vs Coding aggregation across filtered completed attempts
  const secAgg = new Map<
    string,
    { title: string; kind: string; marksSum: number; totalSum: number; attempts: number }
  >();
  let mcqMarksSum = 0;
  let mcqTotalSum = 0;
  let codingMarksSum = 0;
  let codingTotalSum = 0;
  for (const r of completed) {
    mcqMarksSum += r.mcq_marks_obtained;
    mcqTotalSum += r.mcq_total_marks;
    codingMarksSum += r.coding_marks_obtained;
    codingTotalSum += r.coding_total_marks;
    for (const s of r.section_breakdown) {
      const key = s.section_title;
      const cur = secAgg.get(key) ?? {
        title: s.section_title,
        kind: s.kind,
        marksSum: 0,
        totalSum: 0,
        attempts: 0,
      };
      cur.marksSum += Number(s.marks_obtained || 0);
      cur.totalSum += Number(s.total_marks || 0);
      cur.attempts += 1;
      secAgg.set(key, cur);
    }
  }

  const sectionPerformance = Array.from(secAgg.values()).map((s) => ({
    title: s.title,
    kind: s.kind,
    attempts: s.attempts,
    avgPercent: s.totalSum > 0 ? Number(((s.marksSum / s.totalSum) * 100).toFixed(1)) : 0,
  }));

  return NextResponse.json({
    summary: {
      totalStudentsAttempted: uniqueStudents.size,
      totalCompletedAttempts: completed.length,
      avgScore: Number(avgScore.toFixed(1)),
      highestScore: Number(highestScore.toFixed(1)),
      lowestScore: Number(lowestScore.toFixed(1)),
      passRate: Number(passRate.toFixed(1)),
      avgCompletionSeconds,
      mcqAvgPercent: mcqTotalSum > 0 ? Number(((mcqMarksSum / mcqTotalSum) * 100).toFixed(1)) : null,
      codingAvgPercent:
        codingTotalSum > 0 ? Number(((codingMarksSum / codingTotalSum) * 100).toFixed(1)) : null,
    },
    sectionPerformance,
    results,
    tests: testOptions,
    companies,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = recalcSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid attemptId is required" }, { status: 400 });
  }

  const graded = await gradeMockTestAttempt({
    attemptId: parsed.data.attemptId,
    preserveStatus: true,
  });
  if ("error" in graded) {
    return NextResponse.json({ error: graded.error }, { status: graded.status });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.recalculate_result",
    entityType: "mock_test",
    entityId: parsed.data.attemptId,
    newValues: {
      marks_obtained: graded.marksObtained,
      total_marks: graded.totalMarks,
      percentage: graded.percentage,
      passed: graded.passed,
    },
  });

  return NextResponse.json({ ok: true, result: graded });
}
