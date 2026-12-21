import Link from "next/link";
import { AlertCircle, ArrowLeft, Award, ClipboardList, HelpCircle, Lock } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ExamAttemptClient } from "@/components/exams/exam-attempt-client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ResponsePaletteStatus, SafeExamQuestion } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function TakeExamPage({ params }: { params: { examId: string } }) {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data: exam } = await supabase
    .from("exams")
    .select("id, title, duration_minutes, total_marks, max_attempts")
    .eq("id", params.examId)
    .single();

  if (!exam) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-2 py-8">
        <Card className="w-full max-w-md overflow-hidden shadow-card">
          <div className="h-1 w-full bg-destructive/70" />
          <CardContent className="space-y-5 p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-destructive/25 bg-destructive/10 text-destructive">
              <AlertCircle className="h-6 w-6" strokeWidth={1.9} />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
                Exam not found
              </h2>
              <p className="text-sm text-muted-foreground">
                This examination may have been removed or you may not have access to it.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <Button variant="outline" asChild>
                <Link href="/student/exams">
                  <ArrowLeft className="h-4 w-4" /> Back to Exams
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Server-authoritative RPC starts or resumes attempt and enforces timer, window & max attempts
  const { data: attempt, error: attemptErr } = await supabase.rpc("start_exam_attempt", {
    p_exam_id: params.examId,
  });

  if (attemptErr || !attempt) {
    const rawMessage =
      attemptErr?.message || "You may have reached the maximum attempt limit or are not enrolled.";
    const isAttemptLimit = /attempt/i.test(rawMessage);
    const examMeta = exam as {
      id: string;
      title: string;
      duration_minutes?: number | null;
      total_marks?: number | null;
      max_attempts?: number | null;
    };

    return (
      <div className="flex min-h-[60vh] items-center justify-center px-2 py-8">
        <Card className="w-full max-w-lg overflow-hidden shadow-card">
          <div className="h-1 w-full bg-amber-500/80" />
          <CardContent className="space-y-6 p-6 sm:p-8">
            <div className="flex flex-col items-center space-y-3 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                {isAttemptLimit ? (
                  <Lock className="h-5 w-5" strokeWidth={2} />
                ) : (
                  <AlertCircle className="h-6 w-6" strokeWidth={1.9} />
                )}
              </div>
              <Badge variant="warning" className="font-medium">
                {isAttemptLimit ? "Attempt Limit Reached" : "Access Unavailable"}
              </Badge>
              <div className="space-y-1.5">
                <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Cannot start examination
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">{rawMessage}</p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-elevated/40 p-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-primary">
                  <ClipboardList className="h-4 w-4" strokeWidth={1.9} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-semibold text-foreground">{examMeta.title}</div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {examMeta.duration_minutes != null && (
                      <span>Duration: {examMeta.duration_minutes} min</span>
                    )}
                    {examMeta.total_marks != null && (
                      <span>Total Marks: {examMeta.total_marks}</span>
                    )}
                    {examMeta.max_attempts != null && (
                      <span>Max Attempts: {examMeta.max_attempts}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-center">
              <Button variant="outline" asChild>
                <Link href="/student/exams">
                  <ArrowLeft className="h-4 w-4" /> Back to Exams
                </Link>
              </Button>
              <Button variant="royal" asChild>
                <Link href="/student/results">
                  <Award className="h-4 w-4" /> View My Results
                </Link>
              </Button>
            </div>

            <div className="border-t border-border pt-4 text-center text-xs text-muted-foreground">
              Need assistance or another attempt?{" "}
              <Link
                href="/student/support"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                <HelpCircle className="h-3.5 w-3.5" /> Help &amp; Doubts
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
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
