import Link from "next/link";
import { unstable_cache } from "next/cache";
import {
  Activity,
  Award,
  BookOpen,
  ClipboardList,
  FileText,
  GraduationCap,
  Layers,
  Plus,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/dashboard/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import { EnrollmentLineChart, ScoreBarChart } from "@/components/charts/lazy-charts";
import { formatPercentage } from "@/lib/utils";
import type { AdminDashboardStats, LeaderboardEntry } from "@/types/domain";

export const dynamic = "force-dynamic";

const getCachedAdminChartsData = unstable_cache(
  async () => {
    const admin = createSupabaseAdminClient();
    const [enrollRes, examsRes, topRes, weakRes] = await Promise.all([
      admin.from("student_enrollments").select("enrolled_at").order("enrolled_at", { ascending: true }).limit(500),
      admin.from("exam_results").select("percentage, exams(title)").limit(300),
      admin.rpc("get_leaderboard", { p_scope: "global", p_limit: 5, p_offset: 0 }),
      admin
        .from("student_topic_performance")
        .select("topic, accuracy_percent, total_attempts")
        .lt("accuracy_percent", 60)
        .gte("total_attempts", 3)
        .limit(100),
    ]);
    return {
      enrollData: enrollRes.data ?? [],
      examsData: examsRes.data ?? [],
      topData: topRes.data ?? [],
      weakData: weakRes.data ?? [],
    };
  },
  ["admin-dashboard-charts-v1"],
  { revalidate: 30 },
);

export default async function AdminDashboardPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();
  // get_admin_dashboard_stats() checks auth.uid() via is_admin(), so keep it on the session client.
  const [statsRes, cached] = await Promise.all([
    supabase.rpc("get_admin_dashboard_stats"),
    getCachedAdminChartsData(),
  ]);
  const enrollRes = { data: cached.enrollData };
  const examsRes = { data: cached.examsData };
  const topRes = { data: cached.topData };
  const weakRes = { data: cached.weakData };

  const stats: AdminDashboardStats = (statsRes.data as AdminDashboardStats | null) ?? {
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

  // Group enrollments by month dynamically from real database records
  const monthCounts = new Map<string, number>();
  for (const row of (enrollRes.data ?? []) as Array<{ enrolled_at: string }>) {
    const label = new Date(row.enrolled_at).toLocaleString("en-IN", { month: "short", year: "2-digit" });
    monthCounts.set(label, (monthCounts.get(label) ?? 0) + 1);
  }
  const enrollmentTrend = Array.from(monthCounts.entries()).map(([month, enrollments]) => ({
    month,
    enrollments,
  }));

  // Group exam results by exam title
  const examBuckets = new Map<string, { sum: number; count: number }>();
  for (const row of (examsRes.data ?? []) as unknown as Array<{ percentage: number; exams: { title: string } | null }>) {
    const key = (row.exams?.title ?? "Exam").slice(0, 18);
    const prev = examBuckets.get(key) ?? { sum: 0, count: 0 };
    examBuckets.set(key, { sum: prev.sum + Number(row.percentage), count: prev.count + 1 });
  }
  const examChartData = Array.from(examBuckets.entries()).map(([label, agg]) => ({
    label,
    score: Number((agg.sum / agg.count).toFixed(1)),
  }));

  const topStudents = (topRes.data ?? []) as LeaderboardEntry[];

  const weakCounts = new Map<string, number>();
  for (const w of (weakRes.data ?? []) as Array<{ topic: string }>) {
    weakCounts.set(w.topic, (weakCounts.get(w.topic) ?? 0) + 1);
  }
  const weakAreas = Array.from(weakCounts.entries())
    .map(([topic, students]) => ({ topic, students }))
    .sort((a, b) => b.students - a.students)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">Admin Overview</h2>
          <p className="text-sm text-muted-foreground">
            Live platform metrics computed directly from Supabase PostgreSQL.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/courses">
              <Plus className="h-4 w-4" /> New Course
            </Link>
          </Button>
          <Button variant="royal" size="sm" asChild>
            <Link href="/admin/exams">
              <Plus className="h-4 w-4" /> Create Exam
            </Link>
          </Button>
        </div>
      </div>

      {/* Live KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Students" value={stats.total_students} icon={<Users className="h-5 w-5" />} accent="purple" />
        <StatCard label="Active Students" value={stats.active_students} icon={<UserCheck className="h-5 w-5" />} accent="green" />
        <StatCard label="Suspended / Banned" value={stats.suspended_students ?? 0} icon={<UserX className="h-5 w-5" />} accent="red" />
        <StatCard label="Instructors" value={stats.total_instructors} icon={<GraduationCap className="h-5 w-5" />} accent="blue" />
        <StatCard label="Programs" value={stats.total_programs ?? 0} icon={<BookOpen className="h-5 w-5" />} accent="purple" />
        <StatCard label="Courses" value={stats.total_courses} icon={<BookOpen className="h-5 w-5" />} accent="purple" />
        <StatCard label="Modules" value={stats.total_modules} icon={<Layers className="h-5 w-5" />} accent="blue" />
        <StatCard label="Question Bank" value={stats.total_questions ?? 0} icon={<FileText className="h-5 w-5" />} accent="blue" />
        <StatCard label="Practice Tests" value={stats.total_practice_tests ?? 0} icon={<ClipboardList className="h-5 w-5" />} accent="amber" />
        <StatCard label="Assignments" value={stats.total_assignments} icon={<ClipboardList className="h-5 w-5" />} accent="amber" />
        <StatCard label="Exams" value={stats.total_exams} icon={<FileText className="h-5 w-5" />} accent="purple" />
        <StatCard label="Upcoming Exams" value={stats.upcoming_exams ?? 0} icon={<FileText className="h-5 w-5" />} accent="blue" />
        <StatCard label="Pending Grading" value={stats.pending_grading ?? 0} icon={<ClipboardList className="h-5 w-5" />} accent="red" />
        <StatCard label="Total Submissions" value={stats.total_submissions} icon={<Activity className="h-5 w-5" />} accent="blue" />
        <StatCard label="Avg Student Score" value={formatPercentage(stats.avg_student_score)} icon={<Award className="h-5 w-5" />} accent="green" />
        <StatCard label="Completion Rate" value={formatPercentage(stats.overall_completion_rate)} icon={<UserCheck className="h-5 w-5" />} accent="green" />
        <StatCard label="Mentors" value={stats.total_mentors} icon={<Users className="h-5 w-5" />} accent="amber" />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <EnrollmentLineChart data={enrollmentTrend} />
        <ScoreBarChart
          title="Exam Performance"
          description="Average released percentage per examination"
          data={examChartData}
        />
      </div>

      {/* Bottom Panels */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-royal-100/80">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Top-Performing Students</CardTitle>
              <CardDescription>Ranked by immutable points ledger & tie-breakers</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/leaderboard">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {topStudents.length === 0 ? (
              <p className="text-sm text-muted-foreground">No ranked student records yet.</p>
            ) : (
              <div className="divide-y divide-border">
                {topStudents.map((s) => (
                  <div key={s.student_id} className="flex items-center justify-between py-2.5 text-sm">
                    <div className="flex items-center gap-3">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-elevated text-xs font-bold text-foreground">
                        {s.rank}
                      </span>
                      <UserAvatar src={s.avatar_url} name={s.full_name} size="xs" />
                      <span className="font-medium text-royal-950">{s.full_name}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Badge variant="success">{formatPercentage(s.avg_exam_percentage)}</Badge>
                      <span className="font-semibold text-royal-700">{s.total_points} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-royal-100/80">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Weak Areas Requiring Attention</CardTitle>
              <CardDescription>Topics below 60% accuracy (min. 3 attempts)</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin/weak-areas">Full report</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {weakAreas.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Not enough assessment data yet to flag weak areas.
              </p>
            ) : (
              <div className="space-y-3">
                {weakAreas.map((w) => (
                  <div key={w.topic} className="flex items-center justify-between rounded-md border border-destructive/20 bg-destructive/10 px-4 py-2.5 text-sm">
                    <span className="font-medium text-foreground">{w.topic}</span>
                    <Badge variant="destructive">{w.students} students need help</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
