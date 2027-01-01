import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { sectionSchema } from "@/lib/mock-tests";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  let { data, error } = await admin
    .from("mock_test_sections")
    .select("id, mock_test_id, title, instructions, sort_order, duration_minutes")
    .eq("mock_test_id", params.testId)
    .order("sort_order", { ascending: true });

  if (error && isMissingSchemaError(error)) {
    const fb = await admin
      .from("mock_test_sections")
      .select("id, mock_test_id, title, instructions, sort_order")
      .eq("mock_test_id", params.testId)
      .order("sort_order", { ascending: true });
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ sections: data ?? [] });
}

export async function POST(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = sectionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid section" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const baseRow = {
    mock_test_id: params.testId,
    title: parsed.data.title,
    instructions: parsed.data.instructions || null,
    sort_order: parsed.data.sort_order,
  };

  let { data, error } = await admin
    .from("mock_test_sections")
    .insert({ ...baseRow, duration_minutes: parsed.data.duration_minutes ?? null })
    .select("id, mock_test_id, title, instructions, sort_order, duration_minutes")
    .single();

  if (error && isMissingSchemaError(error)) {
    const fb = await admin
      .from("mock_test_sections")
      .insert(baseRow)
      .select("id, mock_test_id, title, instructions, sort_order")
      .single();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ section: data }, { status: 201 });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const admin = createSupabaseAdminClient();

  // Support bulk reorder: { items: [{ id, sort_order }] }
  if (Array.isArray(raw?.items)) {
    for (const item of raw.items as Array<{ id?: string; sort_order?: number }>) {
      if (typeof item.id === "string" && typeof item.sort_order === "number") {
        await admin
          .from("mock_test_sections")
          .update({ sort_order: item.sort_order })
          .eq("id", item.id)
          .eq("mock_test_id", params.testId);
      }
    }
    return NextResponse.json({ ok: true });
  }

  const id = typeof raw?.id === "string" ? raw.id : "";
  if (!id) return NextResponse.json({ error: "Section id required" }, { status: 400 });

  const parsed = sectionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid section" }, { status: 400 });
  }

  const baseUpd = {
    title: parsed.data.title,
    instructions: parsed.data.instructions || null,
    sort_order: parsed.data.sort_order,
  };

  let { data, error } = await admin
    .from("mock_test_sections")
    .update({ ...baseUpd, duration_minutes: parsed.data.duration_minutes ?? null })
    .eq("id", id)
    .eq("mock_test_id", params.testId)
    .select("id, mock_test_id, title, instructions, sort_order, duration_minutes")
    .single();

  if (error && isMissingSchemaError(error)) {
    const fb = await admin
      .from("mock_test_sections")
      .update(baseUpd)
      .eq("id", id)
      .eq("mock_test_id", params.testId)
      .select("id, mock_test_id, title, instructions, sort_order")
      .single();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ section: data });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const sectionId = new URL(request.url).searchParams.get("sectionId");
  if (!sectionId) return NextResponse.json({ error: "sectionId required" }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("mock_test_sections")
    .delete()
    .eq("id", sectionId)
    .eq("mock_test_id", params.testId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
