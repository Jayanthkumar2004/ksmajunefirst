import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { inferTestFormat } from "@/lib/mock-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface MockLeaderboardEntry {
  rank: number;
  student_id: string;
  full_name: string;
  avatar_url: string | null;
  attempt_id: string;
  marks_obtained: number;
  total_marks: number;
  percentage: number;
  accuracy_percent: number;
  time_taken_seconds: number;
  submitted_at: string;
}

/**
 * Public-safe Mock Test Leaderboard API.
 * Strictly ranks ONE mock test at a time (never mixes different tests).
 * Excludes in_progress/abandoned attempts.
 * Never exposes emails, answer keys, passwords, or private submission data.
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "student", "instructor", "mentor"]);
  if ("response" in auth) return auth.response;

  const sp = new URL(request.url).searchParams;
  const requestedTestId = sp.get("testId") || "";
  const companyFilter = (sp.get("company") || "all").trim();
  const formatFilter = sp.get("testFormat") || "all";
  const basis = sp.get("basis") === "latest" ? "latest" : "best";

  const isAdmin =
    auth.ctx.roles.includes("super_admin") ||
    auth.ctx.roles.includes("admin") ||
    auth.ctx.roles.includes("instructor");

  const admin = createSupabaseAdminClient();

  const buildTestsQuery = (cols: string) => {
    let q = admin
      .from("mock_tests")
      .select(cols)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!isAdmin) {
      q = q.eq("status", "published").eq("is_enabled", true);
    }
    return q;
  };

  const [initialTestsRes, linksRes] = await Promise.all([
    buildTestsQuery("id, title, company_name, test_format, total_marks, status"),
    admin.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
  ]);

  let testsRes = initialTestsRes;
  if (testsRes.error && isMissingSchemaError(testsRes.error)) {
    const fb = await buildTestsQuery("id, title, company_name, total_marks, status");
    if (!fb.error) testsRes = fb as unknown as typeof initialTestsRes;
  }

  if (testsRes.error) {
    if (isMissingSchemaError(testsRes.error)) {
      return NextResponse.json({
        migrationRequired: true,
        tests: [],
        companies: [],
        selectedTestId: null,
        basis,
        entries: [],
        top10: [],
        myEntry: null,
        totalParticipants: 0,
      });
    }
    return NextResponse.json({ error: testsRes.error.message }, { status: 400 });
  }

  const qCounts = new Map<string, { total: number; coding: number }>();
  for (const l of (linksRes.data ?? []) as Array<{ mock_test_id: string; coding_problem_id: string | null }>) {
    const cur = qCounts.get(l.mock_test_id) ?? { total: 0, coding: 0 };
    cur.total += 1;
    if (l.coding_problem_id) cur.coding += 1;
    qCounts.set(l.mock_test_id, cur);
  }

  const allTests = ((testsRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    company_name: string | null;
    test_format?: string | null;
    total_marks: number;
    status: string;
  }>).map((t) => {
    const c = qCounts.get(t.id) ?? { total: 0, coding: 0 };
    return {
      id: t.id,
      title: t.title,
      company_name: t.company_name,
      test_format: inferTestFormat(t.test_format, c.total, c.coding),
      total_marks: Number(t.total_marks || 0),
    };
  });

  const companies = Array.from(
    new Set(allTests.map((t) => t.company_name?.trim()).filter(Boolean) as string[]),
  ).sort((a, b) => a.localeCompare(b));

  const filteredTests = allTests.filter((t) => {
    if (companyFilter !== "all" && (t.company_name ?? "").toLowerCase() !== companyFilter.toLowerCase()) {
      return false;
    }
    if (formatFilter !== "all" && t.test_format !== formatFilter) return false;
    return true;
  });

  const selectedTest =
    filteredTests.find((t) => t.id === requestedTestId) ??
    filteredTests[0] ??
    null;

  if (!selectedTest) {
    return NextResponse.json({
      tests: filteredTests,
      companies,
      selectedTestId: null,
      selectedTest: null,
      basis,
      entries: [],
      top10: [],
      myEntry: null,
      totalParticipants: 0,
      summary: null,
    });
  }

  // Try high-speed PostgreSQL RPC first; fall back cleanly if 0020 hasn't been applied yet.
  const rpcRes = await admin.rpc("get_mock_test_leaderboard", {
    p_mock_test_id: selectedTest.id,
    p_basis: basis,
    p_limit: 500,
  });

  let entries: MockLeaderboardEntry[] = [];
  let totalParticipants = 0;

  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    const rows = rpcRes.data as Array<{
      rank: number | string;
      student_id: string;
      full_name: string;
      avatar_url: string | null;
      attempt_id: string;
      marks_obtained: number | string;
      total_marks: number | string;
      percentage: number | string;
      accuracy_percent: number | string;
      time_taken_seconds: number | string;
      submitted_at: string;
      total_participants: number | string;
    }>;
    totalParticipants = rows[0] ? Number(rows[0].total_participants) : 0;
    entries = rows.map((r) => ({
      rank: Number(r.rank),
      student_id: r.student_id,
      full_name: r.full_name,
      avatar_url: r.avatar_url,
      attempt_id: r.attempt_id,
      marks_obtained: Number(r.marks_obtained),
      total_marks: Number(r.total_marks),
      percentage: Number(r.percentage),
      accuracy_percent: Number(r.accuracy_percent),
      time_taken_seconds: Number(r.time_taken_seconds),
      submitted_at: r.submitted_at,
    }));
  } else {
    // Equivalent JS ranking fallback (never exposes private fields)
    const { data: rawAttempts } = await admin
      .from("mock_test_attempts")
      .select(
        "id, student_id, marks_obtained, total_marks, percentage, accuracy_percent, time_taken_seconds, submitted_at, started_at, profiles(full_name, avatar_url)",
      )
      .eq("mock_test_id", selectedTest.id)
      .in("status", ["submitted", "auto_submitted", "graded"])
      .limit(2000);

    type AttRow = {
      id: string;
      student_id: string;
      marks_obtained: number;
      total_marks: number;
      percentage: number;
      accuracy_percent: number;
      time_taken_seconds: number;
      submitted_at: string | null;
      started_at: string;
      profiles?: { full_name?: string; avatar_url?: string | null } | null;
    };

    const byStudent = new Map<string, AttRow>();
    for (const row of (rawAttempts ?? []) as unknown as AttRow[]) {
      const prev = byStudent.get(row.student_id);
      if (!prev) {
        byStudent.set(row.student_id, row);
        continue;
      }
      const rowTime = new Date(row.submitted_at ?? row.started_at).getTime();
      const prevTime = new Date(prev.submitted_at ?? prev.started_at).getTime();
      if (basis === "latest") {
        if (rowTime > prevTime) byStudent.set(row.student_id, row);
      } else {
        const better =
          Number(row.marks_obtained) > Number(prev.marks_obtained) ||
          (Number(row.marks_obtained) === Number(prev.marks_obtained) &&
            Number(row.accuracy_percent) > Number(prev.accuracy_percent)) ||
          (Number(row.marks_obtained) === Number(prev.marks_obtained) &&
            Number(row.accuracy_percent) === Number(prev.accuracy_percent) &&
            Number(row.time_taken_seconds) < Number(prev.time_taken_seconds)) ||
          (Number(row.marks_obtained) === Number(prev.marks_obtained) &&
            Number(row.accuracy_percent) === Number(prev.accuracy_percent) &&
            Number(row.time_taken_seconds) === Number(prev.time_taken_seconds) &&
            rowTime < prevTime);
        if (better) byStudent.set(row.student_id, row);
      }
    }

    const sorted = Array.from(byStudent.values()).sort((a, b) => {
      const mDiff = Number(b.marks_obtained) - Number(a.marks_obtained);
      if (mDiff !== 0) return mDiff;
      const aDiff = Number(b.accuracy_percent) - Number(a.accuracy_percent);
      if (aDiff !== 0) return aDiff;
      const tDiff = Number(a.time_taken_seconds) - Number(b.time_taken_seconds);
      if (tDiff !== 0) return tDiff;
      return (
        new Date(a.submitted_at ?? a.started_at).getTime() -
        new Date(b.submitted_at ?? b.started_at).getTime()
      );
    });

    totalParticipants = sorted.length;
    let lastRank = 0;
    let prevKey = "";
    entries = sorted.map((r, idx) => {
      const subIso = r.submitted_at ?? r.started_at;
      const tieKey = `${Number(r.marks_obtained)}|${Number(r.accuracy_percent)}|${Number(r.time_taken_seconds)}|${subIso}`;
      const rank = idx === 0 ? 1 : tieKey === prevKey ? lastRank : idx + 1;
      lastRank = rank;
      prevKey = tieKey;
      return {
        rank,
        student_id: r.student_id,
        full_name: r.profiles?.full_name ?? "Student",
        avatar_url: r.profiles?.avatar_url ?? null,
        attempt_id: r.id,
        marks_obtained: Number(r.marks_obtained),
        total_marks: Number(r.total_marks),
        percentage: Number(r.percentage),
        accuracy_percent: Number(r.accuracy_percent),
        time_taken_seconds: Number(r.time_taken_seconds),
        submitted_at: subIso,
      };
    });
  }

  const myEntry = entries.find((e) => e.student_id === auth.ctx.userId) ?? null;
  const pctList = entries.map((e) => e.percentage);
  const summary =
    entries.length > 0
      ? {
          avgScore: Number((pctList.reduce((s, v) => s + v, 0) / pctList.length).toFixed(1)),
          highestScore: Number(Math.max(...pctList).toFixed(1)),
          lowestScore: Number(Math.min(...pctList).toFixed(1)),
          avgTimeSeconds: Math.round(
            entries.reduce((s, e) => s + e.time_taken_seconds, 0) / entries.length,
          ),
        }
      : null;

  return NextResponse.json({
    tests: filteredTests,
    companies,
    selectedTestId: selectedTest.id,
    selectedTest,
    basis,
    entries,
    top10: entries.slice(0, 10),
    myEntry,
    totalParticipants,
    summary,
  });
}
