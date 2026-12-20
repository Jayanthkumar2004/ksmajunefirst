import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SqlChallengesManager } from "@/components/forms/sql-challenges-manager";

export const dynamic = "force-dynamic";

export default async function AdminSqlPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase
    .from("sql_challenges")
    .select("id, title, difficulty, total_marks, is_published, schema_sql")
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">SQL Test Management</h2>
        <p className="text-sm text-muted-foreground">
          Create, publish, and archive isolated SQL challenges with protected hidden test cases.
        </p>
      </div>
      <SqlChallengesManager
        initialChallenges={
          (data ?? []) as Array<{
            id: string;
            title: string;
            difficulty: string;
            total_marks: number;
            is_published: boolean;
            schema_sql: string;
          }>
        }
      />
    </div>
  );
}
