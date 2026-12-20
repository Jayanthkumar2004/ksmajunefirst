import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  StudentAssignmentsClient,
  type StudentAssignmentItem,
} from "@/components/forms/student-assignment-submit";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentAssignmentsPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [assignRes, subsRes] = await Promise.all([
    supabase
      .from("assignments")
      .select("id, title, instructions, due_date, max_marks, allow_text, allow_file")
      .eq("status", "published")
      .order("due_date", { ascending: true }),
    supabase
      .from("assignment_submissions")
      .select("assignment_id, status, submitted_at")
      .eq("student_id", session.userId)
      .order("submitted_at", { ascending: false }),
  ]);

  const statusMap = new Map<string, string>();
  for (const s of (subsRes.data ?? []) as Array<{ assignment_id: string; status: string }>) {
    if (!statusMap.has(s.assignment_id)) statusMap.set(s.assignment_id, s.status);
  }

  const items: StudentAssignmentItem[] = (
    (assignRes.data ?? []) as Array<Omit<StudentAssignmentItem, "latest_status">>
  ).map((a) => ({
    ...a,
    latest_status: statusMap.get(a.id) ?? null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Assignments</h2>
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
