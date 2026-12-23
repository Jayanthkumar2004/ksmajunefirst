import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { hashAssignmentPassword } from "@/lib/security/assignment-password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createAssignmentSchema = z.object({
  course_id: z.string().uuid(),
  batch_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2, "Title is required").max(200),
  instructions: z.string().trim().min(2, "Instructions are required"),
  due_date: z.string().min(1, "Deadline is required"),
  max_marks: z.number().min(1).max(10000).default(50),
  allow_text: z.boolean().default(true),
  allow_file: z.boolean().default(true),
  allow_coding: z.boolean().default(false),
  allow_resubmission: z.boolean().default(true),
  allow_late: z.boolean().default(false),
  status: z.enum(["draft", "published", "archived"]).default("published"),
  is_enabled: z.boolean().default(true),
  password_enabled: z.boolean().default(false),
  access_password: z.string().trim().min(4, "Password must be at least 4 characters").max(128).optional().or(z.literal("")),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createAssignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const d = parsed.data;
  if (d.password_enabled && !d.access_password) {
    return NextResponse.json(
      { error: "Enter a password when enabling password protection." },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const basePayload: Record<string, unknown> = {
    course_id: d.course_id,
    batch_id: d.batch_id || null,
    title: d.title,
    instructions: d.instructions,
    due_date: new Date(d.due_date).toISOString(),
    max_marks: d.max_marks,
    allow_text: d.allow_text,
    allow_file: d.allow_file,
    allow_coding: d.allow_coding,
    allow_resubmission: d.allow_resubmission,
    allow_late: d.allow_late,
    status: d.status,
    created_by: auth.ctx.userId,
  };

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    is_enabled: d.is_enabled,
    password_enabled: d.password_enabled,
    access_password_hash: d.password_enabled && d.access_password ? hashAssignmentPassword(d.access_password) : null,
  };

  let res = await admin.from("assignments").insert(extendedPayload).select("*").single();
  let migrationWarning: string | null = null;
  if (
    res.error &&
    /column .* (is_enabled|password_enabled|access_password_hash|deleted_at)/i.test(res.error.message)
  ) {
    migrationWarning = "Run migration 0011 to enable assignment password protection & enable/disable flags.";
    res = await admin.from("assignments").insert(basePayload).select("*").single();
  }

  if (res.error || !res.data) {
    return NextResponse.json(
      { error: res.error?.message || "Failed to create assignment" },
      { status: 400 },
    );
  }

  // Never return access_password_hash to browser!
  const safeRow = { ...res.data } as Record<string, unknown>;
  delete safeRow.access_password_hash;

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "ASSIGNMENT_CREATED",
    entityType: "assignments",
    entityId: res.data.id,
    newValues: {
      title: d.title,
      course_id: d.course_id,
      status: d.status,
      is_enabled: d.is_enabled,
      password_enabled: d.password_enabled,
    },
  });

  return NextResponse.json({ assignment: safeRow, migrationWarning }, { status: 201 });
}
