import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { OPPORTUNITY_PUBLIC_SELECT, type Opportunity } from "@/lib/opportunities";
import { AdminOpportunitiesManager } from "@/components/opportunities/admin-opportunities-manager";

export const dynamic = "force-dynamic";

export default async function AdminOpportunitiesPage() {
  await requireRole(["super_admin", "admin"]);
  const admin = createSupabaseAdminClient();

  const { data, count, error } = await admin
    .from("opportunities")
    .select(OPPORTUNITY_PUBLIC_SELECT, { count: "exact" })
    .order("created_at", { ascending: false })
    .range(0, 14);

  return (
    <AdminOpportunitiesManager
      initialItems={(data ?? []) as Opportunity[]}
      initialTotal={count ?? 0}
      migrationRequired={isMissingSchemaError(error)}
    />
  );
}
