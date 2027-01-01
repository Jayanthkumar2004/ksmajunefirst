import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";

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
    .select("id, mock_test_id, student_id, status, started_at, expires_at")
    .eq("id", params.attemptId)
    .maybeSingle();

  if (attErr || !attempt || attempt.student_id !== auth.ctx.userId) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.status !== "in_progress") {
    return NextResponse.json({ ok: true, alreadySubmitted: true, attemptId: attempt.id });
  }

  const [testRes, linksRes, answersRes] = await Promise.all([
    admin
      .from("mock_tests")
      .select("id, passing_percentage, negative_marking_enabled, default_negative_marks")
      .eq("id", attempt.mock_test_id)
      .single(),
    admin
      .from("mock_test_questions")
      .select("id, question_id, coding_problem_id, marks, negative_marks")
      .eq("mock_test_id", attempt.mock_test_id),
    admin
      .from("mock_test_answers")
      .select("id, mock_test_question_id, question_id, coding_problem_id, selected_option_ids, answer_text, coding_submission_id")
      .eq("attempt_id", attempt.id),
  ]);

  const test = testRes.data as {
    id: string;
    passing_percentage: number;
    negative_marking_enabled: boolean;
    default_negative_marks: number;
  };
  const links = (linksRes.data ?? []) as Array<{
    id: string;
    question_id: string | null;
    coding_problem_id: string | null;
    marks: number;
    negative_marks: number;
  }>;
  const answersMap = new Map(
    ((answersRes.data ?? []) as Array<{
      id: string;
      mock_test_question_id: string;
      question_id: string | null;
      coding_problem_id: string | null;
      selected_option_ids: string[];
      answer_text: string | null;
      coding_submission_id: string | null;
    }>).map((a) => [a.mock_test_question_id, a]),
  );

  const questionIds = links.map((l) => l.question_id).filter(Boolean) as string[];
  const codingIds = links.map((l) => l.coding_problem_id).filter(Boolean) as string[];

  const [qRes, optRes, cSubRes] = await Promise.all([
    questionIds.length > 0
      ? admin.from("questions").select("id, question_type, correct_answer_text").in("id", questionIds)
      : Promise.resolve({ data: [] }),
    questionIds.length > 0
      ? admin.from("question_options").select("id, question_id, is_correct").in("question_id", questionIds)
      : Promise.resolve({ data: [] }),
    codingIds.length > 0
      ? admin
          .from("coding_submissions")
          .select("id, problem_id, verdict, passed_tests, total_tests, score_awarded, submitted_at")
          .eq("student_id", attempt.student_id)
          .in("problem_id", codingIds)
          .gte("submitted_at", attempt.started_at)
          .order("score_awarded", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const qMap = new Map(
    ((qRes.data ?? []) as Array<{ id: string; question_type: string; correct_answer_text: string | null }>).map((q) => [q.id, q]),
  );
  const correctOptsMap = new Map<string, Set<string>>();
  for (const o of (optRes.data ?? []) as Array<{ id: string; question_id: string; is_correct: boolean }>) {
    if (!o.is_correct) continue;
    const set = correctOptsMap.get(o.question_id) ?? new Set<string>();
    set.add(o.id);
    correctOptsMap.set(o.question_id, set);
  }

  // Pick student's best coding submission during this attempt window for each coding problem
  const bestCodingMap = new Map<
    string,
    { id: string; verdict: string; passed_tests: number; total_tests: number; score_awarded: number }
  >();
  for (const s of (cSubRes.data ?? []) as Array<{
    id: string;
    problem_id: string;
    verdict: string;
    passed_tests: number;
    total_tests: number;
    score_awarded: number;
  }>) {
    if (!bestCodingMap.has(s.problem_id)) {
      bestCodingMap.set(s.problem_id, s);
    }
  }

  let totalMarks = 0;
  let obtainedMarks = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let codingPassedTests = 0;
  let codingTotalTests = 0;
  let codingMarksObtained = 0;

  for (const link of links) {
    const qMarks = Number(link.marks || 0);
    const qNeg = test.negative_marking_enabled
      ? Number(link.negative_marks || test.default_negative_marks || 0)
      : 0;
    totalMarks += qMarks;

    const ans = answersMap.get(link.id);

    if (link.coding_problem_id) {
      const best = bestCodingMap.get(link.coding_problem_id);
      if (!best) {
        unansweredCount += 1;
        continue;
      }
      codingPassedTests += Number(best.passed_tests || 0);
      codingTotalTests += Number(best.total_tests || 0);
      const ratio = best.total_tests > 0 ? best.passed_tests / best.total_tests : 0;
      const awarded = Number((qMarks * ratio).toFixed(2));
      const isCorrect = best.verdict === "accepted" || (best.total_tests > 0 && best.passed_tests === best.total_tests);
      codingMarksObtained += awarded;
      obtainedMarks += awarded;
      if (isCorrect) correctCount += 1;
      else incorrectCount += 1;

      await admin.from("mock_test_answers").upsert(
        {
          attempt_id: attempt.id,
          mock_test_question_id: link.id,
          coding_problem_id: link.coding_problem_id,
          coding_submission_id: best.id,
          is_correct: isCorrect,
          marks_awarded: awarded,
          is_visited: true,
          palette_status: "answered",
        },
        { onConflict: "attempt_id,mock_test_question_id" },
      );
      continue;
    }

    const q = link.question_id ? qMap.get(link.question_id) : undefined;
    if (!q || !ans) {
      unansweredCount += 1;
      continue;
    }

    const hasSelection = (ans.selected_option_ids ?? []).length > 0;
    const hasText = Boolean(ans.answer_text && ans.answer_text.trim().length > 0);
    if (!hasSelection && !hasText) {
      unansweredCount += 1;
      continue;
    }

    let isCorrect: boolean | null = false;
    const correctSet = correctOptsMap.get(q.id) ?? new Set<string>();

    if (q.question_type === "single_mcq" || q.question_type === "multi_mcq" || q.question_type === "true_false") {
      if (correctSet.size > 0) {
        const picked = new Set(ans.selected_option_ids ?? []);
        isCorrect =
          picked.size === correctSet.size &&
          Array.from(correctSet).every((cid) => picked.has(cid));
      } else if (q.correct_answer_text && hasText) {
        isCorrect =
          ans.answer_text!.trim().toLowerCase() === q.correct_answer_text.trim().toLowerCase();
      }
    } else if (q.question_type === "sql" || q.question_type === "long_answer") {
      // Self-review / manual review mode when no sandbox auto-grader is attached
      isCorrect = null;
    } else if (q.correct_answer_text && hasText) {
      const expectedList = q.correct_answer_text
        .split("|")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      isCorrect = expectedList.includes(ans.answer_text!.trim().toLowerCase());
    }

    let awarded = 0;
    if (isCorrect === true) {
      awarded = qMarks;
      correctCount += 1;
    } else if (isCorrect === false) {
      awarded = -qNeg;
      incorrectCount += 1;
    }
    obtainedMarks += awarded;

    await admin
      .from("mock_test_answers")
      .update({ is_correct: isCorrect, marks_awarded: awarded })
      .eq("id", ans.id);
  }

  const finalMarks = Math.max(0, Number(obtainedMarks.toFixed(2)));
  const percentage = totalMarks > 0 ? Number(((finalMarks / totalMarks) * 100).toFixed(2)) : 0;
  const gradedAttempted = correctCount + incorrectCount;
  const accuracy = gradedAttempted > 0 ? Number(((correctCount / gradedAttempted) * 100).toFixed(2)) : 0;
  const passed = percentage >= Number(test.passing_percentage || 40);
  const submittedAt = new Date();
  const timeTakenSeconds = Math.max(
    0,
    Math.floor((submittedAt.getTime() - new Date(attempt.started_at).getTime()) / 1000),
  );

  await admin
    .from("mock_test_attempts")
    .update({
      status: isAuto ? "auto_submitted" : "submitted",
      submitted_at: submittedAt.toISOString(),
      total_marks: totalMarks,
      marks_obtained: finalMarks,
      percentage,
      correct_count: correctCount,
      incorrect_count: incorrectCount,
      unanswered_count: unansweredCount,
      accuracy_percent: accuracy,
      time_taken_seconds: timeTakenSeconds,
      passed,
      coding_passed_tests: codingPassedTests,
      coding_total_tests: codingTotalTests,
      coding_marks_obtained: Number(codingMarksObtained.toFixed(2)),
    })
    .eq("id", attempt.id);

  return NextResponse.json({
    ok: true,
    attemptId: attempt.id,
    result: {
      totalMarks,
      marksObtained: finalMarks,
      percentage,
      correctCount,
      incorrectCount,
      unansweredCount,
      accuracy,
      timeTakenSeconds,
      passed,
    },
  });
}
