import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("delete_selected"),
    ids: z.array(z.string().uuid()).min(1).max(200),
  }),
  z.object({
    action: z.literal("delete_expired"),
  }),
  z.object({
    action: z.literal("run_maintenance"),
  }),
]);

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = bulkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();

  if (parsed.data.action === "delete_selected") {
    const ids = parsed.data.ids;
    await admin.from("notifications").delete().in("campaign_id", ids);
    const { error } = await admin.from("notification_campaigns").delete().in("id", ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "NOTIFICATION_BULK_DELETED",
      entityType: "notification_campaigns",
      metadata: { count: ids.length },
    });
    return NextResponse.json({ ok: true, deletedCount: ids.length });
  }

  if (parsed.data.action === "delete_expired") {
    const nowIso = new Date().toISOString();
    const delInbox = await admin
      .from("notifications")
      .delete()
      .lte("expires_at", nowIso);
    if (delInbox.error && !isMissingSchemaError(delInbox.error)) {
      return NextResponse.json({ error: delInbox.error.message }, { status: 400 });
    }

    const { data: expiredCamps, error: selErr } = await admin
      .from("notification_campaigns")
      .select("id")
      .or(`status.eq.expired,and(expires_at.not.is.null,expires_at.lte.${nowIso})`);

    if (selErr && !isMissingSchemaError(selErr)) {
      return NextResponse.json({ error: selErr.message }, { status: 400 });
    }

    const expiredIds = ((expiredCamps ?? []) as Array<{ id: string }>).map((r) => r.id);
    if (expiredIds.length > 0) {
      await admin.from("notification_campaigns").delete().in("id", expiredIds);
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "NOTIFICATION_EXPIRED_CLEANUP",
      entityType: "notification_campaigns",
      metadata: { deletedCampaigns: expiredIds.length },
    });
    return NextResponse.json({ ok: true, deletedCampaigns: expiredIds.length });
  }

  // run_maintenance: publish due scheduled notifications + clean up expired rows
  const [pubRes, cleanRes] = await Promise.all([
    admin.rpc("publish_due_scheduled_notifications"),
    admin.rpc("cleanup_expired_notifications"),
  ]);

  if (pubRes.error && isMissingSchemaError(pubRes.error)) {
    return NextResponse.json(
      { error: "Run migration 0021_smart_notifications_and_personal_rank.sql first.", migrationRequired: true },
      { status: 503 },
    );
  }

  return NextResponse.json({
    ok: true,
    publishedCount: Number(pubRes.data ?? 0),
    cleanup: cleanRes.data ?? null,
  });
}
