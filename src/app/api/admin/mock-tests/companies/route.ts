import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { companySchema, slugify } from "@/lib/mock-tests";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("mock_test_companies")
    .select("id, name, slug, description, logo_url, sort_order, is_active, created_at")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ companies: [], migrationRequired: true });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ companies: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = companySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const slug = slugify(parsed.data.name) || `company-${Date.now()}`;
  const { data, error } = await admin
    .from("mock_test_companies")
    .insert({
      name: parsed.data.name,
      slug,
      description: parsed.data.description || null,
      logo_url: parsed.data.logo_url || null,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .select("id, name, slug, description, logo_url, sort_order, is_active")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test_company.create",
    entityType: "mock_test",
    entityId: (data as { id: string }).id,
    newValues: { name: parsed.data.name },
  });

  return NextResponse.json({ company: data }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof raw?.id === "string" ? raw.id : "";
  if (!id) return NextResponse.json({ error: "Company id is required" }, { status: 400 });

  const parsed = companySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("mock_test_companies")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      logo_url: parsed.data.logo_url || null,
      sort_order: parsed.data.sort_order,
      is_active: parsed.data.is_active,
    })
    .eq("id", id)
    .select("id, name, slug, description, logo_url, sort_order, is_active")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ company: data });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("mock_test_companies").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
