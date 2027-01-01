import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { checkRateLimit } from "@/lib/services/rate-limit";
import {
  getUnlockCookieName,
  signUnlockToken,
  verifyAssignmentPassword,
} from "@/lib/security/assignment-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const unlockSchema = z.object({
  password: z.string().min(1, "Password is required").max(120),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { testId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "student"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`mock-unlock:${auth.ctx.userId}:${params.testId}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many incorrect attempts. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  const parsed = unlockSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter the test password." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: test, error } = await admin
    .from("mock_tests")
    .select("id, password_protected, access_password_hash, status, is_enabled, deleted_at")
    .eq("id", params.testId)
    .maybeSingle();

  if (error || !test || test.deleted_at || test.status !== "published" || !test.is_enabled) {
    return NextResponse.json({ error: "Mock test not available." }, { status: 404 });
  }

  if (!test.password_protected || !test.access_password_hash) {
    return NextResponse.json({ ok: true, unlocked: true });
  }

  const valid = verifyAssignmentPassword(parsed.data.password, test.access_password_hash);
  if (!valid) {
    return NextResponse.json({ error: "Incorrect test password. Please try again." }, { status: 403 });
  }

  const token = signUnlockToken(auth.ctx.userId, `mt_${test.id}`, test.access_password_hash);
  const cookieName = `ksma_mt_${test.id.replace(/-/g, "").slice(0, 16)}`;
  void getUnlockCookieName;

  const res = NextResponse.json({ ok: true, unlocked: true });
  res.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 6 * 60 * 60,
  });
  return res;
}
