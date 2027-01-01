import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { gradeMockTestAttempt } from "@/lib/mock-tests/grade-attempt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: { attemptId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "student"]);
  if ("response" in auth) return auth.response;

  const raw = (await request.json().catch(() => ({}))) as { auto?: boolean };
  const isAuto = Boolean(raw.auto);

  const admin = createSupabaseAdminClient();
  const { data: attempt, error: attErr } = await admin
    .from("mock_test_attempts")
    .select("id, student_id, status")
    .eq("id", params.attemptId)
    .maybeSingle();

  if (attErr || !attempt || attempt.student_id !== auth.ctx.userId) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.status !== "in_progress") {
    return NextResponse.json({ ok: true, alreadySubmitted: true, attemptId: attempt.id });
  }

  const graded = await gradeMockTestAttempt({ attemptId: attempt.id, isAuto });
  if ("error" in graded) {
    return NextResponse.json({ error: graded.error }, { status: graded.status });
  }

  return NextResponse.json({
    ok: true,
    attemptId: attempt.id,
    result: {
      totalMarks: graded.totalMarks,
      marksObtained: graded.marksObtained,
      percentage: graded.percentage,
      correctCount: graded.correctCount,
      incorrectCount: graded.incorrectCount,
      unansweredCount: graded.unansweredCount,
      accuracy: graded.accuracy,
      timeTakenSeconds: graded.timeTakenSeconds,
      passed: graded.passed,
      mcqMarksObtained: graded.mcqMarksObtained,
      mcqTotalMarks: graded.mcqTotalMarks,
      codingMarksObtained: graded.codingMarksObtained,
      codingTotalMarks: graded.codingTotalMarks,
      sectionBreakdown: graded.sectionBreakdown,
    },
  });
}
