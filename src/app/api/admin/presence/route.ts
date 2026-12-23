import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor", "mentor"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("user_presence")
    .select("user_id, is_online, last_seen_at");

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ presence: [], migrationRequired: true });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ presence: data ?? [], serverNow: Date.now() });
}
