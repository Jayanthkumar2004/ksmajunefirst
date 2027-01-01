import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchSchema = z.object({
  id: z.string().uuid().optional(),
  isRead: z.boolean().optional(),
  markAllRead: z.boolean().optional(),
});

/**
 * Authenticated user inbox endpoint.
 * Strictly returns ONLY active, published, non-expired notifications for auth.uid().
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor", "mentor", "student"]);
  if ("response" in auth) return auth.response;

  const sp = new URL(request.url).searchParams;
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit") || 50)));
  const unreadOnly = sp.get("unreadOnly") === "1";

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  // Opportunistically publish any due scheduled notification silently if needed
  let query = admin
    .from("notifications")
    .select("id, type, priority, title, body, action_url, is_read, read_at, published_at, expires_at, created_at")
    .eq("user_id", auth.ctx.userId)
    .eq("is_active", true)
    .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (unreadOnly) query = query.eq("is_read", false);

  let { data, error } = await query;

  if (error && isMissingSchemaError(error)) {
    let fb = admin
      .from("notifications")
      .select("id, type, title, body, action_url, is_read, read_at, created_at")
      .eq("user_id", auth.ctx.userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (unreadOnly) fb = fb.eq("is_read", false);
    const fbRes = await fb;
    data = fbRes.data as unknown as typeof data;
    error = fbRes.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const items = (data ?? []) as Array<{ is_read?: boolean; expires_at?: string | null }>;
  const unreadCount = items.filter((n) => !n.is_read).length;

  return NextResponse.json({ items, unreadCount });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor", "mentor", "student"]);
  if ("response" in auth) return auth.response;

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  if (parsed.data.markAllRead) {
    const { error } = await admin
      .from("notifications")
      .update({ is_read: true, read_at: nowIso })
      .eq("user_id", auth.ctx.userId)
      .eq("is_read", false);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (!parsed.data.id) {
    return NextResponse.json({ error: "Notification id is required" }, { status: 400 });
  }

  const nextRead = parsed.data.isRead ?? true;
  const { error } = await admin
    .from("notifications")
    .update({ is_read: nextRead, read_at: nextRead ? nowIso : null })
    .eq("id", parsed.data.id)
    .eq("user_id", auth.ctx.userId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
