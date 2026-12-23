import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { safeSlug } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createPhaseSchema = z.object({
  name: z.string().trim().min(2, "Phase name is required").max(120),
  description: z.string().trim().max(1000).nullable().optional().or(z.literal("")),
  difficulty: z.enum(["easy", "medium", "hard"]).default("easy"),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isEnabled: z.boolean().default(true),
  isPublished: z.boolean().default(false),
});

export async function GET() {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("coding_phases")
    .select("*")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    if (error.code === "PGRST205" || error.message.includes("coding_phases")) {
      return NextResponse.json(
        { error: "MIGRATION_REQUIRED", phases: [], message: "Run migration 0011_coding_phases_and_assignment_security.sql in Supabase SQL Editor." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ phases: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createPhaseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  let sortOrder = parsed.data.sortOrder;
  if (sortOrder === undefined) {
    const { data: maxRow } = await admin
      .from("coding_phases")
      .select("sort_order")
      .is("deleted_at", null)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    sortOrder = ((maxRow as { sort_order?: number } | null)?.sort_order ?? 0) + 1;
  }

  const slug = `${safeSlug(parsed.data.name)}-${Date.now().toString(36).slice(-4)}`;
  const { data: created, error } = await admin
    .from("coding_phases")
    .insert({
      name: parsed.data.name,
      slug,
      description: parsed.data.description || null,
      difficulty: parsed.data.difficulty,
      sort_order: sortOrder,
      is_enabled: parsed.data.isEnabled,
      is_published: parsed.data.isPublished,
      created_by: auth.ctx.userId,
    })
    .select("*")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: error?.message || "Failed to create coding phase" }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "CODING_PHASE_CREATED",
    entityType: "coding_phases",
    entityId: created.id,
    newValues: {
      name: created.name,
      difficulty: created.difficulty,
      sort_order: created.sort_order,
      is_enabled: created.is_enabled,
      is_published: created.is_published,
    },
  });

  return NextResponse.json({ phase: created }, { status: 201 });
}
