import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  AdminAssignmentsManager,
  type AdminAssignmentRow,
} from "@/components/forms/admin-assignments-manager";
import type { ContentStatus } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminAssignmentsPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [assignRes, coursesRes, batchesRes] = await Promise.all([
    supabase
      .from("assignments")
      .select(
        "id, course_id, batch_id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_coding, status, courses(title), assignment_submissions(id, student_id, submission_type, text_content, file_name, file_storage_path, is_late, status, submitted_at, profiles(full_name))",
      )
      .order("due_date", { ascending: true }),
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
    status: ContentStatus;
    courses: { title: string } | null;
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
    }>;
  }>;

  // Batch-generate short-lived signed URLs for submitted private files (staff RLS checked by Supabase).
  const allPaths = Array.from(
    new Set(
      rawAssignments.flatMap((a) =>
        (a.assignment_submissions ?? [])
          .map((s) => s.file_storage_path)
          .filter((p): p is string => Boolean(p)),
      ),
    ),
  );

  const signedUrlMap = new Map<string, string>();
  if (allPaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("submission-files")
      .createSignedUrls(allPaths, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    }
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
    status: a.status,
    course_title: a.courses?.title ?? "Course",
    submissions: (a.assignment_submissions ?? []).map((s) => ({
      id: s.id,
      student_id: s.student_id,
      student_name: s.profiles?.full_name ?? "Student",
      submission_type: s.submission_type,
      text_content: s.text_content,
      file_name: s.file_name,
      file_storage_path: s.file_storage_path,
      file_url: s.file_storage_path ? signedUrlMap.get(s.file_storage_path) ?? null : null,
      is_late: s.is_late,
      status: s.status,
      submitted_at: s.submitted_at,
    })),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Assignments Management</h2>
        <p className="text-sm text-muted-foreground">
          Create, edit, publish/unpublish, delete assignments, and review student submissions.
        </p>
      </div>
      <AdminAssignmentsManager
        initialAssignments={assignments}
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        batches={(batchesRes.data ?? []) as Array<{ id: string; name: string; course_id: string }>}
      />
    </div>
  );
}
