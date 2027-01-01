import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { AdminMockTestsManager } from "@/components/mock-tests/admin-mock-tests-manager";
import {
  MOCK_TEST_LEGACY_SELECT,
  MOCK_TEST_SAFE_SELECT,
  inferTestFormat,
  type MockTest,
  type MockTestCategory,
  type MockTestCompany,
} from "@/lib/mock-tests";

export const dynamic = "force-dynamic";

export default async function AdminMockTestsPage() {
  await requireRole(["super_admin", "admin"]);
  const admin = createSupabaseAdminClient();

  const [initialTestsRes, catsRes, linksRes, attRes, companiesRes] = await Promise.all([
    admin
      .from("mock_tests")
      .select(MOCK_TEST_SAFE_SELECT)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("mock_test_categories")
      .select("id, name, slug, description, sort_order, is_active")
      .order("sort_order"),
    admin.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
    admin.from("mock_test_attempts").select("mock_test_id"),
    admin
      .from("mock_test_companies")
      .select("id, name, slug, description, logo_url, sort_order, is_active")
      .order("sort_order"),
  ]);

  let testsRes = initialTestsRes;
  if (testsRes.error && isMissingSchemaError(testsRes.error)) {
    const fb = await admin
      .from("mock_tests")
      .select(MOCK_TEST_LEGACY_SELECT)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (!fb.error) testsRes = fb as unknown as typeof initialTestsRes;
  }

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
    : ((testsRes.data ?? []) as unknown as MockTest[]).map((t) => {
        const c = qCounts.get(t.id) ?? { total: 0, coding: 0 };
        return {
          ...t,
          test_format: inferTestFormat(t.test_format, c.total, c.coding),
          question_count: c.total,
          coding_count: c.coding,
          attempt_count: attCounts.get(t.id) ?? 0,
        };
      });

  return (
    <AdminMockTestsManager
      initialTests={initialTests}
      initialCategories={migrationRequired ? [] : ((catsRes.data ?? []) as MockTestCategory[])}
      initialCompanies={companiesRes.error ? [] : ((companiesRes.data ?? []) as MockTestCompany[])}
      migrationRequired={migrationRequired}
    />
  );
}
