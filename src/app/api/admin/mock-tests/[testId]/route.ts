import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { MOCK_TEST_LEGACY_SELECT, MOCK_TEST_SAFE_SELECT, mockTestSchema, toIsoOrNull } from "@/lib/mock-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["publish", "unpublish", "archive", "restore", "enable", "disable", "soft_delete"]),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const [initialTestRes, initialSecRes, linkRes] = await Promise.all([
    admin.from("mock_tests").select(MOCK_TEST_SAFE_SELECT).eq("id", params.testId).maybeSingle(),
    admin.from("mock_test_sections").select("id, mock_test_id, title, instructions, sort_order, duration_minutes").eq("mock_test_id", params.testId).order("sort_order"),
    admin
      .from("mock_test_questions")
      .select(
        "id, mock_test_id, section_id, question_id, coding_problem_id, marks, negative_marks, sort_order, questions(id, prompt, question_type, difficulty, subject, topic, default_marks, default_negative_marks), coding_problems(id, title, difficulty, total_marks, supported_languages)",
      )
      .eq("mock_test_id", params.testId)
      .order("sort_order"),
  ]);

  let testRes = initialTestRes;
  if (testRes.error && isMissingSchemaError(testRes.error)) {
    const fb = await admin.from("mock_tests").select(MOCK_TEST_LEGACY_SELECT).eq("id", params.testId).maybeSingle();
    if (!fb.error) testRes = fb as unknown as typeof initialTestRes;
  }

  let secRes = initialSecRes;
  if (secRes.error && isMissingSchemaError(secRes.error)) {
    const fb = await admin.from("mock_test_sections").select("id, mock_test_id, title, instructions, sort_order").eq("mock_test_id", params.testId).order("sort_order");
    if (!fb.error) secRes = fb as unknown as typeof initialSecRes;
  }

  if (testRes.error || !testRes.data) {
    return NextResponse.json({ error: "Mock test not found" }, { status: 404 });
  }

  return NextResponse.json({
    test: testRes.data,
    sections: secRes.data ?? [],
    questions: linkRes.data ?? [],
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const raw = await request.json().catch(() => null);
  const admin = createSupabaseAdminClient();

  const act = actionSchema.safeParse(raw);
  if (act.success) {
    let updates: Record<string, unknown> = {};
    switch (act.data.action) {
      case "publish":
        updates = { status: "published", deleted_at: null };
        break;
      case "unpublish":
        updates = { status: "draft" };
        break;
      case "archive":
        updates = { status: "archived" };
        break;
      case "restore":
        updates = { status: "draft", deleted_at: null, is_enabled: true };
        break;
      case "enable":
        updates = { is_enabled: true };
        break;
      case "disable":
        updates = { is_enabled: false };
        break;
      case "soft_delete":
        updates = { deleted_at: new Date().toISOString(), status: "archived", is_enabled: false };
        break;
    }

    const { data, error } = await admin
      .from("mock_tests")
      .update(updates)
      .eq("id", params.testId)
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: `mock_test.${act.data.action}`,
      entityType: "mock_test",
      entityId: params.testId,
      newValues: updates,
    });
    return NextResponse.json({ test: data });
  }

  const parsed = mockTestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const securityUpdates: Record<string, unknown> = {
    password_protected: d.password_protected,
    fullscreen_enabled: d.fullscreen_enabled,
    fullscreen_mandatory: d.fullscreen_enabled ? d.fullscreen_mandatory : false,
  };
  if (!d.password_protected) {
    // Disabling password protection clears hash immediately
    securityUpdates.access_password_hash = null;
  } else if (d.access_password && d.access_password.trim().length > 0) {
    if (d.access_password.trim().length < 4) {
      return NextResponse.json({ error: "Password must be at least 4 characters." }, { status: 400 });
    }
    securityUpdates.access_password_hash = hashAssignmentPassword(d.access_password.trim());
  }

  const baseUpdates = {
    title: d.title,
    description: d.description || null,
    category_id: d.category_id || null,
    company_id: d.company_id || null,
    company_name: d.company_name || null,
    difficulty: d.difficulty,
    duration_minutes: d.duration_minutes,
    passing_percentage: d.passing_percentage,
    negative_marking_enabled: d.negative_marking_enabled,
    default_negative_marks: d.default_negative_marks,
    instructions: d.instructions || null,
    max_attempts: d.max_attempts,
    start_date: toIsoOrNull(d.start_date),
    end_date: toIsoOrNull(d.end_date),
    status: d.status,
    is_enabled: d.is_enabled,
    ...securityUpdates,
  };

  let { data, error } = await admin
    .from("mock_tests")
    .update({ ...baseUpdates, test_format: d.test_format })
    .eq("id", params.testId)
    .select(MOCK_TEST_SAFE_SELECT)
    .single();

  if (error && isMissingSchemaError(error)) {
    const fb = await admin
      .from("mock_tests")
      .update(baseUpdates)
      .eq("id", params.testId)
      .select(MOCK_TEST_LEGACY_SELECT)
      .single();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.update",
    entityType: "mock_test",
    entityId: params.testId,
    newValues: { title: d.title, status: d.status },
  });

  return NextResponse.json({ test: data });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  // Soft-delete preserves student attempt history safely.
  const { error } = await admin
    .from("mock_tests")
    .update({ deleted_at: new Date().toISOString(), status: "archived", is_enabled: false })
    .eq("id", params.testId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.soft_delete",
    entityType: "mock_test",
    entityId: params.testId,
  });

  return NextResponse.json({ ok: true });
}
