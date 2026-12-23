import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { safeSlug } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const testCaseSchema = z.object({
  id: z.string().uuid().optional(),
  input_data: z.string().default(""),
  expected_output: z.string().min(1, "Expected output is required"),
  is_hidden: z.boolean().default(false),
  weight: z.number().min(0.5).max(100).default(1),
  sort_order: z.number().int().min(0).optional(),
});

const createProblemSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().min(5),
  input_format: z.string().trim().nullable().optional(),
  output_format: z.string().trim().nullable().optional(),
  constraints: z.string().trim().nullable().optional(),
  sample_input: z.string().nullable().optional(),
  sample_output: z.string().nullable().optional(),
  explanation: z.string().trim().nullable().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("easy"),
  total_marks: z.number().min(1).max(1000).default(25),
  time_limit_seconds: z.number().min(0.5).max(10).default(2),
  memory_limit_kb: z.number().int().min(16384).max(524288).default(131072),
  supported_languages: z.array(z.enum(["python", "java", "c", "cpp", "javascript"])).min(1),
  starter_code: z.record(z.string()).default({}),
  tags: z.array(z.string()).default([]),
  is_published: z.boolean().default(false),
  is_enabled: z.boolean().default(true),
  phase_id: z.string().uuid().nullable().optional(),
  sort_order: z.number().int().min(0).max(10000).optional(),
  test_cases: z.array(testCaseSchema).min(1, "Add at least one test case"),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createProblemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const d = parsed.data;
  const slug = `${safeSlug(d.title)}-${Date.now().toString(36).slice(-4)}`;

  const corePayload: Record<string, unknown> = {
    title: d.title,
    slug,
    description: d.description,
    input_format: d.input_format || null,
    output_format: d.output_format || null,
    constraints: d.constraints || null,
    sample_input: d.sample_input || null,
    sample_output: d.sample_output || null,
    explanation: d.explanation || null,
    difficulty: d.difficulty,
    total_marks: d.total_marks,
    time_limit_seconds: d.time_limit_seconds,
    memory_limit_kb: d.memory_limit_kb,
    supported_languages: d.supported_languages,
    starter_code: d.starter_code,
    tags: d.tags,
    is_published: d.is_published,
    created_by: auth.ctx.userId,
  };

  // Try inserting with migration 0011 columns first; fall back cleanly if not yet migrated.
  let insertResult = await admin
    .from("coding_problems")
    .insert({
      ...corePayload,
      phase_id: d.phase_id ?? null,
      sort_order: d.sort_order ?? 0,
      is_enabled: d.is_enabled,
    })
    .select("*")
    .single();

  if (isMissingSchemaError(insertResult.error)) {
    insertResult = await admin.from("coding_problems").insert(corePayload).select("*").single();
  }

  if (insertResult.error || !insertResult.data) {
    return NextResponse.json(
      { error: insertResult.error?.message || "Failed to create coding question" },
      { status: 400 },
    );
  }

  const created = insertResult.data;
  const tcRows = d.test_cases.map((tc, i) => ({
    problem_id: created.id,
    input_data: tc.input_data,
    expected_output: tc.expected_output,
    is_hidden: tc.is_hidden,
    weight: tc.weight,
    sort_order: tc.sort_order ?? i + 1,
  }));

  const { data: insertedCases, error: tcErr } = await admin
    .from("coding_test_cases")
    .insert(tcRows)
    .select("id, input_data, expected_output, is_hidden, weight, sort_order");

  if (tcErr) {
    return NextResponse.json(
      { error: `Challenge created, but test cases failed: ${tcErr.message}` },
      { status: 400 },
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "CODING_PROBLEM_CREATED",
    entityType: "coding_problems",
    entityId: created.id,
    newValues: {
      title: created.title,
      difficulty: created.difficulty,
      total_marks: created.total_marks,
      phase_id: d.phase_id ?? null,
      is_published: created.is_published,
      is_enabled: d.is_enabled,
      test_case_count: tcRows.length,
    },
  });

  return NextResponse.json(
    { problem: { ...created, coding_test_cases: insertedCases ?? [] } },
    { status: 201 },
  );
}
