import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const saveAnswerSchema = z.object({
  mockTestQuestionId: z.string().uuid(),
  questionId: z.string().uuid().nullable().optional(),
  codingProblemId: z.string().uuid().nullable().optional(),
  selectedOptionIds: z.array(z.string().uuid()).default([]),
  answerText: z.string().max(50000).nullable().optional(),
  codingSubmissionId: z.string().uuid().nullable().optional(),
  codeLanguage: z.string().max(30).nullable().optional(),
  isMarkedForReview: z.boolean().default(false),
  paletteStatus: z.enum([
    "not_visited",
    "not_answered",
    "answered",
    "marked_review",
    "answered_marked_review",
  ]),
  timeSpentSeconds: z.coerce.number().int().min(0).max(86400).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { attemptId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "student"]);
  if ("response" in auth) return auth.response;

  const parsed = saveAnswerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid answer payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: attempt, error: attErr } = await admin
    .from("mock_test_attempts")
    .select("id, student_id, status, expires_at")
    .eq("id", params.attemptId)
    .maybeSingle();

  if (attErr || !attempt || attempt.student_id !== auth.ctx.userId) {
    return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
  }
  if (attempt.status !== "in_progress") {
    return NextResponse.json({ error: "This attempt has already been submitted." }, { status: 409 });
  }
  if (new Date(attempt.expires_at).getTime() + 15_000 < Date.now()) {
    return NextResponse.json({ error: "Time expired for this attempt." }, { status: 409 });
  }

  const d = parsed.data;
  const { error } = await admin.from("mock_test_answers").upsert(
    {
      attempt_id: params.attemptId,
      mock_test_question_id: d.mockTestQuestionId,
      question_id: d.questionId ?? null,
      coding_problem_id: d.codingProblemId ?? null,
      selected_option_ids: d.selectedOptionIds,
      answer_text: d.answerText ?? null,
      coding_submission_id: d.codingSubmissionId ?? null,
      code_language: d.codeLanguage ?? null,
      is_marked_for_review: d.isMarkedForReview,
      is_visited: true,
      palette_status: d.paletteStatus,
      ...(d.timeSpentSeconds !== undefined ? { time_spent_seconds: d.timeSpentSeconds } : {}),
      saved_at: new Date().toISOString(),
    },
    { onConflict: "attempt_id,mock_test_question_id" },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, savedAt: new Date().toISOString() });
}
