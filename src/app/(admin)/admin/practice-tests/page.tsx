import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  PracticeTestsManager,
  type PracticeQuestionOption,
  type PracticeRow,
} from "@/components/forms/practice-tests-manager";

export const dynamic = "force-dynamic";

export default async function AdminPracticeTestsPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [setsRes, qRes] = await Promise.all([
    supabase
      .from("practice_sets")
      .select("id, title, category, description, difficulty, test_type, time_limit_minutes, total_marks, status, is_published, question_ids")
      .order("created_at", { ascending: false }),
    supabase
      .from("questions")
      .select("id, prompt, question_type, difficulty, topic")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Practice Test Management</h2>
        <p className="text-sm text-muted-foreground">
          Create, edit, link Question Bank items, publish/unpublish, archive, restore, and delete practice tests.
        </p>
      </div>
      <PracticeTestsManager
        initialTests={(setsRes.data ?? []) as PracticeRow[]}
        questions={(qRes.data ?? []) as PracticeQuestionOption[]}
      />
    </div>
  );
}
