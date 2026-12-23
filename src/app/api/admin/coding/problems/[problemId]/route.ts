import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const testCaseSchema = z.object({
  id: z.string().uuid().optional(),
  input_data: z.string().default(""),
  expected_output: z.string().min(1),
  is_hidden: z.boolean().default(false),
  weight: z.number().min(0.5).max(100).default(1),
  sort_order: z.number().int().min(0).optional(),
});

const patchProblemSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  description: z.string().trim().min(5).optional(),
  input_format: z.string().trim().nullable().optional(),
  output_format: z.string().trim().nullable().optional(),
  constraints: z.string().trim().nullable().optional(),
  sample_input: z.string().nullable().optional(),
  sample_output: z.string().nullable().optional(),
  explanation: z.string().trim().nullable().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  total_marks: z.number().min(1).max(1000).optional(),
  time_limit_seconds: z.number().min(0.5).max(10).optional(),
  memory_limit_kb: z.number().int().min(16384).max(524288).optional(),
  supported_languages: z.array(z.enum(["python", "java", "c", "cpp", "javascript"])).min(1).optional(),
  starter_code: z.record(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  is_published: z.boolean().optional(),
  is_enabled: z.boolean().optional(),
  phase_id: z.string().uuid().nullable().optional(),
  sort_order: z.number().int().min(0).max(10000).optional(),
  test_cases: z.array(testCaseSchema).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { problemId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchProblemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin
    .from("coding_problems")
    .select("*")
    .eq("id", params.problemId)
    .maybeSingle();

  if (!prev) {
    return NextResponse.json({ error: "Coding question not found" }, { status: 404 });
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.title !== undefined) updates.title = d.title;
  if (d.description !== undefined) updates.description = d.description;
  if (d.input_format !== undefined) updates.input_format = d.input_format || null;
  if (d.output_format !== undefined) updates.output_format = d.output_format || null;
  if (d.constraints !== undefined) updates.constraints = d.constraints || null;
  if (d.sample_input !== undefined) updates.sample_input = d.sample_input || null;
  if (d.sample_output !== undefined) updates.sample_output = d.sample_output || null;
  if (d.explanation !== undefined) updates.explanation = d.explanation || null;
  if (d.difficulty !== undefined) updates.difficulty = d.difficulty;
  if (d.total_marks !== undefined) updates.total_marks = d.total_marks;
  if (d.time_limit_seconds !== undefined) updates.time_limit_seconds = d.time_limit_seconds;
  if (d.memory_limit_kb !== undefined) updates.memory_limit_kb = d.memory_limit_kb;
  if (d.supported_languages !== undefined) updates.supported_languages = d.supported_languages;
  if (d.starter_code !== undefined) updates.starter_code = d.starter_code;
  if (d.tags !== undefined) updates.tags = d.tags;
  if (d.is_published !== undefined) updates.is_published = d.is_published;
  if (d.is_enabled !== undefined) updates.is_enabled = d.is_enabled;
  if (d.phase_id !== undefined) updates.phase_id = d.phase_id;
  if (d.sort_order !== undefined) updates.sort_order = d.sort_order;

  let updated = prev;
  if (Object.keys(updates).length > 0) {
    let updRes = await admin
      .from("coding_problems")
      .update(updates)
      .eq("id", params.problemId)
      .select("*")
      .single();

    if (updRes.error && /column .* (phase_id|sort_order|is_enabled)/i.test(updRes.error.message)) {
      const stripped = { ...updates };
      delete stripped.phase_id;
      delete stripped.sort_order;
      delete stripped.is_enabled;
      if (Object.keys(stripped).length > 0) {
        updRes = await admin
          .from("coding_problems")
          .update(stripped)
          .eq("id", params.problemId)
          .select("*")
          .single();
      } else {
        return NextResponse.json(
          { error: "Please run migration 0011_coding_phases_and_assignment_security.sql to enable phases, ordering, and enable/disable toggles." },
          { status: 503 },
        );
      }
    }

    if (updRes.error || !updRes.data) {
      return NextResponse.json(
        { error: updRes.error?.message || "Failed to update coding question" },
        { status: 400 },
      );
    }
    updated = updRes.data;
  }

  // Safely reconcile test cases if provided
  if (d.test_cases) {
    const { data: existingCases } = await admin
      .from("coding_test_cases")
      .select("id")
      .eq("problem_id", params.problemId);
    const keptIds = new Set(d.test_cases.map((tc) => tc.id).filter(Boolean));
    const removedIds = ((existingCases ?? []) as Array<{ id: string }>)
      .map((c) => c.id)
      .filter((id) => !keptIds.has(id));

    if (removedIds.length > 0) {
      await admin.from("coding_test_cases").delete().in("id", removedIds);
    }

    for (let i = 0; i < d.test_cases.length; i++) {
      const tc = d.test_cases[i]!;
      const row = {
        problem_id: params.problemId,
        input_data: tc.input_data,
        expected_output: tc.expected_output,
        is_hidden: tc.is_hidden,
        weight: tc.weight,
        sort_order: tc.sort_order ?? i + 1,
      };
      if (tc.id) {
        await admin.from("coding_test_cases").update(row).eq("id", tc.id);
      } else {
        await admin.from("coding_test_cases").insert(row);
      }
    }
  }

  const { data: refreshedCases } = await admin
    .from("coding_test_cases")
    .select("id, input_data, expected_output, is_hidden, weight, sort_order")
    .eq("problem_id", params.problemId)
    .order("sort_order");

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "CODING_PROBLEM_UPDATED",
    entityType: "coding_problems",
    entityId: params.problemId,
    previousValues: {
      title: prev.title,
      difficulty: prev.difficulty,
      is_published: prev.is_published,
      is_enabled: prev.is_enabled,
      phase_id: prev.phase_id,
      sort_order: prev.sort_order,
    },
    newValues: updates,
  });

  return NextResponse.json({
    problem: { ...updated, coding_test_cases: refreshedCases ?? [] },
  });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { problemId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const admin = createSupabaseAdminClient();

  const { data: prev } = await admin
    .from("coding_problems")
    .select("id, title, difficulty")
    .eq("id", params.problemId)
    .maybeSingle();

  if (!prev) {
    return NextResponse.json({ error: "Coding question not found" }, { status: 404 });
  }

  if (permanent) {
    if (!auth.ctx.roles.includes("super_admin") && !auth.ctx.roles.includes("admin")) {
      return NextResponse.json(
        { error: "Only Admins can permanently delete coding questions." },
        { status: 403 },
      );
    }
    const { error } = await admin.from("coding_problems").delete().eq("id", params.problemId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "CODING_PROBLEM_PERMANENTLY_DELETED",
      entityType: "coding_problems",
      entityId: params.problemId,
      previousValues: prev,
    });
    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  // Soft delete preserves student submission history!
  const softRes = await admin
    .from("coding_problems")
    .update({
      deleted_at: new Date().toISOString(),
      is_published: false,
      is_enabled: false,
    })
    .eq("id", params.problemId);

  if (softRes.error && /column .* (deleted_at|is_enabled)/i.test(softRes.error.message)) {
    // Fallback if migration 0011 hasn't been applied: unpublish instead of destroying submissions.
    const { count } = await admin
      .from("coding_submissions")
      .select("id", { count: "exact", head: true })
      .eq("problem_id", params.problemId);
    if ((count ?? 0) > 0) {
      await admin.from("coding_problems").update({ is_published: false }).eq("id", params.problemId);
      await writeAuditLog({
        actorId: auth.ctx.userId,
        action: "CODING_PROBLEM_ARCHIVED",
        entityType: "coding_problems",
        entityId: params.problemId,
        previousValues: prev,
        metadata: { preserved_submissions: count },
      });
      return NextResponse.json({ ok: true, mode: "unpublished_preserved" });
    }
    const { error: delErr } = await admin.from("coding_problems").delete().eq("id", params.problemId);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  if (softRes.error) {
    return NextResponse.json({ error: softRes.error.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "CODING_PROBLEM_SOFT_DELETED",
    entityType: "coding_problems",
    entityId: params.problemId,
    previousValues: prev,
  });

  return NextResponse.json({ ok: true, mode: "soft" });
}
