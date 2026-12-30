import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { checkRateLimit } from "@/lib/services/rate-limit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clickSchema = z.object({
  clickType: z.enum(["apply", "register", "source", "details"]).default("apply"),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "student", "instructor", "mentor"]);
  if ("response" in auth) return auth.response;

  const oppId = params.id;
  if (!/^[0-9a-f-]{36}$/i.test(oppId)) {
    return NextResponse.json({ error: "Invalid opportunity ID" }, { status: 400 });
  }

  let raw: unknown = {};
  try {
    raw = await request.json();
  } catch {
    raw = {};
  }

  const parsed = clickSchema.safeParse(raw);
  const clickType = parsed.success ? parsed.data.clickType : "apply";

  // Light per-user burst guard to prevent accidental double-click inflation (10s window per type)
  const rl = checkRateLimit(`opp-click:${auth.ctx.userId}:${oppId}:${clickType}`, 1, 10_000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: true, deduped: true });
  }

  const admin = createSupabaseAdminClient();
  const { data: opp, error: oppErr } = await admin
    .from("opportunities")
    .select("id, is_published, is_enabled")
    .eq("id", oppId)
    .maybeSingle();

  if (oppErr || !opp || !opp.is_published || !opp.is_enabled) {
    return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
  }

  const { data: rpcData, error: rpcErr } = await admin.rpc("record_opportunity_click", {
    p_opportunity_id: oppId,
    p_user_id: auth.ctx.userId,
    p_click_type: clickType,
  });

  if (rpcErr) {
    if (isMissingSchemaError(rpcErr)) {
      return NextResponse.json({ ok: false, migrationRequired: true }, { status: 202 });
    }
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
  return NextResponse.json({ ok: true, counts: row ?? null });
}
