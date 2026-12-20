import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ExamAttemptClient } from "@/components/exams/exam-attempt-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { ResponsePaletteStatus, SafeExamQuestion } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function TakeExamPage({ params }: { params: { examId: string } }) {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data: exam } = await supabase
    .from("exams")
    .select("id, title")
    .eq("id", params.examId)
    .single();

  if (!exam) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
        <h2 className="mt-3 font-heading text-lg font-bold">Exam not found</h2>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/student/exams">Back to Exams</Link>
        </Button>
      </Card>
    );
  }

  // Server-authoritative RPC starts or resumes attempt and enforces timer, window & max attempts
  const { data: attempt, error: attemptErr } = await supabase.rpc("start_exam_attempt", {
    p_exam_id: params.examId,
  });

  if (attemptErr || !attempt) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-amber-500" />
        <h2 className="mt-3 font-heading text-lg font-bold">Cannot start examination</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {attemptErr?.message || "You may have reached the maximum attempt limit or are not enrolled."}
        </p>
        <Button variant="royal" className="mt-5" asChild>
          <Link href="/student/exams">Back to Exams</Link>
        </Button>
      </Card>
    );
  }

  const attemptRow = attempt as { id: string; expires_at: string };

  // Safe RPC returns questions WITHOUT is_correct or correct_answer_* columns
  const [questionsRes, savedRes] = await Promise.all([
    supabase.rpc("get_attempt_questions", { p_attempt_id: attemptRow.id }),
    supabase
      .from("exam_responses")
      .select("question_id, selected_option_ids, answer_text, is_marked_for_review, palette_status")
      .eq("attempt_id", attemptRow.id),
  ]);

  const initialResponses: Record<
    string,
    {
      selected_option_ids: string[];
      answer_text: string;
      is_marked_for_review: boolean;
      palette_status: ResponsePaletteStatus;
    }
  > = {};

  for (const r of (savedRes.data ?? []) as Array<{
    question_id: string;
    selected_option_ids: string[];
    answer_text: string | null;
    is_marked_for_review: boolean;
    palette_status: ResponsePaletteStatus;
  }>) {
    initialResponses[r.question_id] = {
      selected_option_ids: r.selected_option_ids ?? [],
      answer_text: r.answer_text ?? "",
      is_marked_for_review: r.is_marked_for_review,
      palette_status: r.palette_status,
    };
  }

  return (
    <ExamAttemptClient
      attemptId={attemptRow.id}
      examTitle={exam.title}
      expiresAtIso={attemptRow.expires_at}
      questions={(questionsRes.data ?? []) as SafeExamQuestion[]}
      initialResponses={initialResponses}
    />
  );
}
