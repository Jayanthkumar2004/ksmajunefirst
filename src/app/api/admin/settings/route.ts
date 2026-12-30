import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const updateSettingSchema = z.object({
  key: z.string().trim().min(2).max(80),
  value: z.record(z.unknown()),
  description: z.string().trim().max(300).optional(),
});

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = updateSettingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const isLandingKey =
    parsed.data.key === "landing_faqs" || parsed.data.key === "landing_levels";
  if (!isLandingKey && !auth.ctx.roles.includes("super_admin")) {
    return NextResponse.json({ error: "Forbidden: super admin permissions required" }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin.from("platform_settings").select("*").eq("key", parsed.data.key).single();

  const { data: updated, error } = await admin
    .from("platform_settings")
    .upsert({
      key: parsed.data.key,
      value: parsed.data.value,
      description: parsed.data.description ?? prev?.description ?? null,
      updated_by: auth.ctx.userId,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "SETTING_UPDATED",
    entityType: "platform_settings",
    entityId: parsed.data.key,
    previousValues: prev?.value ?? null,
    newValues: parsed.data.value,
  });

  return NextResponse.json(updated);
}
