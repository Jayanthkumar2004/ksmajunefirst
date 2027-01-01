import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { verifyUnlockToken } from "@/lib/security/assignment-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "student"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data: test, error: testErr } = await admin
    .from("mock_tests")
    .select("id, title, duration_minutes, total_marks, max_attempts, start_date, end_date, status, is_enabled, deleted_at, password_protected, access_password_hash")
    .eq("id", params.testId)
    .maybeSingle();

  if (testErr || !test || test.deleted_at || test.status !== "published" || !test.is_enabled) {
    return NextResponse.json({ error: "Mock test is not available." }, { status: 404 });
  }

  // Strictly enforce server-side password unlock cookie when password protection is enabled
  if (test.password_protected && test.access_password_hash) {
    const cookieName = `ksma_mt_${test.id.replace(/-/g, "").slice(0, 16)}`;
    const token = request.cookies.get(cookieName)?.value;
    const isAdmin = auth.ctx.roles.includes("super_admin") || auth.ctx.roles.includes("admin");
    if (!isAdmin && !verifyUnlockToken(token, auth.ctx.userId, `mt_${test.id}`, test.access_password_hash)) {
      return NextResponse.json(
        { error: "Test password required. Please unlock this mock test first.", passwordRequired: true },
        { status: 403 },
      );
    }
  }

  const nowMs = Date.now();
  if (test.start_date && new Date(test.start_date).getTime() > nowMs) {
    return NextResponse.json({ error: "This mock test has not opened yet." }, { status: 403 });
  }
  if (test.end_date && new Date(test.end_date).getTime() < nowMs) {
    return NextResponse.json({ error: "This mock test window has ended." }, { status: 403 });
  }

  const { data: existingAttempts } = await admin
    .from("mock_test_attempts")
    .select("id, status, expires_at, attempt_number")
    .eq("mock_test_id", params.testId)
    .eq("student_id", auth.ctx.userId)
    .order("created_at", { ascending: false });

  const list = (existingAttempts ?? []) as Array<{
    id: string;
    status: string;
    expires_at: string;
    attempt_number: number;
  }>;

  // Resume active in-progress attempt if not expired
  const inProgress = list.find(
    (a) => a.status === "in_progress" && new Date(a.expires_at).getTime() > nowMs,
  );
  if (inProgress) {
    return NextResponse.json({ attemptId: inProgress.id, resumed: true });
  }

  if (list.length >= Number(test.max_attempts || 1)) {
    return NextResponse.json(
      { error: `Maximum attempts (${test.max_attempts}) reached for this mock test.` },
      { status: 403 },
    );
  }

  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + Number(test.duration_minutes || 60) * 60_000);

  const { data: created, error: createErr } = await admin
    .from("mock_test_attempts")
    .insert({
      mock_test_id: params.testId,
      student_id: auth.ctx.userId,
      attempt_number: list.length + 1,
      status: "in_progress",
      started_at: startedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
      total_marks: Number(test.total_marks || 0),
    })
    .select("id")
    .single();

  if (createErr || !created) {
    return NextResponse.json({ error: createErr?.message || "Could not start test" }, { status: 400 });
  }

  return NextResponse.json({ attemptId: (created as { id: string }).id, resumed: false }, { status: 201 });
}
