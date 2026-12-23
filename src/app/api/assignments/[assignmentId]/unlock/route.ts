import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getUnlockCookieName,
  signUnlockToken,
  verifyAssignmentPassword,
} from "@/lib/security/assignment-password";
import { checkRateLimit } from "@/lib/services/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const unlockSchema = z.object({
  password: z.string().min(1, "Enter the assignment password").max(128),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { assignmentId: string } },
) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rl = checkRateLimit(`assign-unlock:${user.id}:${params.assignmentId}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = unlockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Password required" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: assignment, error } = await admin
    .from("assignments")
    .select("id, status, is_enabled, password_enabled, access_password_hash, deleted_at")
    .eq("id", params.assignmentId)
    .maybeSingle();

  if (error || !assignment || assignment.deleted_at || assignment.status !== "published" || assignment.is_enabled === false) {
    return NextResponse.json({ error: "Assignment not available" }, { status: 404 });
  }

  if (!assignment.password_enabled || !assignment.access_password_hash) {
    return NextResponse.json({ ok: true, unlocked: true });
  }

  const valid = verifyAssignmentPassword(parsed.data.password, assignment.access_password_hash);
  if (!valid) {
    return NextResponse.json({ error: "Incorrect assignment password." }, { status: 403 });
  }

  const token = signUnlockToken(user.id, assignment.id, assignment.access_password_hash);
  const response = NextResponse.json({ ok: true, unlocked: true });
  response.cookies.set(getUnlockCookieName(assignment.id), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 6 * 60 * 60,
  });
  return response;
}
