import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AdminAssignmentsManager,
  type AdminAssignmentRow,
} from "@/components/forms/admin-assignments-manager";
import type { ContentStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminAssignmentsPage() {
  const session = await requireRole(["super_admin", "admin", "instructor"]);
  const canPermanentDelete = session.roles.includes("super_admin") || session.roles.includes("admin");
  const supabase = createSupabaseServerClient();

  let assignRes = await supabase
    .from("assignments")
    .select(
      "id, course_id, batch_id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_coding, allow_resubmission, allow_late, status, is_enabled, password_enabled, deleted_at, courses(title), assignment_resources(id, title, storage_path, mime_type, file_size_bytes), assignment_submissions(id, student_id, submission_type, text_content, file_name, file_storage_path, is_late, status, submitted_at, profiles(full_name), assignment_grades(marks_awarded, feedback, status))",
    )
    .is("deleted_at", null)
    .order("due_date", { ascending: true });

  let migrationRequired = false;
  if (
    assignRes.error &&
    /column .* (is_enabled|password_enabled|deleted_at)/i.test(assignRes.error.message)
  ) {
    migrationRequired = true;
    assignRes = (await supabase
      .from("assignments")
      .select(
        "id, course_id, batch_id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_coding, allow_resubmission, allow_late, status, courses(title), assignment_resources(id, title, storage_path, mime_type, file_size_bytes), assignment_submissions(id, student_id, submission_type, text_content, file_name, file_storage_path, is_late, status, submitted_at, profiles(full_name), assignment_grades(marks_awarded, feedback, status))",
      )
      .order("due_date", { ascending: true })) as typeof assignRes;
  }

  const [coursesRes, batchesRes] = await Promise.all([
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("batches").select("id, name, course_id").order("name"),
  ]);

  const rawAssignments = (assignRes.data ?? []) as unknown as Array<{
    id: string;
    course_id: string;
    batch_id: string | null;
    title: string;
    instructions: string;
    due_date: string;
    max_marks: number;
    allow_text: boolean;
    allow_file: boolean;
    allow_coding: boolean;
    allow_resubmission: boolean;
    allow_late: boolean;
    status: ContentStatus;
    is_enabled?: boolean;
    password_enabled?: boolean;
    courses: { title: string } | null;
    assignment_resources?: Array<{
      id: string;
      title: string;
      storage_path: string;
      mime_type: string | null;
      file_size_bytes: number | null;
    }>;
    assignment_submissions: Array<{
      id: string;
      student_id: string;
      submission_type: string;
      text_content: string | null;
      file_name: string | null;
      file_storage_path: string | null;
      is_late: boolean;
      status: string;
      submitted_at: string;
      profiles: { full_name: string } | null;
      assignment_grades?: {
        marks_awarded: number;
        feedback: string | null;
        status: string;
      } | null;
    }>;
  }>;

  // Batch-generate signed URLs for submitted private files & reference attachments.
  const subPaths = Array.from(
    new Set(
      rawAssignments.flatMap((a) =>
        (a.assignment_submissions ?? [])
          .map((s) => s.file_storage_path)
          .filter((p): p is string => Boolean(p)),
      ),
    ),
  );
  const resPaths = Array.from(
    new Set(
      rawAssignments.flatMap((a) =>
        (a.assignment_resources ?? [])
          .map((r) => r.storage_path)
          .filter((p): p is string => Boolean(p)),
      ),
    ),
  );

  const subUrlMap = new Map<string, string>();
  const resUrlMap = new Map<string, string>();
  const [subSigned, resSigned] = await Promise.all([
    subPaths.length > 0
      ? supabase.storage.from("submission-files").createSignedUrls(subPaths, 3600)
      : Promise.resolve({ data: [] as Array<{ path: string | null; signedUrl: string }> }),
    resPaths.length > 0
      ? supabase.storage.from("assignment-files").createSignedUrls(resPaths, 3600)
      : Promise.resolve({ data: [] as Array<{ path: string | null; signedUrl: string }> }),
  ]);

  for (const item of subSigned.data ?? []) {
    if (item.path && item.signedUrl) subUrlMap.set(item.path, item.signedUrl);
  }
  for (const item of resSigned.data ?? []) {
    if (item.path && item.signedUrl) resUrlMap.set(item.path, item.signedUrl);
  }

  const assignments: AdminAssignmentRow[] = rawAssignments.map((a) => ({
    id: a.id,
    course_id: a.course_id,
    batch_id: a.batch_id,
    title: a.title,
    instructions: a.instructions,
    due_date: a.due_date,
    max_marks: a.max_marks,
    allow_text: a.allow_text,
    allow_file: a.allow_file,
    allow_coding: a.allow_coding,
    allow_resubmission: a.allow_resubmission !== false,
    allow_late: Boolean(a.allow_late),
    status: a.status,
    is_enabled: a.is_enabled !== false,
    password_enabled: Boolean(a.password_enabled),
    course_title: a.courses?.title ?? "Course",
    resources: (a.assignment_resources ?? []).map((r) => ({
      ...r,
      signed_url: resUrlMap.get(r.storage_path) ?? null,
    })),
    submissions: (a.assignment_submissions ?? []).map((s) => ({
      id: s.id,
      student_id: s.student_id,
      student_name: s.profiles?.full_name ?? "Student",
      submission_type: s.submission_type,
      text_content: s.text_content,
      file_name: s.file_name,
      file_storage_path: s.file_storage_path,
      file_url: s.file_storage_path ? subUrlMap.get(s.file_storage_path) ?? null : null,
      is_late: s.is_late,
      status: s.status,
      submitted_at: s.submitted_at,
      marks_awarded: s.assignment_grades?.marks_awarded ?? null,
      feedback: s.assignment_grades?.feedback ?? null,
    })),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Assignments Management</h2>
        <p className="text-sm text-muted-foreground">
          Full CRUD with reference attachments, enable/disable toggles, password protection, and submission grading.
        </p>
      </div>
      <AdminAssignmentsManager
        initialAssignments={assignments}
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        batches={(batchesRes.data ?? []) as Array<{ id: string; name: string; course_id: string }>}
        migrationRequired={migrationRequired}
        canPermanentDelete={canPermanentDelete}
      />
    </div>
  );
}
