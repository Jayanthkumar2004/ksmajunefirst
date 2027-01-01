import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type AdminResultRow } from "@/components/tables/admin-results-table";
import { AdminResultsTabs } from "@/components/tables/admin-results-tabs";

export const dynamic = "force-dynamic";

export default async function AdminResultsPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("exam_results")
    .select(
      "id, marks_obtained, total_marks, percentage, passed, is_released, manual_review_pending_count, calculated_at, profiles(full_name), exams(title)",
    )
    .order("calculated_at", { ascending: false })
    .limit(100);

  const rows: AdminResultRow[] = (
    (data ?? []) as unknown as Array<{
      id: string;
      marks_obtained: number;
      total_marks: number;
      percentage: number;
      passed: boolean;
      is_released: boolean;
      manual_review_pending_count: number;
      calculated_at: string;
      profiles: { full_name: string } | null;
      exams: { title: string } | null;
    }>
  ).map((r) => ({
    id: r.id,
    marks_obtained: r.marks_obtained,
    total_marks: r.total_marks,
    percentage: r.percentage,
    passed: r.passed,
    is_released: r.is_released,
    manual_review_pending_count: r.manual_review_pending_count,
    calculated_at: r.calculated_at,
    student_name: r.profiles?.full_name ?? "Student",
    exam_title: r.exams?.title ?? "Exam",
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Results & Release Controls</h2>
        <p className="text-sm text-muted-foreground">
          Review server-calculated scores and release results to students when ready.
        </p>
      </div>
      <AdminResultsTabs initialRows={rows} />
    </div>
  );
}
