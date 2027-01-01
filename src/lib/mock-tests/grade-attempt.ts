import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import type { SectionBreakdownItem } from "@/lib/mock-tests";

export interface GradeAttemptResult {
  totalMarks: number;
  marksObtained: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  accuracy: number;
  timeTakenSeconds: number;
  passed: boolean;
  mcqMarksObtained: number;
  mcqTotalMarks: number;
  codingMarksObtained: number;
  codingTotalMarks: number;
  codingPassedTests: number;
  codingTotalTests: number;
  sectionBreakdown: SectionBreakdownItem[];
}

/**
 * Shared server-side grading engine using verified database answer keys.
 * Used by both student submission and admin result recalculation.
 */
export async function gradeMockTestAttempt(params: {
  attemptId: string;
  isAuto?: boolean;
  preserveStatus?: boolean;
}): Promise<GradeAttemptResult | { error: string; status: number }> {
  const admin = createSupabaseAdminClient();
  const { data: attempt, error: attErr } = await admin
    .from("mock_test_attempts")
    .select("id, mock_test_id, student_id, status, started_at, submitted_at, expires_at")
    .eq("id", params.attemptId)
    .maybeSingle();

  if (attErr || !attempt) {
    return { error: "Attempt not found", status: 404 };
  }

  const [testRes, sectionsRes, linksRes, answersRes] = await Promise.all([
    admin
      .from("mock_tests")
      .select("id, passing_percentage, negative_marking_enabled, default_negative_marks")
      .eq("id", attempt.mock_test_id)
      .single(),
    admin
      .from("mock_test_sections")
      .select("id, title, sort_order")
      .eq("mock_test_id", attempt.mock_test_id)
      .order("sort_order"),
    admin
      .from("mock_test_questions")
      .select("id, section_id, question_id, coding_problem_id, marks, negative_marks, sort_order")
      .eq("mock_test_id", attempt.mock_test_id)
      .order("sort_order"),
    admin
      .from("mock_test_answers")
      .select(
        "id, mock_test_question_id, question_id, coding_problem_id, selected_option_ids, answer_text, coding_submission_id, code_language",
      )
      .eq("attempt_id", attempt.id),
  ]);

  if (testRes.error || !testRes.data) {
    return { error: "Mock test not found", status: 404 };
  }

  const test = testRes.data as {
    id: string;
    passing_percentage: number;
    negative_marking_enabled: boolean;
    default_negative_marks: number;
  };
  const sections = (sectionsRes.data ?? []) as Array<{ id: string; title: string; sort_order: number }>;
  const sectionTitleMap = new Map(sections.map((s) => [s.id, s.title]));

  const links = (linksRes.data ?? []) as Array<{
    id: string;
    section_id: string | null;
    question_id: string | null;
    coding_problem_id: string | null;
    marks: number;
    negative_marks: number;
    sort_order: number;
  }>;

  const answersMap = new Map(
    (
      (answersRes.data ?? []) as Array<{
        id: string;
        mock_test_question_id: string;
        question_id: string | null;
        coding_problem_id: string | null;
        selected_option_ids: string[];
        answer_text: string | null;
        coding_submission_id: string | null;
        code_language: string | null;
      }>
    ).map((a) => [a.mock_test_question_id, a]),
  );

  const questionIds = links.map((l) => l.question_id).filter(Boolean) as string[];
  const codingIds = links.map((l) => l.coding_problem_id).filter(Boolean) as string[];
  const endBound = attempt.submitted_at || new Date().toISOString();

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
          .select("id, problem_id, language, verdict, passed_tests, total_tests, score_awarded, submitted_at")
          .eq("student_id", attempt.student_id)
          .in("problem_id", codingIds)
          .gte("submitted_at", attempt.started_at)
          .lte("submitted_at", endBound)
          .order("passed_tests", { ascending: false })
          .order("score_awarded", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const qMap = new Map(
    ((qRes.data ?? []) as Array<{ id: string; question_type: string; correct_answer_text: string | null }>).map(
      (q) => [q.id, q],
    ),
  );
  const correctOptsMap = new Map<string, Set<string>>();
  for (const o of (optRes.data ?? []) as Array<{ id: string; question_id: string; is_correct: boolean }>) {
    if (!o.is_correct) continue;
    const set = correctOptsMap.get(o.question_id) ?? new Set<string>();
    set.add(o.id);
    correctOptsMap.set(o.question_id, set);
  }

  const bestCodingMap = new Map<
    string,
    { id: string; language: string | null; verdict: string; passed_tests: number; total_tests: number; score_awarded: number }
  >();
  for (const s of (cSubRes.data ?? []) as Array<{
    id: string;
    problem_id: string;
    language: string | null;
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
  let mcqMarksObtained = 0;
  let mcqTotalMarks = 0;
  let codingPassedTests = 0;
  let codingTotalTests = 0;
  let codingMarksObtained = 0;
  let codingTotalMarks = 0;

  interface SecAccum {
    section_id: string | null;
    section_title: string;
    hasMcq: boolean;
    hasCoding: boolean;
    total_questions: number;
    answered: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    marks_obtained: number;
    total_marks: number;
  }
  const secAccums = new Map<string, SecAccum>();
  const getSecAccum = (sectionId: string | null, isCoding: boolean): SecAccum => {
    const key = sectionId ?? (isCoding ? "__coding__" : "__general__");
    let cur = secAccums.get(key);
    if (!cur) {
      const title = sectionId
        ? sectionTitleMap.get(sectionId) ?? "Section"
        : isCoding
          ? "Coding Section"
          : "Objective / MCQ Section";
      cur = {
        section_id: sectionId,
        section_title: title,
        hasMcq: false,
        hasCoding: false,
        total_questions: 0,
        answered: 0,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
        marks_obtained: 0,
        total_marks: 0,
      };
      secAccums.set(key, cur);
    }
    return cur;
  };

  for (const link of links) {
    const qMarks = Number(link.marks || 0);
    const qNeg = test.negative_marking_enabled
      ? Number(link.negative_marks || test.default_negative_marks || 0)
      : 0;
    totalMarks += qMarks;

    const isCoding = Boolean(link.coding_problem_id);
    const sec = getSecAccum(link.section_id, isCoding);
    sec.total_questions += 1;
    sec.total_marks += qMarks;
    if (isCoding) {
      sec.hasCoding = true;
      codingTotalMarks += qMarks;
    } else {
      sec.hasMcq = true;
      mcqTotalMarks += qMarks;
    }

    const ans = answersMap.get(link.id);

    if (link.coding_problem_id) {
      const best = bestCodingMap.get(link.coding_problem_id);
      if (!best) {
        unansweredCount += 1;
        sec.unanswered += 1;
        if (ans) {
          await admin
            .from("mock_test_answers")
            .update({ is_correct: null, marks_awarded: 0 })
            .eq("id", ans.id);
        }
        continue;
      }
      codingPassedTests += Number(best.passed_tests || 0);
      codingTotalTests += Number(best.total_tests || 0);
      const ratio = best.total_tests > 0 ? best.passed_tests / best.total_tests : 0;
      const awarded = Number((qMarks * ratio).toFixed(2));
      const isCorrect =
        best.verdict === "accepted" || (best.total_tests > 0 && best.passed_tests === best.total_tests);

      codingMarksObtained += awarded;
      obtainedMarks += awarded;
      sec.answered += 1;
      sec.marks_obtained += awarded;
      if (isCorrect) {
        correctCount += 1;
        sec.correct += 1;
      } else {
        incorrectCount += 1;
        sec.incorrect += 1;
      }

      await admin.from("mock_test_answers").upsert(
        {
          attempt_id: attempt.id,
          mock_test_question_id: link.id,
          coding_problem_id: link.coding_problem_id,
          coding_submission_id: best.id,
          code_language: best.language ?? ans?.code_language ?? null,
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
      sec.unanswered += 1;
      continue;
    }

    const hasSelection = (ans.selected_option_ids ?? []).length > 0;
    const hasText = Boolean(ans.answer_text && ans.answer_text.trim().length > 0);
    if (!hasSelection && !hasText) {
      unansweredCount += 1;
      sec.unanswered += 1;
      await admin
        .from("mock_test_answers")
        .update({ is_correct: null, marks_awarded: 0 })
        .eq("id", ans.id);
      continue;
    }

    sec.answered += 1;
    let isCorrect: boolean | null = false;
    const correctSet = correctOptsMap.get(q.id) ?? new Set<string>();

    if (
      q.question_type === "single_mcq" ||
      q.question_type === "multi_mcq" ||
      q.question_type === "true_false"
    ) {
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
      sec.correct += 1;
    } else if (isCorrect === false) {
      awarded = -qNeg;
      incorrectCount += 1;
      sec.incorrect += 1;
    }
    mcqMarksObtained += awarded;
    obtainedMarks += awarded;
    sec.marks_obtained += awarded;

    await admin
      .from("mock_test_answers")
      .update({ is_correct: isCorrect, marks_awarded: awarded })
      .eq("id", ans.id);
  }

  const sectionBreakdown: SectionBreakdownItem[] = Array.from(secAccums.values()).map((s) => ({
    section_id: s.section_id,
    section_title: s.section_title,
    kind: s.hasMcq && s.hasCoding ? "mixed" : s.hasCoding ? "coding" : "mcq",
    total_questions: s.total_questions,
    answered: s.answered,
    correct: s.correct,
    incorrect: s.incorrect,
    unanswered: s.unanswered,
    marks_obtained: Math.max(0, Number(s.marks_obtained.toFixed(2))),
    total_marks: Number(s.total_marks.toFixed(2)),
  }));

  const finalMarks = Math.max(0, Number(obtainedMarks.toFixed(2)));
  const finalMcqMarks = Math.max(0, Number(mcqMarksObtained.toFixed(2)));
  const finalCodingMarks = Number(codingMarksObtained.toFixed(2));
  const percentage = totalMarks > 0 ? Number(((finalMarks / totalMarks) * 100).toFixed(2)) : 0;
  const gradedAttempted = correctCount + incorrectCount;
  const accuracy =
    gradedAttempted > 0 ? Number(((correctCount / gradedAttempted) * 100).toFixed(2)) : 0;
  const passed = percentage >= Number(test.passing_percentage || 40);
  const submittedAtIso = params.preserveStatus && attempt.submitted_at
    ? attempt.submitted_at
    : new Date().toISOString();
  const timeTakenSeconds = Math.max(
    0,
    Math.floor((new Date(submittedAtIso).getTime() - new Date(attempt.started_at).getTime()) / 1000),
  );

  const baseUpdate = {
    status: params.preserveStatus ? attempt.status : params.isAuto ? "auto_submitted" : "submitted",
    submitted_at: submittedAtIso,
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
    coding_marks_obtained: finalCodingMarks,
  };

  const extendedRes = await admin
    .from("mock_test_attempts")
    .update({
      ...baseUpdate,
      mcq_marks_obtained: finalMcqMarks,
      mcq_total_marks: Number(mcqTotalMarks.toFixed(2)),
      coding_total_marks: Number(codingTotalMarks.toFixed(2)),
      section_breakdown: sectionBreakdown,
    })
    .eq("id", attempt.id);

  if (extendedRes.error && isMissingSchemaError(extendedRes.error)) {
    await admin.from("mock_test_attempts").update(baseUpdate).eq("id", attempt.id);
  }

  return {
    totalMarks,
    marksObtained: finalMarks,
    percentage,
    correctCount,
    incorrectCount,
    unansweredCount,
    accuracy,
    timeTakenSeconds,
    passed,
    mcqMarksObtained: finalMcqMarks,
    mcqTotalMarks: Number(mcqTotalMarks.toFixed(2)),
    codingMarksObtained: finalCodingMarks,
    codingTotalMarks: Number(codingTotalMarks.toFixed(2)),
    codingPassedTests,
    codingTotalTests,
    sectionBreakdown,
  };
}
