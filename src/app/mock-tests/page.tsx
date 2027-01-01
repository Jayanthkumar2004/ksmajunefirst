import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { StudentMockCatalog } from "@/components/mock-tests/student-mock-catalog";
import type { MockTest, MockTestCategory } from "@/lib/mock-tests";

export const dynamic = "force-dynamic";

export default async function StudentMockTestsPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [testsRes, catsRes, linksRes, attRes] = await Promise.all([
    supabase
      .from("mock_tests")
      .select(
        "id, title, description, category_id, company_name, difficulty, duration_minutes, total_marks, passing_percentage, negative_marking_enabled, default_negative_marks, max_attempts, start_date, end_date, status, is_enabled, password_protected, fullscreen_enabled, fullscreen_mandatory, created_at, mock_test_categories(id, name, slug)",
      )
      .eq("status", "published")
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("mock_test_categories")
      .select("id, name, slug, description, sort_order, is_active")
      .eq("is_active", true)
      .order("sort_order"),
    supabase.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
    supabase
      .from("mock_test_attempts")
      .select("id, mock_test_id, status, percentage, marks_obtained, total_marks, passed, started_at, mock_tests(title)")
      .eq("student_id", session.userId)
      .order("started_at", { ascending: false })
      .limit(10),
  ]);

  const migrationRequired = isMissingSchemaError(testsRes.error);
  const qCounts = new Map<string, { total: number; coding: number }>();
  if (!linksRes.error) {
    for (const r of (linksRes.data ?? []) as Array<{ mock_test_id: string; coding_problem_id: string | null }>) {
      const cur = qCounts.get(r.mock_test_id) ?? { total: 0, coding: 0 };
      cur.total += 1;
      if (r.coding_problem_id) cur.coding += 1;
      qCounts.set(r.mock_test_id, cur);
    }
  }

  const tests = migrationRequired
    ? []
    : ((testsRes.data ?? []) as unknown as MockTest[]).map((t) => ({
        ...t,
        question_count: qCounts.get(t.id)?.total ?? 0,
        coding_count: qCounts.get(t.id)?.coding ?? 0,
      }));

  const recentAttempts = migrationRequired
    ? []
    : ((attRes.data ?? []) as unknown as Array<{
        id: string;
        mock_test_id: string;
        status: string;
        percentage: number;
        marks_obtained: number;
        total_marks: number;
        passed: boolean;
        started_at: string;
        mock_tests?: { title?: string } | null;
      }>);

  const completed = recentAttempts.filter((a) => a.status !== "in_progress");
  const avgScore =
    completed.length > 0
      ? completed.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / completed.length
      : 0;

  return (
    <StudentMockCatalog
      tests={tests}
      categories={migrationRequired ? [] : ((catsRes.data ?? []) as MockTestCategory[])}
      recentAttempts={recentAttempts}
      avgScore={avgScore}
      completedCount={completed.length}
      migrationRequired={migrationRequired}
    />
  );
}
