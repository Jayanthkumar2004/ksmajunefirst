import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  OPPORTUNITY_ADMIN_SELECT,
  OPPORTUNITY_PUBLIC_SELECT,
  type Opportunity,
} from "@/lib/opportunities";
import { AdminOpportunitiesManager } from "@/components/opportunities/admin-opportunities-manager";

export const dynamic = "force-dynamic";

export default async function AdminOpportunitiesPage() {
  await requireRole(["super_admin", "admin"]);
  const admin = createSupabaseAdminClient();

  let res = await admin
    .from("opportunities")
    .select(OPPORTUNITY_ADMIN_SELECT, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(0, 14);

  let clicksMigrationRequired = false;
  if (
    isMissingSchemaError(res.error) &&
    /(clicks_count|unique_clicks_count)/i.test(res.error?.message ?? "")
  ) {
    clicksMigrationRequired = true;
    res = (await admin
      .from("opportunities")
      .select(OPPORTUNITY_PUBLIC_SELECT, { count: "exact" })
      .order("created_at", { ascending: false })
      .range(0, 14)) as unknown as typeof res;
  }

  return (
    <AdminOpportunitiesManager
      initialItems={(res.data ?? []) as unknown as Opportunity[]}
      initialTotal={res.count ?? 0}
      migrationRequired={isMissingSchemaError(res.error)}
      clicksMigrationRequired={clicksMigrationRequired}
    />
  );
}
