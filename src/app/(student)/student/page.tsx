import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Code2,
  Flame,
  Target,
  Trophy,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/dashboard/stat-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatDateTime, formatPercentage } from "@/lib/utils";
import type { StudentDashboardStats } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [statsRes, examsRes, meetingsRes, resultsRes, weakRes] = await Promise.all([
    supabase.rpc("get_student_dashboard_stats"),
    supabase
      .from("exams")
      .select("id, title, duration_minutes, total_marks, start_time, end_time")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(4),
    supabase
      .from("meetings")
      .select("id, title, scheduled_start, meeting_url, status")
      .in("status", ["scheduled", "live"])
      .gte("scheduled_end", new Date().toISOString())
      .order("scheduled_start", { ascending: true })
      .limit(4),
    supabase
      .from("exam_results")
      .select("id, percentage, marks_obtained, total_marks, passed, calculated_at, exams(title)")
      .eq("student_id", session.userId)
      .eq("is_released", true)
      .order("calculated_at", { ascending: false })
      .limit(4),
    supabase
      .from("student_topic_performance")
      .select("topic, subject, accuracy_percent, total_attempts")
      .eq("student_id", session.userId)
      .gte("total_attempts", 3)
      .lt("accuracy_percent", 60)
      .order("accuracy_percent", { ascending: true })
      .limit(4),
  ]);

  const stats: StudentDashboardStats = (statsRes.data as StudentDashboardStats | null) ?? {
    enrolled_courses: 0,
    completed_modules: 0,
    pending_modules: 0,
    overall_progress: 0,
    total_assignments: 0,
    completed_assignments: 0,
    avg_exam_score: 0,
    coding_problems_solved: 0,
    current_streak: 0,
    longest_streak: 0,
    total_points: 0,
    leaderboard_rank: null,
  };

  const upcomingExams = (examsRes.data ?? []) as Array<{
    id: string;
    title: string;
    duration_minutes: number;
    total_marks: number;
  }>;
  const meetings = (meetingsRes.data ?? []) as Array<{
    id: string;
    title: string;
    scheduled_start: string;
    meeting_url: string;
    status: string;
  }>;
  const recentResults = (resultsRes.data ?? []) as unknown as Array<{
    id: string;
    percentage: number;
    marks_obtained: number;
    total_marks: number;
    passed: boolean;
    exams: { title: string } | null;
  }>;
  const weakTopics = (weakRes.data ?? []) as Array<{
    topic: string;
    subject: string;
    accuracy_percent: number;
    total_attempts: number;
  }>;

  return (
    <div className="space-y-6">
      {/* Header & Primary Focus: Continue Learning + Progress */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 md:flex-row md:items-end">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
            Welcome back, {session.profile.full_name.split(" ")[0]}
          </h1>
          <p className="text-sm text-muted-foreground">
            Focus on your active modules, upcoming tests, and daily practice goals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
            <Flame className="h-3.5 w-3.5 text-warning" strokeWidth={2} />
            <span className="font-medium text-foreground tabular-nums">{stats.current_streak}d streak</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
            <Trophy className="h-3.5 w-3.5 text-primary" strokeWidth={2} />
            <span className="font-medium text-foreground tabular-nums">
              {stats.leaderboard_rank ? `Rank #${stats.leaderboard_rank}` : "Unranked"} · {stats.total_points} pts
            </span>
          </div>
          <Button size="sm" asChild>
            <Link href="/student/courses">
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} /> Continue Learning
            </Link>
          </Button>
        </div>
      </div>

      {/* Overall Learning Progress Strip */}
      <Card>
        <CardContent className="p-5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-foreground">Overall Curriculum Progress</span>
            <span className="font-semibold text-primary tabular-nums">
              {formatPercentage(stats.overall_progress)}
            </span>
          </div>
          <Progress value={stats.overall_progress} className="mt-2.5" />
          <p className="mt-2 text-[11px] text-muted-foreground">
            {stats.enrolled_courses} enrolled course(s) · {stats.completed_modules} modules completed · {stats.pending_modules} remaining
          </p>
        </CardContent>
      </Card>

      {/* Compact Metric Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Completed Modules"
          value={stats.completed_modules}
          subtext={`${stats.pending_modules} pending`}
          icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}
          accent="green"
        />
        <StatCard
          label="Assignments"
          value={`${stats.completed_assignments}/${stats.total_assignments}`}
          icon={<ClipboardList className="h-4 w-4" strokeWidth={1.75} />}
          accent="purple"
        />
        <StatCard
          label="Avg Exam Score"
          value={formatPercentage(stats.avg_exam_score)}
          icon={<Award className="h-4 w-4" strokeWidth={1.75} />}
          accent="blue"
        />
        <StatCard
          label="Coding Solved"
          value={stats.coding_problems_solved}
          icon={<Code2 className="h-4 w-4" strokeWidth={1.75} />}
          accent="amber"
        />
      </div>

      {/* Balanced 2-Column Workspace */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
            <div>
              <CardTitle>Upcoming Examinations</CardTitle>
              <CardDescription>Server-timed assessments ready to attempt</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/exams">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {upcomingExams.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">No active exams right now.</p>
            ) : (
              upcomingExams.map((exam) => (
                <div key={exam.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-elevated/40">
                  <div>
                    <div className="text-sm font-medium text-foreground">{exam.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {exam.duration_minutes} mins · {exam.total_marks} marks
                    </div>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/student/exams/${exam.id}`}>
                      Start <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </Link>
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
            <div>
              <CardTitle>Scheduled Sessions</CardTitle>
              <CardDescription>Mentor office hours & live lectures</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/meetings">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {meetings.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">No upcoming live sessions.</p>
            ) : (
              meetings.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-5 py-3.5 hover:bg-elevated/40">
                  <div className="flex items-start gap-3">
                    <Calendar className="mt-0.5 h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
                    <div>
                      <div className="text-sm font-medium text-foreground">{m.title}</div>
                      <div className="text-xs text-muted-foreground">{formatDateTime(m.scheduled_start)}</div>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">Join</a>
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
            <CardTitle>Recent Results</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/results">All results</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {recentResults.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">Complete an exam to see your results here.</p>
            ) : (
              recentResults.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-5 py-3.5 text-sm">
                  <span className="font-medium text-foreground">{r.exams?.title ?? "Exam"}</span>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {r.marks_obtained}/{r.total_marks}
                    </span>
                    <Badge variant={r.passed ? "success" : "destructive"}>
                      {formatPercentage(r.percentage)}
                    </Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-4 w-4 text-muted-foreground" strokeWidth={1.75} />
                Recommended Practice
              </CardTitle>
              <CardDescription>Topics below 60% accuracy (min. 3 attempts)</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/student/practice">Practice</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {weakTopics.length === 0 ? (
              <p className="p-5 text-xs text-muted-foreground">
                Not enough data yet. Complete a practice sprint to surface personalized focus areas.
              </p>
            ) : (
              weakTopics.map((w) => (
                <div key={`${w.subject}-${w.topic}`} className="flex items-center justify-between px-5 py-3.5 text-sm">
                  <div>
                    <div className="font-medium text-foreground">{w.topic}</div>
                    <div className="text-xs text-muted-foreground">{w.subject} · {w.total_attempts} attempts</div>
                  </div>
                  <Badge variant="warning">{formatPercentage(w.accuracy_percent)}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
