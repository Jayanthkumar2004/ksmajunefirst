import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PrintReportButton } from "@/components/dashboard/print-report-button";
import { StatCard } from "@/components/dashboard/stat-card";
import { Award, BarChart3, CheckCircle2, FileText } from "lucide-react";
import { formatPercentage } from "@/lib/utils";
import type { AdminDashboardStats } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase.rpc("get_admin_dashboard_stats");
  const stats: AdminDashboardStats = (data as AdminDashboardStats | null) ?? {
    total_students: 0,
    active_students: 0,
    inactive_students: 0,
    total_instructors: 0,
    total_mentors: 0,
    total_courses: 0,
    total_modules: 0,
    total_assignments: 0,
    total_exams: 0,
    total_submissions: 0,
    avg_student_score: 0,
    overall_completion_rate: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">Reports & Analytics</h2>
          <p className="text-sm text-muted-foreground">
            Institution-wide live metrics ready for PDF export.
          </p>
        </div>
        <PrintReportButton />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Learners" value={stats.total_students} icon={<BarChart3 className="h-5 w-5" />} accent="purple" />
        <StatCard label="Avg Score" value={formatPercentage(stats.avg_student_score)} icon={<Award className="h-5 w-5" />} accent="green" />
        <StatCard label="Completion Rate" value={formatPercentage(stats.overall_completion_rate)} icon={<CheckCircle2 className="h-5 w-5" />} accent="blue" />
        <StatCard label="Total Submissions" value={stats.total_submissions} icon={<FileText className="h-5 w-5" />} accent="amber" />
      </div>
    </div>
  );
}
