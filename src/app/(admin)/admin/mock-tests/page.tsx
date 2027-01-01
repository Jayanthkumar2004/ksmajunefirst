import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { AdminMockTestsManager } from "@/components/mock-tests/admin-mock-tests-manager";
import type { MockTest, MockTestCategory } from "@/lib/mock-tests";

export const dynamic = "force-dynamic";

export default async function AdminMockTestsPage() {
  await requireRole(["super_admin", "admin"]);
  const admin = createSupabaseAdminClient();

  const [testsRes, catsRes, linksRes, attRes] = await Promise.all([
    admin
      .from("mock_tests")
      .select(
        "id, title, description, category_id, company_id, company_name, difficulty, duration_minutes, total_marks, passing_percentage, negative_marking_enabled, default_negative_marks, instructions, max_attempts, start_date, end_date, status, is_enabled, password_protected, fullscreen_enabled, fullscreen_mandatory, deleted_at, created_at, updated_at, mock_test_categories(id, name, slug)",
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("mock_test_categories")
      .select("id, name, slug, description, sort_order, is_active")
      .order("sort_order"),
    admin.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
    admin.from("mock_test_attempts").select("mock_test_id"),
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
  const attCounts = new Map<string, number>();
  if (!attRes.error) {
    for (const a of (attRes.data ?? []) as Array<{ mock_test_id: string }>) {
      attCounts.set(a.mock_test_id, (attCounts.get(a.mock_test_id) ?? 0) + 1);
    }
  }

  const initialTests = migrationRequired
    ? []
    : ((testsRes.data ?? []) as unknown as MockTest[]).map((t) => ({
        ...t,
        question_count: qCounts.get(t.id)?.total ?? 0,
        coding_count: qCounts.get(t.id)?.coding ?? 0,
        attempt_count: attCounts.get(t.id) ?? 0,
      }));

  return (
    <AdminMockTestsManager
      initialTests={initialTests}
      initialCategories={migrationRequired ? [] : ((catsRes.data ?? []) as MockTestCategory[])}
      migrationRequired={migrationRequired}
    />
  );
}
