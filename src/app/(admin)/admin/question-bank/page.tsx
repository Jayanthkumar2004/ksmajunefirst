import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  QuestionBankManager,
  type LinkTargetOption,
  type QuestionRow,
} from "@/components/forms/question-bank-manager";

export const dynamic = "force-dynamic";

export default async function AdminQuestionBankPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [qRes, psRes, exRes] = await Promise.all([
    supabase
      .from("questions")
      .select(
        "id, question_type, prompt, code_snippet, difficulty, subject, topic, default_marks, default_negative_marks, correct_answer_text, explanation, question_options(id, option_text, is_correct, sort_order)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("practice_sets").select("id, title").order("created_at", { ascending: false }),
    supabase.from("exams").select("id, title").order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Centralized Question Bank</h2>
        <p className="text-sm text-muted-foreground">
          Create, edit, delete, and connect reusable questions to Practice Tests or Exams. Answer keys remain hidden from students via RLS.
        </p>
      </div>
      <QuestionBankManager
        initialQuestions={(qRes.data ?? []) as unknown as QuestionRow[]}
        practiceSets={(psRes.data ?? []) as LinkTargetOption[]}
        exams={(exRes.data ?? []) as LinkTargetOption[]}
      />
    </div>
  );
}
