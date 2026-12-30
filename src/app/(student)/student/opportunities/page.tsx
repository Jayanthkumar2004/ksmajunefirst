import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { OPPORTUNITY_PUBLIC_SELECT, type Opportunity } from "@/lib/opportunities";
import { StudentOpportunitiesClient } from "@/components/opportunities/student-opportunities-client";

export const dynamic = "force-dynamic";

export default async function StudentOpportunitiesPage() {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data, error } = await supabase
    .from("opportunities")
    .select(OPPORTUNITY_PUBLIC_SELECT)
    .eq("is_published", true)
    .eq("is_enabled", true)
    .order("is_featured", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <StudentOpportunitiesClient
      initialItems={(data ?? []) as Opportunity[]}
      migrationRequired={isMissingSchemaError(error)}
    />
  );
}
