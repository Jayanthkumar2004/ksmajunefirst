import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { syncStudentStreakInDb } from "@/lib/streaks-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const submitPracticeSchema = z.object({
  practiceSetId: z.string().uuid(),
  timeTakenSeconds: z.number().int().min(0).max(86400).default(0),
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      selectedOptionIds: z.array(z.string().uuid()).default([]),
      answerText: z.string().max(10000).optional(),
    }),
  ),
});

export async function POST(request: NextRequest) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const parsed = submitPracticeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid submission payload" },
      { status: 400 },
    );
  }

  const { practiceSetId, timeTakenSeconds, answers } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: setRow, error: setErr } = await admin
    .from("practice_sets")
    .select("id, title, category, difficulty, time_limit_minutes, question_ids, is_published")
    .eq("id", practiceSetId)
    .single();

  if (setErr || !setRow || !setRow.is_published) {
    return NextResponse.json({ error: "Practice test not found" }, { status: 404 });
  }

  const questionIds = (setRow.question_ids ?? []) as string[];
  if (questionIds.length === 0) {
    return NextResponse.json({ error: "Practice test has no questions" }, { status: 400 });
  }

  const [questionsRes, optionsRes] = await Promise.all([
    admin
      .from("questions")
      .select("id, question_type, correct_answer_text, explanation, subject, topic")
      .in("id", questionIds),
    admin
      .from("question_options")
      .select("id, question_id, is_correct")
      .in("question_id", questionIds),
  ]);

  const qMap = new Map<
    string,
    {
      id: string;
      question_type: string;
      correct_answer_text: string | null;
      explanation: string | null;
      subject: string | null;
      topic: string | null;
    }
  >();
  for (const q of (questionsRes.data ?? []) as Array<{
    id: string;
    question_type: string;
    correct_answer_text: string | null;
    explanation: string | null;
    subject: string | null;
    topic: string | null;
  }>) {
    qMap.set(q.id, q);
  }

  const correctOptsMap = new Map<string, string[]>();
  for (const o of (optionsRes.data ?? []) as Array<{
    id: string;
    question_id: string;
    is_correct: boolean;
  }>) {
    if (o.is_correct) {
      const list = correctOptsMap.get(o.question_id) ?? [];
      list.push(o.id);
      correctOptsMap.set(o.question_id, list);
    }
  }

  const ansMap = new Map(answers.map((a) => [a.questionId, a]));
  let correctCount = 0;

  const breakdown: Array<{
    questionId: string;
    isCorrect: boolean;
    correctOptionIds: string[];
    correctAnswerText: string | null;
    explanation: string | null;
  }> = [];

  const responseRows: Array<{
    question_id: string;
    selected_option_ids: string[];
    answer_text: string | null;
    is_correct: boolean;
  }> = [];

  for (const qid of questionIds) {
    const q = qMap.get(qid);
    if (!q) continue;

    const ans = ansMap.get(qid);
    const selected = [...(ans?.selectedOptionIds ?? [])].sort();
    const text = (ans?.answerText ?? "").trim();
    const correctIds = [...(correctOptsMap.get(qid) ?? [])].sort();

    let isCorrect = false;
    if (["single_mcq", "multi_mcq", "true_false", "code_output", "find_error"].includes(q.question_type)) {
      isCorrect =
        correctIds.length > 0 &&
        selected.length === correctIds.length &&
        selected.every((val, i) => val === correctIds[i]);
    } else if (["fill_blank", "one_word"].includes(q.question_type)) {
      isCorrect =
        Boolean(q.correct_answer_text?.trim()) &&
        text.toLowerCase() === q.correct_answer_text!.trim().toLowerCase();
    } else {
      // Subjective practice answers mark attempted without auto-grading falsely
      isCorrect = false;
    }

    if (isCorrect) correctCount += 1;

    responseRows.push({
      question_id: qid,
      selected_option_ids: selected,
      answer_text: text || null,
      is_correct: isCorrect,
    });

    breakdown.push({
      questionId: qid,
      isCorrect,
      correctOptionIds: correctIds,
      correctAnswerText: q.correct_answer_text,
      explanation: q.explanation,
    });

    // Update topic performance when objectively gradable
    if (
      q.topic &&
      ["single_mcq", "multi_mcq", "true_false", "code_output", "find_error", "fill_blank", "one_word"].includes(
        q.question_type,
      )
    ) {
      const subject = q.subject || setRow.category || "General";
      const { data: existing } = await admin
        .from("student_topic_performance")
        .select("id, total_attempts, correct_attempts")
        .eq("student_id", user.id)
        .eq("subject", subject)
        .eq("topic", q.topic)
        .maybeSingle();

      if (existing) {
        const nextTotal = existing.total_attempts + 1;
        const nextCorrect = existing.correct_attempts + (isCorrect ? 1 : 0);
        await admin
          .from("student_topic_performance")
          .update({
            total_attempts: nextTotal,
            correct_attempts: nextCorrect,
            accuracy_percent: Number(((nextCorrect / nextTotal) * 100).toFixed(2)),
            last_attempted_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
      } else {
        await admin.from("student_topic_performance").insert({
          student_id: user.id,
          subject,
          topic: q.topic,
          total_attempts: 1,
          correct_attempts: isCorrect ? 1 : 0,
          accuracy_percent: isCorrect ? 100 : 0,
          last_attempted_at: new Date().toISOString(),
        });
      }
    }
  }

  const totalQuestions = responseRows.length;
  const accuracyPercent =
    totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(2)) : 0;

  const { data: attempt, error: attErr } = await admin
    .from("practice_attempts")
    .insert({
      practice_set_id: practiceSetId,
      student_id: user.id,
      category: setRow.category,
      difficulty: setRow.difficulty,
      is_timed: Boolean(setRow.time_limit_minutes),
      total_questions: totalQuestions,
      correct_count: correctCount,
      accuracy_percent: accuracyPercent,
      time_taken_seconds: timeTakenSeconds,
      completed_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (attErr || !attempt) {
    return NextResponse.json(
      { error: attErr?.message || "Failed to save practice attempt" },
      { status: 500 },
    );
  }

  if (responseRows.length > 0) {
    await admin.from("practice_responses").insert(
      responseRows.map((r) => ({ ...r, attempt_id: attempt.id })),
    );
  }

  if (correctCount > 0) {
    await admin.rpc("award_points", {
      p_student_id: user.id,
      p_event_type: "practice_completion",
      p_points: Math.min(50, correctCount * 5),
      p_idempotency_key: `practice_attempt:${attempt.id}`,
      p_reference_type: "practice_attempt",
      p_reference_id: attempt.id,
      p_description: `Completed practice: ${setRow.title}`,
    });
  }

  await syncStudentStreakInDb(admin, user.id);

  return NextResponse.json({
    attemptId: attempt.id,
    totalQuestions,
    correctCount,
    accuracyPercent,
    breakdown,
  });
}
