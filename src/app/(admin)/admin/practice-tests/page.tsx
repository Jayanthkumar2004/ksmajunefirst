import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PracticeTestsManager } from "@/components/forms/practice-tests-manager";

export const dynamic = "force-dynamic";

export default async function AdminPracticeTestsPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase.from("practice_sets").select("*").order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Practice Test Management</h2>
        <p className="text-sm text-muted-foreground">
          Create, publish, archive, and manage daily challenges, aptitude, DSA, SQL, and topic-wise tests.
        </p>
      </div>
      <PracticeTestsManager
        initialTests={
          (data ?? []) as Array<{
            id: string;
            title: string;
            category: string;
            difficulty: string;
            test_type?: string;
            time_limit_minutes: number | null;
            total_marks?: number;
            status?: string;
            is_published: boolean;
          }>
        }
      />
    </div>
  );
}
