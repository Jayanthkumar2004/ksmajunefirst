import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const patchCourseSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(2500).optional().nullable(),
  level: z.enum(["foundation", "intermediate", "advanced", "all_levels"]).optional(),
  durationDays: z.number().int().min(1).max(730).optional(),
  priceInr: z.number().min(0).max(500000).optional(),
  enrollmentCapacity: z.number().int().min(1).optional().nullable(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  sortOrder: z.number().int().min(0).optional(),
  programId: z.string().uuid().optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: { courseId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = patchCourseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: prev } = await admin.from("courses").select("*").eq("id", params.courseId).single();
  if (!prev) return NextResponse.json({ error: "Course not found" }, { status: 404 });

  const v = parsed.data;
  const updates: Record<string, unknown> = {};
  if (v.title !== undefined) updates.title = v.title;
  if (v.description !== undefined) updates.description = v.description;
  if (v.level !== undefined) updates.level = v.level;
  if (v.durationDays !== undefined) updates.duration_days = v.durationDays;
  if (v.priceInr !== undefined) updates.price_inr = v.priceInr;
  if (v.enrollmentCapacity !== undefined) updates.enrollment_capacity = v.enrollmentCapacity;
  if (v.status !== undefined) updates.status = v.status;
  if (v.sortOrder !== undefined) updates.sort_order = v.sortOrder;
  if (v.programId !== undefined) updates.program_id = v.programId;

  const { data: updated, error } = await admin
    .from("courses")
    .update(updates)
    .eq("id", params.courseId)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "COURSE_UPDATED",
    entityType: "courses",
    entityId: params.courseId,
    previousValues: prev,
    newValues: updates,
  });

  return NextResponse.json(updated);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { courseId: string } },
) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const admin = createSupabaseAdminClient();

  if (permanent) {
    // Dependency safety check before hard delete
    const [{ count: enrollCount }, { count: examCount }] = await Promise.all([
      admin.from("student_enrollments").select("id", { count: "exact", head: true }).eq("course_id", params.courseId),
      admin.from("exams").select("id", { count: "exact", head: true }).eq("course_id", params.courseId),
    ]);

    if ((enrollCount ?? 0) > 0 || (examCount ?? 0) > 0) {
      return NextResponse.json(
        {
          error: `Cannot permanently delete course with ${enrollCount ?? 0} enrollments and ${examCount ?? 0} exams. Archive or soft-delete instead.`,
        },
        { status: 409 },
      );
    }

    const { error } = await admin.from("courses").delete().eq("id", params.courseId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "COURSE_PERMANENTLY_DELETED",
      entityType: "courses",
      entityId: params.courseId,
    });

    return NextResponse.json({ ok: true, mode: "permanent" });
  }

  const { error } = await admin
    .from("courses")
    .update({ status: "archived", deleted_at: new Date().toISOString() })
    .eq("id", params.courseId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "COURSE_SOFT_DELETED",
    entityType: "courses",
    entityId: params.courseId,
  });

  return NextResponse.json({ ok: true, mode: "soft" });
}
