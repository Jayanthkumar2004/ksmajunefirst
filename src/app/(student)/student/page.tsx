import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Code2,
  ExternalLink,
  Flame,
  ListChecks,
  Target,
  Trophy,
  Video,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatDateTime, formatPercentage } from "@/lib/utils";
import type { StudentDashboardStats } from "@/types/domain";

export const dynamic = "force-dynamic";

const IST_DAY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toIstDayKey(input: string | Date | null | undefined): string | null {
  if (!input) return null;
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return null;
  return IST_DAY_FMT.format(d);
}

function addUtcDays(dayKey: string, delta: number): string {
  const parts = dayKey.split("-");
  const y = Number(parts[0] ?? 1970);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function computeDailyStreaks(timestamps: Array<string | null | undefined>): {
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
} {
  const daySet = new Set<string>();
  for (const ts of timestamps) {
    const key = toIstDayKey(ts);
    if (key) daySet.add(key);
  }
  if (daySet.size === 0) {
    return { currentStreak: 0, longestStreak: 0, activeToday: false };
  }

  const todayKey = toIstDayKey(new Date())!;
  const yesterdayKey = addUtcDays(todayKey, -1);
  const activeToday = daySet.has(todayKey);

  // Count consecutive active IST days ending today (or yesterday if not active yet today).
  let currentStreak = 0;
  let cursor = activeToday ? todayKey : daySet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && daySet.has(cursor)) {
    currentStreak += 1;
    cursor = addUtcDays(cursor, -1);
  }

  // Compute longest historical consecutive run.
  const sortedDays = Array.from(daySet).sort();
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedDays.length; i++) {
    const prev = sortedDays[i - 1];
    const curr = sortedDays[i];
    if (prev && curr && curr === addUtcDays(prev, 1)) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  return { currentStreak, longestStreak, activeToday };
}

export default async function StudentDashboardPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [
    statsRes,
    examsRes,
    meetingsRes,
    resultsRes,
    weakRes,
    examActsRes,
    practiceActsRes,
    codingActsRes,
    assignActsRes,
    lessonActsRes,
  ] = await Promise.all([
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
    supabase
      .from("exam_attempts")
      .select("started_at, submitted_at")
      .eq("student_id", session.userId)
      .order("started_at", { ascending: false })
      .limit(200),
    supabase
      .from("practice_attempts")
      .select("started_at, completed_at")
      .eq("student_id", session.userId)
      .order("started_at", { ascending: false })
      .limit(200),
    supabase
      .from("coding_submissions")
      .select("submitted_at")
      .eq("student_id", session.userId)
      .order("submitted_at", { ascending: false })
      .limit(200),
    supabase
      .from("assignment_submissions")
      .select("submitted_at")
      .eq("student_id", session.userId)
      .order("submitted_at", { ascending: false })
      .limit(200),
    supabase
      .from("lesson_progress")
      .select("updated_at, completed_at")
      .eq("student_id", session.userId)
      .order("updated_at", { ascending: false })
      .limit(200),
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

  // Compute accurate real-time daily streaks across all student learning activity in IST.
  const activityTimestamps: Array<string | null | undefined> = [];
  for (const r of (examActsRes.data ?? []) as Array<{ started_at: string; submitted_at: string | null }>) {
    activityTimestamps.push(r.started_at, r.submitted_at);
  }
  for (const r of (practiceActsRes.data ?? []) as Array<{ started_at: string; completed_at: string | null }>) {
    activityTimestamps.push(r.started_at, r.completed_at);
  }
  for (const r of (codingActsRes.data ?? []) as Array<{ submitted_at: string }>) {
    activityTimestamps.push(r.submitted_at);
  }
  for (const r of (assignActsRes.data ?? []) as Array<{ submitted_at: string }>) {
    activityTimestamps.push(r.submitted_at);
  }
  for (const r of (lessonActsRes.data ?? []) as Array<{ updated_at: string; completed_at: string | null }>) {
    activityTimestamps.push(r.updated_at, r.completed_at);
  }

  const computedStreak = computeDailyStreaks(activityTimestamps);
  const currentStreak =
    activityTimestamps.length > 0 ? computedStreak.currentStreak : stats.current_streak;
  const longestStreak = Math.max(computedStreak.longestStreak, stats.longest_streak, currentStreak);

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
    calculated_at: string;
    exams: { title: string } | null;
  }>;
  const weakTopics = (weakRes.data ?? []) as Array<{
    topic: string;
    subject: string;
    accuracy_percent: number;
    total_attempts: number;
  }>;

  const totalModules = stats.completed_modules + stats.pending_modules;
  const firstName = session.profile.full_name.split(" ")[0];

  const kpiCards = [
    {
      label: "Modules Done",
      value:
        totalModules > 0
          ? `${stats.completed_modules}/${totalModules}`
          : String(stats.completed_modules),
      hint: `${stats.pending_modules} remaining`,
      href: "/student/courses",
      icon: CheckCircle2,
      iconClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Assignments",
      value: `${stats.completed_assignments}/${stats.total_assignments}`,
      hint:
        stats.total_assignments > stats.completed_assignments
          ? `${stats.total_assignments - stats.completed_assignments} pending`
          : "All caught up",
      href: "/student/assignments",
      icon: ClipboardList,
      iconClass: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
    {
      label: "Avg Exam Score",
      value: formatPercentage(stats.avg_exam_score),
      hint: recentResults.length > 0 ? "Released results" : "No results yet",
      href: "/student/results",
      icon: Award,
      iconClass: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    },
    {
      label: "Coding Solved",
      value: String(stats.coding_problems_solved),
      hint: "Coding Lab",
      href: "/student/coding",
      icon: Code2,
      iconClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
  ];

  return (
    <div className="min-w-0 w-full space-y-5 overflow-x-hidden sm:space-y-6">
      {/* 1. OVERVIEW HERO — Greeting, Progress & Highlights */}
      <Card className="overflow-hidden border-border shadow-sm">
        <div className="grid gap-5 p-4 sm:gap-6 sm:p-6 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 space-y-4 lg:col-span-8">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary sm:text-xs">
                Student Dashboard
              </p>
              <h1 className="break-words font-heading text-xl font-bold tracking-tight text-foreground sm:text-3xl">
                Welcome back, {firstName}
              </h1>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Track your progress, join upcoming classes, and stay on top of exams and practice.
              </p>
            </div>

            <div className="max-w-xl space-y-2 rounded-lg border border-border/80 bg-elevated/40 p-3 sm:p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">Overall Curriculum Progress</span>
                <span className="shrink-0 font-bold tabular-nums text-primary">
                  {formatPercentage(stats.overall_progress)}
                </span>
              </div>
              <Progress value={stats.overall_progress} className="h-2.5" />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                <span>{stats.enrolled_courses} course(s)</span>
                <span>&middot;</span>
                <span>{stats.completed_modules} completed</span>
                <span>&middot;</span>
                <span>{stats.pending_modules} remaining</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
              <Button className="w-full sm:w-auto" asChild>
                <Link href="/student/courses">
                  <BookOpen className="h-4 w-4" strokeWidth={1.85} />
                  Continue Learning
                </Link>
              </Button>
              <Button variant="outline" className="w-full sm:w-auto" asChild>
                <Link href="/student/practice">
                  <ListChecks className="h-4 w-4" strokeWidth={1.85} />
                  Practice Center
                </Link>
              </Button>
            </div>
          </div>

          {/* Right Highlight Tiles: Streak & Leaderboard */}
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3.5 sm:p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Flame className="h-5 w-5" strokeWidth={2} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Study Streak
                </div>
                <div className="font-heading text-lg font-bold tabular-nums text-foreground">
                  {currentStreak} {currentStreak === 1 ? "day" : "days"}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  Best: {longestStreak}d
                  {computedStreak.activeToday
                    ? " · Active today"
                    : currentStreak > 0
                      ? " · Complete 1 task today"
                      : ""}
                </div>
              </div>
            </div>

            <Link
              href="/student/leaderboard"
              className="group flex min-w-0 items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] p-3.5 transition-colors hover:bg-primary/[0.11] sm:p-4"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Trophy className="h-5 w-5" strokeWidth={2} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Leaderboard
                </div>
                <div className="font-heading text-lg font-bold tabular-nums text-foreground">
                  {stats.leaderboard_rank ? `Rank #${stats.leaderboard_rank}` : "Unranked"}
                </div>
                <div className="text-[11px] tabular-nums text-muted-foreground">
                  {stats.total_points} points
                </div>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          </div>
        </div>
      </Card>

      {/* 2. KEY METRICS — 2x2 on mobile, 4-across on desktop */}
      <div className="grid grid-cols-2 gap-3 sm:gap-3.5 lg:grid-cols-4">
        {kpiCards.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.label} href={item.href} className="group block min-w-0">
              <Card className="h-full border-border transition-colors hover:border-primary/40 hover:bg-elevated/30">
                <CardContent className="flex items-start justify-between gap-2 p-3.5 sm:gap-3 sm:p-4">
                  <div className="min-w-0 space-y-0.5 sm:space-y-1">
                    <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">
                      {item.label}
                    </p>
                    <p className="font-heading text-xl font-bold tabular-nums text-foreground sm:text-2xl">
                      {item.value}
                    </p>
                    <p className="truncate text-[10px] text-muted-foreground sm:text-[11px]">
                      {item.hint}
                    </p>
                  </div>
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${item.iconClass}`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* 3. MAIN WORKSPACE — Stacked cleanly on mobile, asymmetric 7/5 split on desktop */}
      <div className="grid min-w-0 gap-5 sm:gap-6 lg:grid-cols-12">
        {/* LEFT: Exams & Recent Results */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-7">
          <Card className="overflow-hidden border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 sm:p-6 sm:pb-4">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <ClipboardList className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Upcoming Examinations</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Server-timed tests ready for you to attempt
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0" asChild>
                <Link href="/student/exams">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {upcomingExams.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center sm:px-5 sm:py-10">
                  <p className="text-sm font-medium text-foreground">No active exams right now</p>
                  <p className="text-xs text-muted-foreground">
                    Practice your skills in the meantime with topic drills.
                  </p>
                  <Button size="sm" variant="outline" className="mt-1" asChild>
                    <Link href="/student/practice">Go to Practice Center</Link>
                  </Button>
                </div>
              ) : (
                upcomingExams.map((exam) => (
                  <div
                    key={exam.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="break-words text-sm font-semibold text-foreground">
                        {exam.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {exam.duration_minutes} mins
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Award className="h-3.5 w-3.5" />
                          {exam.total_marks} marks
                        </span>
                      </div>
                    </div>
                    <Button size="sm" className="w-full shrink-0 sm:w-auto" asChild>
                      <Link href={`/student/exams/${exam.id}`}>
                        Start Exam
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </Link>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 sm:p-6 sm:pb-4">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <Award className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Recent Results</span>
                </CardTitle>
                <CardDescription className="text-xs">Your latest graded exam attempts</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0" asChild>
                <Link href="/student/results">All results</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {recentResults.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground sm:px-5">
                  Complete an exam to see your scores and breakdown here.
                </p>
              ) : (
                recentResults.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:flex-nowrap sm:gap-3 sm:px-5 sm:py-3.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="break-words text-sm font-medium text-foreground">
                        {r.exams?.title ?? "Exam"}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatDateTime(r.calculated_at)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        {r.marks_obtained}/{r.total_marks}
                      </span>
                      <Badge variant={r.passed ? "success" : "destructive"} className="tabular-nums">
                        {formatPercentage(r.percentage)}
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT: Live Meetings & Focus Areas */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-5">
          <Card className="overflow-hidden border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 sm:p-6 sm:pb-4">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <Video className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Live Sessions</span>
                </CardTitle>
                <CardDescription className="text-xs">Upcoming mentor &amp; cohort classes</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0" asChild>
                <Link href="/student/meetings">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {meetings.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground sm:px-5">
                  No upcoming live sessions scheduled.
                </p>
              ) : (
                meetings.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-start sm:justify-between sm:px-5 sm:py-4"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-elevated/60 text-primary">
                        <Calendar className="h-4 w-4" strokeWidth={1.9} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="break-words text-sm font-semibold leading-snug text-foreground">
                          {m.title}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatDateTime(m.scheduled_start)}
                        </div>
                        {m.status === "live" && (
                          <Badge variant="success" className="mt-1">
                            Live Now
                          </Badge>
                        )}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="w-full shrink-0 sm:w-auto" asChild>
                      <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                        Join
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 sm:p-6 sm:pb-4">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                  <Target className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Focus Areas</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Topics below 60% accuracy (min. 3 attempts)
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0" asChild>
                <Link href="/student/practice">Practice</Link>
              </Button>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              {weakTopics.length === 0 ? (
                <div className="space-y-3 rounded-lg border border-dashed border-border bg-elevated/30 p-4 text-center">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Not enough practice data yet. Complete a quick quiz or coding drill to uncover your focus topics.
                  </p>
                  <Button size="sm" variant="outline" className="w-full sm:w-auto" asChild>
                    <Link href="/student/practice">
                      Start Practice Sprint
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {weakTopics.map((w) => (
                    <div key={`${w.subject}-${w.topic}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground">{w.topic}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {w.subject} &middot; {w.total_attempts} attempts
                          </div>
                        </div>
                        <Badge variant="warning" className="shrink-0 tabular-nums">
                          {formatPercentage(w.accuracy_percent)}
                        </Badge>
                      </div>
                      <Progress value={w.accuracy_percent} className="h-1.5" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
