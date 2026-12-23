import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchAssignmentSchema = z.object({
  action: z.enum(["update", "grade_submission", "add_resource", "delete_resource"]).default("update"),
  // update fields
  course_id: z.string().uuid().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  instructions: z.string().trim().min(2).optional(),
  due_date: z.string().optional(),
  max_marks: z.number().min(1).max(10000).optional(),
  allow_text: z.boolean().optional(),
  allow_file: z.boolean().optional(),
  allow_coding: z.boolean().optional(),
  allow_resubmission: z.boolean().optional(),
  allow_late: z.boolean().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  is_enabled: z.boolean().optional(),
  password_enabled: z.boolean().optional(),
  access_password: z.string().trim().max(128).optional().or(z.literal("")),
  // grade_submission fields
  submission_id: z.string().uuid().optional(),
  marks_awarded: z.number().min(0).max(10000).optional(),
  feedback: z.string().max(2000).optional().or(z.literal("")),
  grade_status: z.enum(["approved", "returned", "rejected"]).optional(),
  // resource fields
  resource_id: z.string().uuid().optional(),
  resource_title: z.string().trim().min(1).max(200).optional(),
  storage_path: z.string().min(1).optional(),
  mime_type: z.string().nullable().optional(),
  file_size_bytes: z.number().nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { assignmentId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchAssignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const d = parsed.data;

  if (d.action === "grade_submission") {
    if (!d.submission_id || d.marks_awarded === undefined || !d.grade_status) {
      return NextResponse.json({ error: "Submission ID, marks, and status are required." }, { status: 400 });
    }
    const { error: gradeErr } = await admin.from("assignment_grades").upsert(
      {
        submission_id: d.submission_id,
        graded_by: auth.ctx.userId,
        marks_awarded: d.marks_awarded,
        feedback: d.feedback || null,
        status: d.grade_status,
        is_published: true,
        graded_at: new Date().toISOString(),
      },
      { onConflict: "submission_id" },
    );
    if (gradeErr) return NextResponse.json({ error: gradeErr.message }, { status: 400 });

    await admin
      .from("assignment_submissions")
      .update({ status: d.grade_status })
      .eq("id", d.submission_id);

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "ASSIGNMENT_SUBMISSION_GRADED",
      entityType: "assignment_submissions",
      entityId: d.submission_id,
      newValues: { marks_awarded: d.marks_awarded, status: d.grade_status },
    });

    return NextResponse.json({ ok: true });
  }

  if (d.action === "add_resource") {
    if (!d.resource_title || !d.storage_path) {
      return NextResponse.json({ error: "Resource title and storage path are required." }, { status: 400 });
    }
    const { data: createdRes, error: resErr } = await admin
      .from("assignment_resources")
      .insert({
        assignment_id: params.assignmentId,
        title: d.resource_title,
        storage_path: d.storage_path,
        mime_type: d.mime_type ?? null,
        file_size_bytes: d.file_size_bytes ?? null,
      })
      .select("*")
      .single();
    if (resErr) return NextResponse.json({ error: resErr.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "ASSIGNMENT_RESOURCE_ADDED",
      entityType: "assignment_resources",
      entityId: createdRes.id,
      newValues: { assignment_id: params.assignmentId, title: d.resource_title },
    });

    const { data: signed } = await admin.storage
      .from("assignment-files")
      .createSignedUrl(d.storage_path, 3600);

    return NextResponse.json({
      resource: { ...createdRes, signed_url: signed?.signedUrl ?? null },
    });
  }

  if (d.action === "delete_resource") {
    if (!d.resource_id) {
      return NextResponse.json({ error: "resource_id is required" }, { status: 400 });
    }
    const { data: existingRes } = await admin
      .from("assignment_resources")
      .select("id, storage_path, title")
      .eq("id", d.resource_id)
      .eq("assignment_id", params.assignmentId)
      .maybeSingle();

    if (!existingRes) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }
    if (existingRes.storage_path) {
      await admin.storage.from("assignment-files").remove([existingRes.storage_path]).catch(() => null);
    }
    const { error: delErr } = await admin
      .from("assignment_resources")
      .delete()
      .eq("id", d.resource_id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "ASSIGNMENT_RESOURCE_DELETED",
      entityType: "assignment_resources",
      entityId: d.resource_id,
      previousValues: { title: existingRes.title },
    });
    return NextResponse.json({ ok: true });
  }

  // Default: update assignment fields
  const { data: prev } = await admin
    .from("assignments")
    .select("*")
    .eq("id", params.assignmentId)
    .maybeSingle();
  if (!prev) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });

  const updates: Record<string, unknown> = {};
  if (d.course_id !== undefined) updates.course_id = d.course_id;
  if (d.batch_id !== undefined) updates.batch_id = d.batch_id || null;
  if (d.title !== undefined) updates.title = d.title;
  if (d.instructions !== undefined) updates.instructions = d.instructions;
  if (d.due_date !== undefined) updates.due_date = new Date(d.due_date).toISOString();
  if (d.max_marks !== undefined) updates.max_marks = d.max_marks;
  if (d.allow_text !== undefined) updates.allow_text = d.allow_text;
  if (d.allow_file !== undefined) updates.allow_file = d.allow_file;
  if (d.allow_coding !== undefined) updates.allow_coding = d.allow_coding;
  if (d.allow_resubmission !== undefined) updates.allow_resubmission = d.allow_resubmission;
  if (d.allow_late !== undefined) updates.allow_late = d.allow_late;
  if (d.status !== undefined) updates.status = d.status;
  if (d.is_enabled !== undefined) updates.is_enabled = d.is_enabled;

  // Handle password protection cleanly (never leak plaintext or hash)
  if (d.password_enabled === false) {
    updates.password_enabled = false;
    updates.access_password_hash = null;
  } else if (d.password_enabled === true) {
    if (d.access_password && d.access_password.length > 0) {
      if (d.access_password.length < 4) {
        return NextResponse.json({ error: "Password must be at least 4 characters." }, { status: 400 });
      }
      updates.password_enabled = true;
      updates.access_password_hash = hashAssignmentPassword(d.access_password);
    } else if (!prev.access_password_hash) {
      return NextResponse.json(
        { error: "Enter a password to enable password protection." },
        { status: 400 },
      );
    } else {
      updates.password_enabled = true;
    }
  } else if (d.access_password && d.access_password.length >= 4) {
    updates.password_enabled = true;
    updates.access_password_hash = hashAssignmentPassword(d.access_password);
  }

  let updRes = await admin
    .from("assignments")
    .update(updates)
    .eq("id", params.assignmentId)
    .select("*")
    .single();

  if (
    updRes.error &&
    /column .* (is_enabled|password_enabled|access_password_hash|deleted_at)/i.test(updRes.error.message)
  ) {
    const stripped = { ...updates };
    delete stripped.is_enabled;
    delete stripped.password_enabled;
    delete stripped.access_password_hash;
    if (Object.keys(stripped).length === 0) {
      return NextResponse.json(
        { error: "Run migration 0011_coding_phases_and_assignment_security.sql to enable password protection & enable/disable flags." },
        { status: 503 },
      );
    }
    updRes = await admin
      .from("assignments")
      .update(stripped)
      .eq("id", params.assignmentId)
      .select("*")
      .single();
  }

  if (updRes.error || !updRes.data) {
    return NextResponse.json({ error: updRes.error?.message || "Update failed" }, { status: 400 });
  }

  const safeRow = { ...updRes.data } as Record<string, unknown>;
  delete safeRow.access_password_hash;

  const auditNew = { ...updates };
  if ("access_password_hash" in auditNew) {
    auditNew.access_password_hash = updates.access_password_hash ? "[REDACTED_HASH_UPDATED]" : null;
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "ASSIGNMENT_UPDATED",
    entityType: "assignments",
    entityId: params.assignmentId,
    previousValues: {
      title: prev.title,
      status: prev.status,
      is_enabled: prev.is_enabled,
      password_enabled: prev.password_enabled,
    },
    newValues: auditNew,
  });

  return NextResponse.json({ assignment: safeRow });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { assignmentId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const admin = createSupabaseAdminClient();

  const { data: prev } = await admin
    .from("assignments")
    .select("id, title, status")
    .eq("id", params.assignmentId)
    .maybeSingle();
  if (!prev) return NextResponse.json({ error: "Assignment not found" }, { status: 404 });

  if (permanent) {
    if (!auth.ctx.roles.includes("super_admin") && !auth.ctx.roles.includes("admin")) {
      return NextResponse.json({ error: "Only Admins can permanently delete assignments." }, { status: 403 });
    }
    const { error } = await admin.from("assignments").delete().eq("id", params.assignmentId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "ASSIGNMENT_PERMANENTLY_DELETED",
      entityType: "assignments",
      entityId: params.assignmentId,
      previousValues: prev,
    });
    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  const softRes = await admin
    .from("assignments")
    .update({
      deleted_at: new Date().toISOString(),
      status: "archived",
      is_enabled: false,
    })
    .eq("id", params.assignmentId);

  if (softRes.error && /column .* (deleted_at|is_enabled)/i.test(softRes.error.message)) {
    const { count } = await admin
      .from("assignment_submissions")
      .select("id", { count: "exact", head: true })
      .eq("assignment_id", params.assignmentId);
    if ((count ?? 0) > 0) {
      await admin.from("assignments").update({ status: "archived" }).eq("id", params.assignmentId);
      await writeAuditLog({
        actorId: auth.ctx.userId,
        action: "ASSIGNMENT_ARCHIVED",
        entityType: "assignments",
        entityId: params.assignmentId,
        previousValues: prev,
      });
      return NextResponse.json({ ok: true, mode: "archived_preserved" });
    }
    const { error: delErr } = await admin.from("assignments").delete().eq("id", params.assignmentId);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });
    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  if (softRes.error) return NextResponse.json({ error: softRes.error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "ASSIGNMENT_SOFT_DELETED",
    entityType: "assignments",
    entityId: params.assignmentId,
    previousValues: prev,
  });

  return NextResponse.json({ ok: true, mode: "soft" });
}
