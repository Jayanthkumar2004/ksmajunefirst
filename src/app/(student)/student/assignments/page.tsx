import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { getUnlockCookieName, verifyUnlockToken } from "@/lib/security/assignment-password";
import {
  StudentAssignmentsClient,
  type StudentAssignmentItem,
} from "@/components/forms/student-assignment-submit";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentAssignmentsPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();
  const cookieStore = cookies();

  const [initialAssignRes, subsRes] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_resubmission, is_enabled, password_enabled, assignment_resources(id, title, storage_path)",
      )
      .eq("status", "published")
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .order("due_date", { ascending: true }),
    supabase
      .from("assignment_submissions")
      .select("assignment_id, status, submitted_at, assignment_grades(marks_awarded, feedback, is_published)")
      .eq("student_id", session.userId)
      .order("submitted_at", { ascending: false }),
  ]);

  let assignRes = initialAssignRes;
  if (isMissingSchemaError(assignRes.error)) {
    assignRes = (await supabase
      .from("assignments")
      .select("id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_resubmission, assignment_resources(id, title, storage_path)")
      .eq("status", "published")
      .order("due_date", { ascending: true })) as typeof assignRes;
  }

  const rawAssignments = (assignRes.data ?? []) as unknown as Array<{
    id: string;
    title: string;
    instructions: string;
    due_date: string;
    max_marks: number;
    allow_text: boolean;
    allow_file: boolean;
    allow_resubmission?: boolean;
    password_enabled?: boolean;
    assignment_resources?: Array<{ id: string; title: string; storage_path: string }>;
  }>;

  // Server-only check of password hashes to validate HttpOnly unlock cookies (NEVER expose hashes to client!).
  const unlockedMap = new Map<string, boolean>();
  const protectedIds = rawAssignments.filter((a) => a.password_enabled).map((a) => a.id);
  if (protectedIds.length > 0 && isSupabaseAdminConfigured()) {
    const admin = createSupabaseAdminClient();
    const { data: hashRows } = await admin
      .from("assignments")
      .select("id, access_password_hash")
      .in("id", protectedIds);
    for (const row of (hashRows ?? []) as Array<{ id: string; access_password_hash: string | null }>) {
      const token = cookieStore.get(getUnlockCookieName(row.id))?.value;
      unlockedMap.set(row.id, verifyUnlockToken(token, session.userId, row.id, row.access_password_hash));
    }
  }

  // Generate signed URLs for unlocked assignment reference attachments only
  const visibleResPaths = Array.from(
    new Set(
      rawAssignments.flatMap((a) => {
        const isLocked = Boolean(a.password_enabled) && !unlockedMap.get(a.id);
        if (isLocked) return [];
        return (a.assignment_resources ?? []).map((r) => r.storage_path).filter(Boolean);
      }),
    ),
  );
  const resUrlMap = new Map<string, string>();
  if (visibleResPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("assignment-files")
      .createSignedUrls(visibleResPaths, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) resUrlMap.set(item.path, item.signedUrl);
    }
  }

  const latestSubMap = new Map<string, { status: string; marks: number | null; feedback: string | null }>();
  for (const s of (subsRes.data ?? []) as unknown as Array<{
    assignment_id: string;
    status: string;
    assignment_grades?: { marks_awarded: number; feedback: string | null; is_published: boolean } | null;
  }>) {
    if (!latestSubMap.has(s.assignment_id)) {
      latestSubMap.set(s.assignment_id, {
        status: s.status,
        marks: s.assignment_grades?.is_published ? s.assignment_grades.marks_awarded : null,
        feedback: s.assignment_grades?.is_published ? s.assignment_grades.feedback : null,
      });
    }
  }

  const items: StudentAssignmentItem[] = rawAssignments.map((a) => {
    const isPasswordProtected = Boolean(a.password_enabled);
    const isUnlocked = !isPasswordProtected || Boolean(unlockedMap.get(a.id));
    const subInfo = latestSubMap.get(a.id);
    return {
      id: a.id,
      title: a.title,
      instructions: isUnlocked ? a.instructions : "",
      due_date: a.due_date,
      max_marks: a.max_marks,
      allow_text: a.allow_text,
      allow_file: a.allow_file,
      allow_resubmission: a.allow_resubmission !== false,
      password_protected: isPasswordProtected,
      is_unlocked: isUnlocked,
      resources: isUnlocked
        ? (a.assignment_resources ?? []).map((r) => ({
            id: r.id,
            title: r.title,
            url: resUrlMap.get(r.storage_path) ?? null,
          }))
        : [],
      latest_status: subInfo?.status ?? null,
      latest_marks: subInfo?.marks ?? null,
      latest_feedback: subInfo?.feedback ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Assignments</h2>
        <p className="text-sm text-muted-foreground">
          Submit written answers or upload project files directly to private Supabase Storage.
        </p>
      </div>
      {items.length === 0 ? (
        <EmptyState title="No active assignments" description="Assignments for your courses will appear here." />
      ) : (
        <StudentAssignmentsClient studentId={session.userId} assignments={items} />
      )}
    </div>
  );
}
