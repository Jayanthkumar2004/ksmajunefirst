import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().max(25).optional().or(z.literal("")),
  password: z.string().min(8).max(100),
  role: z.enum(["student", "instructor", "mentor", "admin"]),
  courseId: z.string().uuid().optional().or(z.literal("")),
  batchId: z.string().uuid().optional().or(z.literal("")),
  mentorId: z.string().uuid().optional().or(z.literal("")),
  bio: z.string().trim().max(600).optional().or(z.literal("")),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createUserSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const data = parsed.data;
  if (data.role === "admin" && !auth.ctx.roles.includes("super_admin")) {
    return NextResponse.json(
      { error: "Only Super Admins can create Admin accounts." },
      { status: 403 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: data.email,
    password: data.password,
    email_confirm: true,
    user_metadata: {
      full_name: data.fullName,
      phone: data.phone || null,
    },
  });

  if (createErr || !created.user) {
    return NextResponse.json(
      { error: createErr?.message || "Failed to create authentication user" },
      { status: 400 },
    );
  }

  const userId = created.user.id;

  // Update profile details
  await admin
    .from("profiles")
    .update({
      full_name: data.fullName,
      phone: data.phone || null,
      bio: data.bio || null,
      is_active: true,
      status: "active",
    })
    .eq("id", userId);

  // Set exact intended role (replace default student role if creating staff)
  if (data.role !== "student") {
    await admin.from("user_roles").delete().eq("user_id", userId).eq("role", "student");
    await admin
      .from("user_roles")
      .upsert(
        { user_id: userId, role: data.role, assigned_by: auth.ctx.userId },
        { onConflict: "user_id,role" },
      );
  }

  // Optional enrollment / course assignment
  if (data.courseId) {
    if (data.role === "student") {
      await admin.from("student_enrollments").upsert(
        {
          student_id: userId,
          course_id: data.courseId,
          batch_id: data.batchId || null,
          status: "active",
        },
        { onConflict: "student_id,course_id" },
      );
    } else if (data.role === "instructor") {
      await admin.from("instructor_assignments").insert({
        instructor_id: userId,
        course_id: data.courseId,
        batch_id: data.batchId || null,
      });
    }
  }

  if (data.role === "student" && data.mentorId) {
    await admin.from("mentor_assignments").upsert(
      {
        mentor_id: data.mentorId,
        student_id: userId,
        batch_id: data.batchId || null,
      },
      { onConflict: "mentor_id,student_id" },
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "USER_CREATED",
    entityType: "profiles",
    entityId: userId,
    newValues: {
      email: data.email,
      full_name: data.fullName,
      role: data.role,
      course_id: data.courseId || null,
      batch_id: data.batchId || null,
    },
  });

  return NextResponse.json({
    id: userId,
    email: data.email,
    full_name: data.fullName,
    role: data.role,
  });
}
