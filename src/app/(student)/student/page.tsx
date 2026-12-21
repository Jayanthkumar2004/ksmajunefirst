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
  const pendingAssignments = Math.max(0, stats.total_assignments - stats.completed_assignments);
  const firstName = session.profile.full_name.split(" ")[0];

  // Build real trend points for the Learning Progress sparkline (oldest -> newest).
  const chronologicalScores = [...recentResults]
    .reverse()
    .map((r) => Math.max(0, Math.min(100, Number(r.percentage) || 0)));
  const trendValues =
    chronologicalScores.length >= 2
      ? chronologicalScores
      : chronologicalScores.length === 1
        ? [
            Math.max(0, (chronologicalScores[0] ?? 0) - 6),
            chronologicalScores[0] ?? 0,
            chronologicalScores[0] ?? 0,
          ]
        : [
            0,
            Math.max(0, stats.overall_progress * 0.4),
            Math.max(0, stats.overall_progress * 0.75),
            Math.max(0, Math.min(100, stats.overall_progress)),
          ];

  const chartW = 320;
  const chartH = 96;
  const padX = 10;
  const padTop = 18;
  const padBottom = 10;
  const maxVal = Math.max(100, ...trendValues);
  const stepX = trendValues.length > 1 ? (chartW - padX * 2) / (trendValues.length - 1) : 0;
  const chartPoints = trendValues.map((val, idx) => {
    const x = padX + stepX * idx;
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const y = padTop + (1 - ratio) * (chartH - padTop - padBottom);
    return { x, y, val };
  });
  const linePath = chartPoints
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const lastPt = chartPoints[chartPoints.length - 1] ?? { x: chartW - padX, y: chartH - padBottom, val: 0 };
  const firstPt = chartPoints[0] ?? { x: padX, y: chartH - padBottom, val: 0 };
  const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${chartH} L ${firstPt.x.toFixed(1)} ${chartH} Z`;
  const latestScoreLabel =
    recentResults.length > 0
      ? formatPercentage(recentResults[0]?.percentage ?? 0)
      : formatPercentage(stats.overall_progress);

  const assetCards = [
    {
      label: "Modules done",
      value:
        totalModules > 0
          ? `${stats.completed_modules}/${totalModules}`
          : String(stats.completed_modules),
      sub: `${stats.pending_modules} remaining`,
      href: "/student/courses",
      icon: CheckCircle2,
      cardClass:
        "bg-[#EFEAF9] border-[#E0D6F4] hover:border-[#C9B8EC] dark:bg-[#1D1926] dark:border-[#302842] dark:hover:border-[#493B66]",
      subClass: "text-[#6D569D] dark:text-[#BBA7E8]",
      iconBg: "bg-white text-[#6D569D] shadow-sm dark:bg-[#2A2338] dark:text-[#BBA7E8]",
    },
    {
      label: "Assignments",
      value: `${stats.completed_assignments}/${stats.total_assignments}`,
      sub: pendingAssignments > 0 ? `${pendingAssignments} pending` : "All caught up",
      href: "/student/assignments",
      icon: ClipboardList,
      cardClass:
        "bg-[#E7F4EC] border-[#D2E9DB] hover:border-[#B2D9C2] dark:bg-[#16221C] dark:border-[#253B30] dark:hover:border-[#385948]",
      subClass: "text-[#2E7D54] dark:text-[#86C9A4]",
      iconBg: "bg-white text-[#2E7D54] shadow-sm dark:bg-[#203229] dark:text-[#86C9A4]",
    },
    {
      label: "Avg exam score",
      value: formatPercentage(stats.avg_exam_score),
      sub: recentResults.length > 0 ? "Released" : "No results",
      href: "/student/results",
      icon: Award,
      cardClass:
        "bg-[#F9F2DE] border-[#EDE1BE] hover:border-[#DEC991] dark:bg-[#231F16] dark:border-[#3A3222] dark:hover:border-[#564A32]",
      subClass: "text-[#9A7120] dark:text-[#E5BE6C]",
      iconBg: "bg-white text-[#9A7120] shadow-sm dark:bg-[#312B1E] dark:text-[#E5BE6C]",
    },
  ];

  const quickChips = [
    { label: "Courses", value: String(stats.enrolled_courses), href: "/student/courses", active: false },
    { label: "Coding", value: String(stats.coding_problems_solved), href: "/student/coding", active: false },
    { label: "Streak", value: `${currentStreak}d`, href: "/student/practice", active: true },
    { label: "Points", value: String(stats.total_points), href: "/student/leaderboard", active: false },
  ];

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-hidden pb-2 sm:space-y-7">
      {/* 1. OVERVIEW HEADER */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h1 className="break-words font-heading text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Overview
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Welcome back, {firstName}. Track your curriculum progress, exams, and daily momentum.
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
          <Button className="flex-1 rounded-full sm:flex-initial" size="sm" asChild>
            <Link href="/student/courses">
              <BookOpen className="h-4 w-4" strokeWidth={1.85} />
              Continue Learning
            </Link>
          </Button>
          <Button variant="outline" className="flex-1 rounded-full sm:flex-initial" size="sm" asChild>
            <Link href="/student/practice">
              <ListChecks className="h-4 w-4" strokeWidth={1.85} />
              Practice
            </Link>
          </Button>
        </div>
      </div>

      {/* 2. TOP ROW — Learning Progress Sparkline Card + 3 Vertical Pastel Metric Cards */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:gap-6">
        {/* LEFT: Portfolio-style Learning Progress Card */}
        <div className="min-w-0 space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-semibold text-foreground sm:text-lg">
              Learning Progress
            </h2>
            <Link
              href="/student/courses"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              View courses
            </Link>
          </div>

          <div className="relative overflow-hidden rounded-3xl border border-[#DCE8F6] bg-[#EDF5FD] p-5 dark:border-[#243242] dark:bg-[#151D26] sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="font-heading text-3xl font-bold tracking-tight tabular-nums text-foreground sm:text-[34px]">
                  {formatPercentage(stats.overall_progress)}
                </div>
                <p className="text-xs text-muted-foreground">
                  Curriculum completed &middot; {stats.enrolled_courses} course(s)
                </p>
              </div>
              <div className="shrink-0 rounded-full bg-[#15181E] px-3 py-1.5 text-xs font-semibold tabular-nums text-white shadow-sm dark:bg-[#F3F4F6] dark:text-[#111318]">
                {recentResults.length > 0 ? `Latest ${latestScoreLabel}` : `${stats.total_points} pts`}
              </div>
            </div>

            {/* Clean Inline SVG Area Sparkline */}
            <div className="mt-3 -mx-2">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="h-24 w-full overflow-visible"
                preserveAspectRatio="none"
                role="img"
                aria-label="Exam score and learning progress trend"
              >
                <defs>
                  <linearGradient id="studentProgressGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5B9BD5" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#5B9BD5" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d={areaPath} fill="url(#studentProgressGrad)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#5B9BD5"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line
                  x1={lastPt.x}
                  y1={lastPt.y}
                  x2={lastPt.x}
                  y2={chartH}
                  stroke="#5B9BD5"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.55"
                />
                <circle
                  cx={lastPt.x}
                  cy={lastPt.y}
                  r="5.5"
                  fill="#5B9BD5"
                  fillOpacity="0.22"
                />
                <circle cx={lastPt.x} cy={lastPt.y} r="3" fill="#5B9BD5" />
              </svg>
            </div>

            {/* Bottom Stat Selector Pills (Courses / Coding / Streak / Points) */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 sm:gap-2">
              {quickChips.map((chip) => (
                <Link
                  key={chip.label}
                  href={chip.href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    chip.active
                      ? "bg-[#15181E] text-white shadow-sm dark:bg-[#F3F4F6] dark:text-[#111318]"
                      : "bg-white/70 text-foreground/80 hover:bg-white dark:bg-white/[0.06] dark:text-foreground/80 dark:hover:bg-white/[0.12]"
                  }`}
                >
                  <span className="opacity-75">{chip.label}</span>
                  <span className="font-semibold tabular-nums">{chip.value}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Your Assets-style 3 Vertical Pastel Metric Cards */}
        <div className="min-w-0 space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-base font-semibold text-foreground sm:text-lg">
              Your Progress
            </h2>
            <Link
              href="/student/results"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              View reports
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
            {assetCards.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`group flex min-h-[156px] flex-col justify-between rounded-3xl border p-5 transition-all hover:-translate-y-0.5 sm:min-h-[212px] ${item.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="font-heading text-2xl font-bold tracking-tight tabular-nums text-foreground">
                        {item.value}
                      </div>
                      <div className="text-xs font-medium text-muted-foreground">{item.label}</div>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-2">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${item.iconBg}`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.9} />
                    </div>
                    <span className={`truncate text-xs font-semibold ${item.subClass}`}>
                      {item.sub}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. BOTTOM ROW — Clean Market-style Activity Table + Bold Dark Streak/Rank Promo Card */}
      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* LEFT: Clean Table-Style Recent Results & Upcoming Exams */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Recent Results */}
          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-heading text-base font-semibold text-foreground sm:text-lg">
                  Recent Results
                </h2>
                {recentResults.length > 0 && (
                  <Badge variant="outline" className="rounded-full text-[11px] tabular-nums">
                    Avg {formatPercentage(stats.avg_exam_score)}
                  </Badge>
                )}
              </div>
              <Button variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs" asChild>
                <Link href="/student/results">All results</Link>
              </Button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {recentResults.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm font-medium text-foreground">No graded exam results yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Complete a published exam to see your scores and breakdown here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        <th className="px-4 py-3 sm:px-5">Assessment</th>
                        <th className="px-3 py-3 text-right">Score</th>
                        <th className="px-3 py-3 text-right">Accuracy</th>
                        <th className="px-4 py-3 text-right sm:px-5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {recentResults.map((r) => (
                        <tr key={r.id} className="transition-colors hover:bg-elevated/40">
                          <td className="px-4 py-3.5 sm:px-5">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15181E] text-white dark:bg-[#232832] dark:text-[#E5E7EB]">
                                <Award className="h-4 w-4" strokeWidth={1.9} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-semibold text-foreground">
                                  {r.exams?.title ?? "Exam"}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {formatDateTime(r.calculated_at)}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 text-right text-xs font-semibold tabular-nums text-foreground">
                            {r.marks_obtained}/{r.total_marks}
                          </td>
                          <td
                            className={`px-3 py-3.5 text-right text-xs font-semibold tabular-nums ${
                              r.passed
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {formatPercentage(r.percentage)}
                          </td>
                          <td className="px-4 py-3.5 text-right sm:px-5">
                            <Badge variant={r.passed ? "success" : "destructive"} className="rounded-full">
                              {r.passed ? "Passed" : "Review"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {/* Upcoming Examinations */}
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-base font-semibold text-foreground sm:text-lg">
                Upcoming Examinations
              </h2>
              <Button variant="outline" size="sm" className="h-8 rounded-full px-3 text-xs" asChild>
                <Link href="/student/exams">View all</Link>
              </Button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {upcomingExams.length === 0 ? (
                <div className="flex flex-col items-center justify-between gap-3 px-5 py-6 text-center sm:flex-row sm:text-left">
                  <div>
                    <p className="text-sm font-semibold text-foreground">No active exams right now</p>
                    <p className="text-xs text-muted-foreground">
                      Stay sharp with topic-wise drills in the Practice Center.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" className="shrink-0 rounded-full" asChild>
                    <Link href="/student/practice">Go to Practice Center</Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {upcomingExams.map((exam) => (
                    <div
                      key={exam.id}
                      className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15181E] text-white dark:bg-[#232832] dark:text-[#E5E7EB]">
                          <ClipboardList className="h-4 w-4" strokeWidth={1.9} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-foreground">
                            {exam.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {exam.duration_minutes} mins
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Award className="h-3 w-3" />
                              {exam.total_marks} marks
                            </span>
                          </div>
                        </div>
                      </div>
                      <Button size="sm" className="w-full shrink-0 rounded-full sm:w-auto" asChild>
                        <Link href={`/student/exams/${exam.id}`}>
                          Start Exam
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.85} />
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT: Featured Dark Card (Streak & Rank) + Live Sessions + Focus Areas */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          {/* Bold Dark Featured Card (mirrors Coinview Earn dark card) */}
          <div className="relative overflow-hidden rounded-3xl border border-[#242933] bg-[#14171D] p-6 text-white shadow-sm dark:border-[#2B323E] dark:bg-[#0D1014]">
            {/* Subtle geometric accent lines */}
            <svg
              aria-hidden="true"
              viewBox="0 0 180 120"
              className="pointer-events-none absolute -bottom-3 -right-4 h-32 w-44 opacity-25"
              fill="none"
            >
              <rect
                x="46"
                y="26"
                width="98"
                height="66"
                rx="10"
                transform="rotate(-14 95 59)"
                stroke="#94A3B8"
                strokeWidth="1.2"
              />
              <rect
                x="62"
                y="40"
                width="98"
                height="66"
                rx="10"
                transform="rotate(6 111 73)"
                stroke="#94A3B8"
                strokeWidth="1.2"
              />
            </svg>

            <div className="relative space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-lg font-bold leading-snug tracking-tight sm:text-xl">
                <Flame className="h-5 w-5 text-amber-400" strokeWidth={2.2} />
                <span>{currentStreak > 0 ? "Keep your" : "Build your"}</span>
                <span className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-2.5 py-0.5 text-sm font-semibold tabular-nums">
                  {currentStreak}d
                </span>
                <span>streak!</span>
              </div>

              <div className="space-y-1 text-xs leading-relaxed text-white/70">
                <p>
                  {computedStreak.activeToday
                    ? "You are active today. Keep the momentum going to climb the leaderboard."
                    : currentStreak > 0
                      ? "Complete 1 lesson, quiz, or coding task today to extend your streak."
                      : "Complete any lesson, quiz, or coding task to start your daily streak."}
                </p>
                <p className="pt-1 font-medium tabular-nums text-white/90">
                  Best: {longestStreak}d &middot;{" "}
                  {stats.leaderboard_rank ? `Rank #${stats.leaderboard_rank}` : "Unranked"} &middot;{" "}
                  {stats.total_points} pts
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  size="sm"
                  className="rounded-full bg-[#CFE4FA] px-5 font-semibold text-[#111827] hover:bg-[#BCD8F7]"
                  asChild
                >
                  <Link href="/student/leaderboard">
                    <Trophy className="h-3.5 w-3.5" strokeWidth={2.1} />
                    Leaderboard
                  </Link>
                </Button>
                <Link
                  href="/student/coding"
                  className="inline-flex items-center gap-1 text-xs font-medium text-white/80 transition-colors hover:text-white"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Coding ({stats.coding_problems_solved})
                </Link>
              </div>
            </div>
          </div>

          {/* Live Sessions */}
          <Card className="overflow-hidden rounded-2xl border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 pb-3">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Video className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Live Sessions</span>
                </CardTitle>
                <CardDescription className="text-[11px]">Upcoming cohort classes</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="h-7 shrink-0 rounded-full px-2.5 text-xs" asChild>
                <Link href="/student/meetings">View all</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {meetings.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No upcoming live sessions scheduled.
                </p>
              ) : (
                meetings.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-col gap-2.5 px-4 py-3.5 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-elevated/60 text-primary">
                        <Calendar className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="break-words text-xs font-semibold leading-snug text-foreground">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTime(m.scheduled_start)}
                        </div>
                        {m.status === "live" && (
                          <Badge variant="success" className="mt-1 rounded-full text-[10px]">
                            Live Now
                          </Badge>
                        )}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="h-8 w-full shrink-0 rounded-full text-xs sm:w-auto" asChild>
                      <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                        Join
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Focus Areas */}
          <Card className="overflow-hidden rounded-2xl border-border">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-4 pb-3">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Target className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
                  <span className="truncate">Focus Areas</span>
                </CardTitle>
                <CardDescription className="text-[11px]">Below 60% accuracy</CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="h-7 shrink-0 rounded-full px-2.5 text-xs" asChild>
                <Link href="/student/practice">Practice</Link>
              </Button>
            </CardHeader>
            <CardContent className="p-4">
              {weakTopics.length === 0 ? (
                <div className="space-y-2.5 rounded-xl border border-dashed border-border bg-elevated/30 p-3.5 text-center">
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Complete a quiz or coding drill to uncover your focus topics.
                  </p>
                  <Button size="sm" variant="outline" className="h-8 w-full rounded-full text-xs sm:w-auto" asChild>
                    <Link href="/student/practice">
                      Start Practice Sprint
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {weakTopics.map((w) => (
                    <div key={`${w.subject}-${w.topic}`} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-foreground">{w.topic}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {w.subject} &middot; {w.total_attempts} attempts
                          </div>
                        </div>
                        <Badge variant="warning" className="shrink-0 rounded-full tabular-nums">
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
