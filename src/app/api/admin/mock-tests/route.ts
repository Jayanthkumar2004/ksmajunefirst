import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  MOCK_TEST_LEGACY_SELECT,
  MOCK_TEST_SAFE_SELECT,
  inferTestFormat,
  mockTestSchema,
  toIsoOrNull,
} from "@/lib/mock-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || "all";
  const categoryId = searchParams.get("categoryId") || "all";
  const testFormat = searchParams.get("testFormat") || "all";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const includeDeleted = searchParams.get("includeDeleted") === "1";

  const admin = createSupabaseAdminClient();
  const buildQuery = (selectCols: string) => {
    let query = admin
      .from("mock_tests")
      .select(selectCols)
      .order("created_at", { ascending: false });
    if (!includeDeleted) query = query.is("deleted_at", null);
    if (status !== "all") query = query.eq("status", status);
    if (categoryId !== "all") query = query.eq("category_id", categoryId);
    return query.limit(200);
  };

  const [initialTestsRes, catsRes, linksRes, attemptsRes, companiesRes] = await Promise.all([
    buildQuery(MOCK_TEST_SAFE_SELECT),
    admin.from("mock_test_categories").select("id, name, slug, description, sort_order, is_active").order("sort_order"),
    admin.from("mock_test_questions").select("mock_test_id, coding_problem_id"),
    admin.from("mock_test_attempts").select("mock_test_id, status, percentage, passed"),
    admin.from("mock_test_companies").select("id, name, slug, description, logo_url, sort_order, is_active").order("sort_order"),
  ]);

  let testsRes = initialTestsRes;
  if (testsRes.error && isMissingSchemaError(testsRes.error)) {
    const fallback = await buildQuery(MOCK_TEST_LEGACY_SELECT);
    if (!fallback.error) testsRes = fallback as unknown as typeof initialTestsRes;
  }

  if (testsRes.error) {
    if (isMissingSchemaError(testsRes.error)) {
      return NextResponse.json(
        { error: "Run supabase/migrations/0018_mock_test_center.sql in Supabase SQL Editor.", migrationRequired: true, tests: [], categories: [] },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: testsRes.error.message }, { status: 400 });
  }

  const qCounts = new Map<string, { total: number; coding: number }>();
  for (const row of (linksRes.data ?? []) as Array<{ mock_test_id: string; coding_problem_id: string | null }>) {
    const cur = qCounts.get(row.mock_test_id) ?? { total: 0, coding: 0 };
    cur.total += 1;
    if (row.coding_problem_id) cur.coding += 1;
    qCounts.set(row.mock_test_id, cur);
  }

  const attCounts = new Map<string, number>();
  for (const a of (attemptsRes.data ?? []) as Array<{ mock_test_id: string }>) {
    attCounts.set(a.mock_test_id, (attCounts.get(a.mock_test_id) ?? 0) + 1);
  }

  let tests: Array<Record<string, unknown>> = (
    (testsRes.data ?? []) as unknown as Array<Record<string, unknown>>
  ).map((t) => {
    const id = String(t.id);
    const c = qCounts.get(id) ?? { total: 0, coding: 0 };
    return {
      ...t,
      test_format: inferTestFormat(t.test_format as string | undefined, c.total, c.coding),
      question_count: c.total,
      coding_count: c.coding,
      attempt_count: attCounts.get(id) ?? 0,
    };
  });

  if (testFormat !== "all") {
    tests = tests.filter((t) => String(t.test_format) === testFormat);
  }

  if (q) {
    tests = tests.filter((t) => {
      const hay = `${String(t.title ?? "")} ${String(t.company_name ?? "")}`.toLowerCase();
      return hay.includes(q);
    });
  }

  return NextResponse.json({
    tests,
    categories: catsRes.data ?? [],
    companies: companiesRes.error ? [] : (companiesRes.data ?? []),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const raw = await request.json().catch(() => null);
  const parsed = mockTestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const d = parsed.data;
  if (d.password_protected && (!d.access_password || d.access_password.trim().length < 4)) {
    return NextResponse.json(
      { error: "Password must be at least 4 characters when password protection is enabled." },
      { status: 400 },
    );
  }
  const passwordHash = d.password_protected && d.access_password?.trim()
    ? hashAssignmentPassword(d.access_password.trim())
    : null;

  const admin = createSupabaseAdminClient();
  const basePayload = {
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
    password_protected: d.password_protected,
    access_password_hash: passwordHash,
    fullscreen_enabled: d.fullscreen_enabled,
    fullscreen_mandatory: d.fullscreen_enabled ? d.fullscreen_mandatory : false,
    created_by: auth.ctx.userId,
  };

  let { data, error } = await admin
    .from("mock_tests")
    .insert({ ...basePayload, test_format: d.test_format })
    .select(MOCK_TEST_SAFE_SELECT)
    .single();

  if (error && isMissingSchemaError(error)) {
    const fallback = await admin
      .from("mock_tests")
      .insert(basePayload)
      .select(MOCK_TEST_LEGACY_SELECT)
      .single();
    data = fallback.data as unknown as typeof data;
    error = fallback.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "mock_test.create",
    entityType: "mock_test",
    entityId: (data as { id: string }).id,
    newValues: { title: d.title, company_name: d.company_name, test_format: d.test_format, status: d.status },
  });

  return NextResponse.json({ test: data }, { status: 201 });
}
