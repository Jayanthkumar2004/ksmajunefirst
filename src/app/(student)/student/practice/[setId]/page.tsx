import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  PracticeRunnerClient,
  type SafePracticeQuestion,
} from "@/components/exams/practice-runner-client";
import { EmptyState } from "@/components/dashboard/empty-state";
import type { DifficultyLevel, QuestionType } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function StudentPracticeSetPage({
  params,
}: {
  params: { setId: string };
}) {
  await requireRole(["super_admin", "admin", "student"]);
  const admin = createSupabaseAdminClient();

  const { data: setRow } = await admin
    .from("practice_sets")
    .select("id, title, description, category, difficulty, question_ids, is_published")
    .eq("id", params.setId)
    .eq("is_published", true)
    .single();

  if (!setRow) notFound();

  const questionIds = (setRow.question_ids ?? []) as string[];
  let safeQuestions: SafePracticeQuestion[] = [];

  if (questionIds.length > 0) {
    // Server-side projection NEVER selects is_correct or correct_answer_*!
    const [qRes, optRes] = await Promise.all([
      admin
        .from("questions")
        .select("id, question_type, prompt, code_snippet, difficulty, default_marks, subject, topic")
        .in("id", questionIds)
        .eq("is_active", true),
      admin
        .from("question_options")
        .select("id, question_id, option_text, sort_order")
        .in("question_id", questionIds)
        .order("sort_order"),
    ]);

    const optMap = new Map<string, SafePracticeQuestion["options"]>();
    for (const o of (optRes.data ?? []) as Array<{
      id: string;
      question_id: string;
      option_text: string;
      sort_order: number;
    }>) {
      const list = optMap.get(o.question_id) ?? [];
      list.push({ id: o.id, option_text: o.option_text, sort_order: o.sort_order });
      optMap.set(o.question_id, list);
    }

    const qById = new Map(
      ((qRes.data ?? []) as Array<{
        id: string;
        question_type: QuestionType;
        prompt: string;
        code_snippet: string | null;
        difficulty: DifficultyLevel;
        default_marks: number;
        subject: string | null;
        topic: string | null;
      }>).map((q) => [q.id, q]),
    );

    safeQuestions = questionIds
      .map((qid) => qById.get(qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => ({
        ...q,
        options: optMap.get(q.id) ?? [],
      }));
  }

  return (
    <div className="space-y-6">
      <Link
        href="/student/practice"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Practice Center
      </Link>
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">{setRow.title}</h2>
        {setRow.description && (
          <p className="text-sm text-muted-foreground">{setRow.description}</p>
        )}
      </div>

      {safeQuestions.length === 0 ? (
        <EmptyState
          title="No questions linked yet"
          description="Ask an instructor or admin to link Question Bank items to this practice test."
        />
      ) : (
        <PracticeRunnerClient
          practiceSetId={setRow.id}
          title={setRow.title}
          questions={safeQuestions}
        />
      )}
    </div>
  );
}
