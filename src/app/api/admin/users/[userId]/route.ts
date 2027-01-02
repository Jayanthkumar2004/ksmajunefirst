import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchUserSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update"),
    fullName: z.string().trim().min(2).max(120),
    phone: z.string().trim().max(25).optional().or(z.literal("")),
    bio: z.string().trim().max(600).optional().or(z.literal("")),
    learningGoals: z.string().trim().max(1000).optional().or(z.literal("")),
    communityBanned: z.boolean().optional(),
    courseId: z.string().uuid().optional().or(z.literal("")),
    courseIds: z.array(z.string().uuid()).optional(),
    batchId: z.string().uuid().optional().or(z.literal("")),
    mentorId: z.string().uuid().optional().or(z.literal("")),
  }),
  z.object({
    action: z.literal("ban"),
    suspensionType: z.enum(["temporary", "permanent"]),
    reason: z.string().trim().min(3, "Suspension reason is required").max(500),
    expiresAt: z.string().optional().nullable(),
  }),
  z.object({
    action: z.literal("unban"),
    reason: z.string().trim().min(2).max(500).default("Suspension lifted by admin"),
  }),
  z.object({
    action: z.literal("toggle_active"),
    isActive: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("reset_password_link"),
    sendEmail: z.boolean().optional(),
  }),
]);

export async function PATCH(
  request: NextRequest,
  { params }: { params: { userId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const targetId = params.userId;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin.from("profiles").select("*").eq("id", targetId).single();
  if (!prev) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const payload = parsed.data;

  if (payload.action === "update") {
    const updates = {
      full_name: payload.fullName,
      phone: payload.phone || null,
      bio: payload.bio || null,
      learning_goals: payload.learningGoals || null,
      ...(payload.communityBanned !== undefined
        ? { community_banned: payload.communityBanned }
        : {}),
    };
    const { error } = await admin.from("profiles").update(updates).eq("id", targetId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    if (Array.isArray(payload.courseIds)) {
      const uniqueIds = Array.from(new Set(payload.courseIds));
      const { data: existingRows, error: exErr } = await admin
        .from("student_enrollments")
        .select("course_id, batch_id")
        .eq("student_id", targetId);

      if (exErr) return NextResponse.json({ error: exErr.message }, { status: 400 });

      const existingMap = new Map(
        ((existingRows ?? []) as Array<{ course_id: string; batch_id: string | null }>).map((r) => [
          r.course_id,
          r.batch_id,
        ]),
      );

      // Remove only courses/modules that were explicitly deselected
      const toRemove = Array.from(existingMap.keys()).filter((cid) => !uniqueIds.includes(cid));
      if (toRemove.length > 0) {
        const { error: delErr } = await admin
          .from("student_enrollments")
          .delete()
          .eq("student_id", targetId)
          .in("course_id", toRemove);
        if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
      }

      // Upsert all selected courses/modules without duplicates
      if (uniqueIds.length > 0) {
        const upsertRows = uniqueIds.map((cid) => ({
          student_id: targetId,
          course_id: cid,
          batch_id: payload.batchId ? payload.batchId : (existingMap.get(cid) ?? null),
          status: "active",
        }));
        const { error: upErr } = await admin
          .from("student_enrollments")
          .upsert(upsertRows, { onConflict: "student_id,course_id" });
        if (upErr) return NextResponse.json({ error: upErr.message }, { status: 400 });
      }
    } else if (payload.courseId) {
      await admin.from("student_enrollments").upsert(
        {
          student_id: targetId,
          course_id: payload.courseId,
          batch_id: payload.batchId || null,
          status: "active",
        },
        { onConflict: "student_id,course_id" },
      );
    }

    if (payload.mentorId) {
      await admin.from("mentor_assignments").delete().eq("student_id", targetId);
      await admin.from("mentor_assignments").insert({
        mentor_id: payload.mentorId,
        student_id: targetId,
        batch_id: payload.batchId || null,
      });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "USER_UPDATED",
      entityType: "profiles",
      entityId: targetId,
      previousValues: { full_name: prev.full_name, phone: prev.phone, bio: prev.bio },
      newValues: updates,
    });

    return NextResponse.json({ ok: true });
  }

  if (payload.action === "ban") {
    if (targetId === auth.ctx.userId) {
      return NextResponse.json({ error: "You cannot ban your own account." }, { status: 400 });
    }
    const isPerm = payload.suspensionType === "permanent";
    const expiresAt = !isPerm && payload.expiresAt ? new Date(payload.expiresAt).toISOString() : null;
    const status = isPerm ? "banned" : "suspended";

    // Block in Supabase Auth as well (approx 100 years for permanent ban)
    const banDuration = isPerm
      ? "876000h"
      : expiresAt
        ? `${Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 3_600_000))}h`
        : "720h";

    await admin.auth.admin.updateUserById(targetId, { ban_duration: banDuration });

    const { error } = await admin
      .from("profiles")
      .update({
        is_active: false,
        status,
        suspension_reason: payload.reason,
        suspended_at: new Date().toISOString(),
        suspended_by: auth.ctx.userId,
        banned_until: expiresAt,
      })
      .eq("id", targetId);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await admin.from("user_suspensions").insert({
      user_id: targetId,
      action: isPerm ? "ban" : "suspend",
      suspension_type: payload.suspensionType,
      reason: payload.reason,
      expires_at: expiresAt,
      acted_by: auth.ctx.userId,
    });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: isPerm ? "USER_BANNED" : "USER_SUSPENDED",
      entityType: "profiles",
      entityId: targetId,
      previousValues: { status: prev.status, is_active: prev.is_active },
      newValues: { status, reason: payload.reason, banned_until: expiresAt },
    });

    return NextResponse.json({ ok: true, status });
  }

  if (payload.action === "unban") {
    await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
    const { error } = await admin
      .from("profiles")
      .update({
        is_active: true,
        status: "active",
        suspension_reason: null,
        banned_until: null,
      })
      .eq("id", targetId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await admin.from("user_suspensions").insert({
      user_id: targetId,
      action: "unban",
      reason: payload.reason,
      acted_by: auth.ctx.userId,
      lifted_at: new Date().toISOString(),
      lifted_by: auth.ctx.userId,
    });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "USER_UNBANNED",
      entityType: "profiles",
      entityId: targetId,
      previousValues: { status: prev.status, suspension_reason: prev.suspension_reason },
      newValues: { status: "active", reason: payload.reason },
    });

    return NextResponse.json({ ok: true, status: "active" });
  }

  if (payload.action === "toggle_active") {
    const nextStatus = payload.isActive ? "active" : "inactive";
    const { error } = await admin
      .from("profiles")
      .update({ is_active: payload.isActive, status: nextStatus })
      .eq("id", targetId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await admin.from("user_suspensions").insert({
      user_id: targetId,
      action: payload.isActive ? "reactivate" : "deactivate",
      reason: payload.reason || (payload.isActive ? "Reactivated by admin" : "Deactivated by admin"),
      acted_by: auth.ctx.userId,
    });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: payload.isActive ? "USER_REACTIVATED" : "USER_DEACTIVATED",
      entityType: "profiles",
      entityId: targetId,
      previousValues: { is_active: prev.is_active, status: prev.status },
      newValues: { is_active: payload.isActive, status: nextStatus },
    });

    return NextResponse.json({ ok: true, status: nextStatus });
  }

  if (payload.action === "reset_password_link") {
    const redirectTo = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/reset-password`;
    let emailSent = false;
    let emailError: string | null = null;

    if (payload.sendEmail) {
      const { error: mailErr } = await admin.auth.resetPasswordForEmail(prev.email, {
        redirectTo,
      });
      if (!mailErr) {
        emailSent = true;
      } else {
        emailError = mailErr.message;
      }
    }

    const { data: linkData, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: prev.email,
      options: { redirectTo },
    });
    if (error && !emailSent) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: emailSent ? "PASSWORD_RESET_EMAIL_SENT" : "PASSWORD_RESET_LINK_GENERATED",
      entityType: "profiles",
      entityId: targetId,
    });

    return NextResponse.json({
      ok: true,
      emailSent,
      emailError,
      recoveryLink: linkData?.properties?.action_link ?? null,
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { userId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const targetId = params.userId;
  if (targetId === auth.ctx.userId) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin.from("profiles").select("id, email, full_name, status").eq("id", targetId).single();
  if (!prev) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (permanent) {
    if (!auth.ctx.roles.includes("super_admin")) {
      return NextResponse.json(
        { error: "Only Super Admins can permanently delete user accounts." },
        { status: 403 },
      );
    }

    const { error } = await admin.auth.admin.deleteUser(targetId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "USER_PERMANENTLY_DELETED",
      entityType: "profiles",
      entityId: targetId,
      previousValues: prev,
    });

    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  // Default: Soft delete + preserve records & audit trail
  await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
  const { error } = await admin
    .from("profiles")
    .update({
      is_active: false,
      status: "deleted",
      deleted_at: new Date().toISOString(),
      deleted_by: auth.ctx.userId,
    })
    .eq("id", targetId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "USER_SOFT_DELETED",
    entityType: "profiles",
    entityId: targetId,
    previousValues: prev,
  });

  return NextResponse.json({ ok: true, mode: "soft" });
}
