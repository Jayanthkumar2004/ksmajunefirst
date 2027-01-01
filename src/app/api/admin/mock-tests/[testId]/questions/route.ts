import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addSchema = z.object({
  questionIds: z.array(z.string().uuid()).default([]),
  codingProblemIds: z.array(z.string().uuid()).default([]),
  sectionId: z.string().uuid().optional().nullable(),
  marks: z.coerce.number().positive().max(100).optional(),
  negativeMarks: z.coerce.number().min(0).max(50).optional(),
});

const reorderOrUpdateSchema = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      marks: z.coerce.number().positive().max(100).optional(),
      negative_marks: z.coerce.number().min(0).max(50).optional(),
      sort_order: z.coerce.number().int().min(0).optional(),
      section_id: z.string().uuid().nullable().optional(),
    }),
  ),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = addSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const [testFmtRes, existingLinksRes] = await Promise.all([
    admin.from("mock_tests").select("id, test_format").eq("id", params.testId).maybeSingle(),
    admin
      .from("mock_test_questions")
      .select("sort_order, question_id, coding_problem_id")
      .eq("mock_test_id", params.testId)
      .order("sort_order", { ascending: false }),
  ]);

  const testFormat = !testFmtRes.error
    ? ((testFmtRes.data as { test_format?: string } | null)?.test_format ?? "mixed")
    : "mixed";

  if (testFormat === "mcq_only" && parsed.data.codingProblemIds.length > 0) {
    return NextResponse.json(
      { error: "This test is MCQ Only. Switch its Test Format to MCQ + Coding to assign coding problems." },
      { status: 400 },
    );
  }
  if (testFormat === "coding_only" && parsed.data.questionIds.length > 0) {
    return NextResponse.json(
      { error: "This test is Coding Only. Switch its Test Format to MCQ + Coding to assign MCQ questions." },
      { status: 400 },
    );
  }

  const existingLinks = existingLinksRes.data;

  let nextOrder =
    ((existingLinks ?? [])[0] as { sort_order?: number } | undefined)?.sort_order !== undefined
      ? Number(((existingLinks ?? [])[0] as { sort_order: number }).sort_order) + 1
      : 0;

  const existingQ = new Set(
    (existingLinks ?? []).map((r: { question_id: string | null }) => r.question_id).filter(Boolean),
  );
  const existingC = new Set(
    (existingLinks ?? []).map((r: { coding_problem_id: string | null }) => r.coding_problem_id).filter(Boolean),
  );

  const inserts: Array<Record<string, unknown>> = [];

  if (parsed.data.questionIds.length > 0) {
    const newQIds = parsed.data.questionIds.filter((id) => !existingQ.has(id));
    if (newQIds.length > 0) {
      const { data: qRows } = await admin
        .from("questions")
        .select("id, default_marks, default_negative_marks")
        .in("id", newQIds);
      for (const q of (qRows ?? []) as Array<{ id: string; default_marks: number; default_negative_marks: number }>) {
        inserts.push({
          mock_test_id: params.testId,
          section_id: parsed.data.sectionId || null,
          question_id: q.id,
          coding_problem_id: null,
          marks: parsed.data.marks ?? Number(q.default_marks || 1),
          negative_marks: parsed.data.negativeMarks ?? Number(q.default_negative_marks || 0),
          sort_order: nextOrder++,
        });
      }
    }
  }

  if (parsed.data.codingProblemIds.length > 0) {
    const newCIds = parsed.data.codingProblemIds.filter((id) => !existingC.has(id));
    if (newCIds.length > 0) {
      const { data: cRows } = await admin
        .from("coding_problems")
        .select("id, total_marks")
        .in("id", newCIds);
      for (const c of (cRows ?? []) as Array<{ id: string; total_marks: number }>) {
        inserts.push({
          mock_test_id: params.testId,
          section_id: parsed.data.sectionId || null,
          question_id: null,
          coding_problem_id: c.id,
          marks: parsed.data.marks ?? Number(c.total_marks || 25),
          negative_marks: parsed.data.negativeMarks ?? 0,
          sort_order: nextOrder++,
        });
      }
    }
  }

  if (inserts.length > 0) {
    const { error } = await admin.from("mock_test_questions").insert(inserts);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Trigger recalculates total_marks automatically; fetch updated total
  const { data: testRow } = await admin
    .from("mock_tests")
    .select("total_marks")
    .eq("id", params.testId)
    .single();

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.assign_questions",
    entityType: "mock_test",
    entityId: params.testId,
    metadata: { addedCount: inserts.length },
  });

  return NextResponse.json({ added: inserts.length, total_marks: testRow?.total_marks ?? 0 });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = reorderOrUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  for (const item of parsed.data.items) {
    const updates: Record<string, unknown> = {};
    if (item.marks !== undefined) updates.marks = item.marks;
    if (item.negative_marks !== undefined) updates.negative_marks = item.negative_marks;
    if (item.sort_order !== undefined) updates.sort_order = item.sort_order;
    if (item.section_id !== undefined) updates.section_id = item.section_id;
    if (Object.keys(updates).length > 0) {
      await admin
        .from("mock_test_questions")
        .update(updates)
        .eq("id", item.id)
        .eq("mock_test_id", params.testId);
    }
  }

  const { data: testRow } = await admin
    .from("mock_tests")
    .select("total_marks")
    .eq("id", params.testId)
    .single();

  return NextResponse.json({ ok: true, total_marks: testRow?.total_marks ?? 0 });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const linkId = searchParams.get("linkId");
  if (!linkId) {
    return NextResponse.json({ error: "linkId query param is required" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("mock_test_questions")
    .delete()
    .eq("id", linkId)
    .eq("mock_test_id", params.testId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { data: testRow } = await admin
    .from("mock_tests")
    .select("total_marks")
    .eq("id", params.testId)
    .single();

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.remove_question",
    entityType: "mock_test",
    entityId: params.testId,
    metadata: { linkId },
  });

  return NextResponse.json({ ok: true, total_marks: testRow?.total_marks ?? 0 });
}
