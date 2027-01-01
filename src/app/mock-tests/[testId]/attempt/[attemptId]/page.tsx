import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MockExamClient } from "@/components/mock-tests/mock-exam-client";
import type { SafeMockQuestion } from "@/lib/mock-tests";

export const dynamic = "force-dynamic";

export default async function MockExamAttemptPage({
  params,
}: {
  params: { testId: string; attemptId: string };
}) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const admin = createSupabaseAdminClient();

  const [attRes, testRes, linksRes, savedRes] = await Promise.all([
    admin
      .from("mock_test_attempts")
      .select("id, mock_test_id, student_id, status, expires_at")
      .eq("id", params.attemptId)
      .maybeSingle(),
    admin.from("mock_tests").select("id, title").eq("id", params.testId).maybeSingle(),
    admin
      .from("mock_test_questions")
      .select("id, section_id, question_id, coding_problem_id, marks, negative_marks, sort_order")
      .eq("mock_test_id", params.testId)
      .order("sort_order"),
    admin
      .from("mock_test_answers")
      .select("mock_test_question_id, selected_option_ids, answer_text, coding_submission_id, code_language, is_marked_for_review, palette_status")
      .eq("attempt_id", params.attemptId),
  ]);

  if (!attRes.data || attRes.data.student_id !== session.userId || attRes.data.mock_test_id !== params.testId) {
    notFound();
  }
  if (attRes.data.status !== "in_progress") {
    redirect(`/mock-tests/${params.testId}/result/${params.attemptId}`);
  }

  const links = (linksRes.data ?? []) as Array<{
    id: string;
    section_id: string | null;
    question_id: string | null;
    coding_problem_id: string | null;
    marks: number;
    negative_marks: number;
    sort_order: number;
  }>;

  const qIds = links.map((l) => l.question_id).filter(Boolean) as string[];
  const cIds = links.map((l) => l.coding_problem_id).filter(Boolean) as string[];

  // NEVER select correct_answer_text, is_correct, or hidden coding_test_cases here!
  const [qRes, optRes, cRes] = await Promise.all([
    qIds.length > 0
      ? admin.from("questions").select("id, question_type, subject, topic, difficulty, prompt, code_snippet").in("id", qIds)
      : Promise.resolve({ data: [] }),
    qIds.length > 0
      ? admin.from("question_options").select("id, question_id, option_text, sort_order").in("question_id", qIds).order("sort_order")
      : Promise.resolve({ data: [] }),
    cIds.length > 0
      ? admin
          .from("coding_problems")
          .select("id, title, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, time_limit_seconds, memory_limit_kb, supported_languages, starter_code, total_marks")
          .in("id", cIds)
      : Promise.resolve({ data: [] }),
  ]);

  const qMap = new Map(((qRes.data ?? []) as Array<Record<string, unknown>>).map((q) => [String(q.id), q]));
  const cMap = new Map(((cRes.data ?? []) as Array<Record<string, unknown>>).map((c) => [String(c.id), c]));
  const optsByQ = new Map<string, Array<{ id: string; option_text: string; sort_order: number }>>();
  for (const o of (optRes.data ?? []) as Array<{ id: string; question_id: string; option_text: string; sort_order: number }>) {
    const arr = optsByQ.get(o.question_id) ?? [];
    arr.push({ id: o.id, option_text: o.option_text, sort_order: o.sort_order });
    optsByQ.set(o.question_id, arr);
  }

  const safeQuestions: SafeMockQuestion[] = links.map((l) => {
    if (l.coding_problem_id && cMap.has(l.coding_problem_id)) {
      const cp = cMap.get(l.coding_problem_id)! as unknown as NonNullable<SafeMockQuestion["coding_problem"]>;
      return {
        mock_test_question_id: l.id,
        section_id: l.section_id,
        section_title: null,
        question_id: null,
        coding_problem_id: l.coding_problem_id,
        marks: Number(l.marks),
        negative_marks: Number(l.negative_marks),
        sort_order: l.sort_order,
        kind: "coding",
        question_type: "coding",
        subject: "Coding",
        topic: null,
        difficulty: cp.difficulty,
        prompt: cp.description,
        code_snippet: null,
        options: [],
        coding_problem: cp,
      };
    }
    const q = l.question_id ? qMap.get(l.question_id) : undefined;
    return {
      mock_test_question_id: l.id,
      section_id: l.section_id,
      section_title: null,
      question_id: l.question_id,
      coding_problem_id: null,
      marks: Number(l.marks),
      negative_marks: Number(l.negative_marks),
      sort_order: l.sort_order,
      kind: "question",
      question_type: String(q?.question_type ?? "single_mcq"),
      subject: (q?.subject as string | null) ?? null,
      topic: (q?.topic as string | null) ?? null,
      difficulty: String(q?.difficulty ?? "medium"),
      prompt: String(q?.prompt ?? ""),
      code_snippet: (q?.code_snippet as string | null) ?? null,
      options: l.question_id ? (optsByQ.get(l.question_id) ?? []) : [],
    };
  });

  const initialAnswers: Record<string, {
    selected_option_ids: string[];
    answer_text: string;
    coding_submission_id: string | null;
    code_language: string | null;
    is_marked_for_review: boolean;
    palette_status: "not_visited" | "not_answered" | "answered" | "marked_review" | "answered_marked_review";
  }> = {};

  for (const r of (savedRes.data ?? []) as Array<{
    mock_test_question_id: string;
    selected_option_ids: string[];
    answer_text: string | null;
    coding_submission_id: string | null;
    code_language: string | null;
    is_marked_for_review: boolean;
    palette_status: "not_visited" | "not_answered" | "answered" | "marked_review" | "answered_marked_review";
  }>) {
    initialAnswers[r.mock_test_question_id] = {
      selected_option_ids: r.selected_option_ids ?? [],
      answer_text: r.answer_text ?? "",
      coding_submission_id: r.coding_submission_id ?? null,
      code_language: r.code_language ?? null,
      is_marked_for_review: Boolean(r.is_marked_for_review),
      palette_status: r.palette_status,
    };
  }

  return (
    <MockExamClient
      testId={params.testId}
      attemptId={params.attemptId}
      testTitle={testRes.data?.title ?? "Mock Test"}
      expiresAtIso={attRes.data.expires_at}
      questions={safeQuestions}
      initialAnswers={initialAnswers}
    />
  );
}
