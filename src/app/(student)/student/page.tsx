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
  const chartH = 92;
  const padX = 6;
  const padTop = 14;
  const padBottom = 10;
  const maxVal = Math.max(100, ...trendValues);
  const stepX = trendValues.length > 1 ? (chartW - padX * 2) / (trendValues.length - 1) : 0;
  const chartPoints = trendValues.map((val, idx) => {
    const x = padX + stepX * idx;
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const y = padTop + (1 - ratio) * (chartH - padTop - padBottom);
    return { x, y, val };
  });

  // Build a smooth cubic-bezier curve through the real data points.
  let linePath = "";
  for (let i = 0; i < chartPoints.length; i++) {
    const curr = chartPoints[i]!;
    if (i === 0) {
      linePath = `M ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    } else {
      const prev = chartPoints[i - 1]!;
      const cpX = (prev.x + curr.x) / 2;
      linePath += ` C ${cpX.toFixed(1)} ${prev.y.toFixed(1)}, ${cpX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
  }

  const lastPt = chartPoints[chartPoints.length - 1] ?? {
    x: chartW - padX,
    y: chartH - padBottom,
    val: 0,
  };
  const firstPt = chartPoints[0] ?? { x: padX, y: chartH - padBottom, val: 0 };
  const areaPath = `${linePath} L ${lastPt.x.toFixed(1)} ${chartH} L ${firstPt.x.toFixed(1)} ${chartH} Z`;
  const lastXPct = (lastPt.x / chartW) * 100;
  const lastYPct = (lastPt.y / chartH) * 100;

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
      mobileSpan: "",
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
      mobileSpan: "",
      cardClass:
        "bg-[#E7F4EC] border-[#D2E9DB] hover:border-[#B2D9C2] dark:bg-[#16221C] dark:border-[#253B30] dark:hover:border-[#385948]",
      subClass: "text-[#2E7D54] dark:text-[#86C9A4]",
      iconBg: "bg-white text-[#2E7D54] shadow-sm dark:bg-[#203229] dark:text-[#86C9A4]",
    },
    {
      label: "Avg exam score",
      value: formatPercentage(stats.avg_exam_score),
      sub: recentResults.length > 0 ? "Released results" : "No results yet",
      href: "/student/results",
      icon: Award,
      mobileSpan: "col-span-2 sm:col-span-1",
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
    <div className="min-w-0 w-full space-y-5 overflow-x-hidden pb-3 sm:space-y-6 lg:space-y-7">
      {/* 1. OVERVIEW HEADER */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h1 className="break-words font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl lg:text-3xl">
            Overview
          </h1>
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Welcome back, {firstName}. Track your progress, upcoming classes, and daily momentum.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0">
          <Button className="h-9 whitespace-nowrap rounded-full px-3 text-xs sm:px-4 sm:text-sm" size="sm" asChild>
            <Link href="/student/courses">
              <BookOpen className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={1.85} />
              <span className="sm:hidden">My Courses</span>
              <span className="hidden sm:inline">Continue Learning</span>
            </Link>
          </Button>
          <Button
            variant="outline"
            className="h-9 whitespace-nowrap rounded-full px-3 text-xs sm:px-4 sm:text-sm"
            size="sm"
            asChild
          >
            <Link href="/student/practice">
              <ListChecks className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={1.85} />
              Practice
            </Link>
          </Button>
        </div>
      </div>

      {/* 2. TOP ROW — Learning Progress Sparkline Card + 3 Pastel Metric Cards */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:items-stretch lg:gap-6">
        {/* LEFT: Portfolio-style Learning Progress Card */}
        <div className="flex min-w-0 flex-col space-y-2.5 sm:space-y-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-semibold text-foreground sm:text-base lg:text-lg">
              Learning Progress
            </h2>
            <Link
              href="/student/courses"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              View courses
            </Link>
          </div>

          <div className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE8F6] bg-[#EDF5FD] p-4 dark:border-[#243242] dark:bg-[#151D26] sm:rounded-3xl sm:p-5 lg:p-6">
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-0.5 sm:space-y-1">
                <div className="font-heading text-[28px] font-bold leading-none tracking-tight tabular-nums text-foreground sm:text-[32px] lg:text-[34px]">
                  {formatPercentage(stats.overall_progress)}
                </div>
                <p className="text-[11px] text-muted-foreground sm:text-xs">
                  Curriculum completed &middot; {stats.enrolled_courses} course(s)
                </p>
              </div>
              <div className="shrink-0 whitespace-nowrap rounded-full bg-[#15181E] px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white shadow-sm dark:bg-[#F3F4F6] dark:text-[#111318] sm:px-3 sm:py-1.5 sm:text-xs">
                {recentResults.length > 0 ? `Latest ${latestScoreLabel}` : `${stats.total_points} pts`}
              </div>
            </div>

            {/* Clean Smooth SVG Area Sparkline + Perfectly Round HTML Dot Marker */}
            <div className="relative mt-4 h-20 w-full sm:h-24">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="h-full w-full overflow-visible"
                preserveAspectRatio="none"
                role="img"
                aria-label="Exam score and learning progress trend"
              >
                <defs>
                  <linearGradient id="studentProgressGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4F93D2" stopOpacity="0.26" />
                    <stop offset="100%" stopColor="#4F93D2" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                <line
                  x1={padX}
                  y1={padTop}
                  x2={chartW - padX}
                  y2={padTop}
                  stroke="#64748B"
                  strokeOpacity="0.14"
                  strokeDasharray="3 4"
                />
                <line
                  x1={padX}
                  y1={padTop + (chartH - padTop - padBottom) / 2}
                  x2={chartW - padX}
                  y2={padTop + (chartH - padTop - padBottom) / 2}
                  stroke="#64748B"
                  strokeOpacity="0.14"
                  strokeDasharray="3 4"
                />
                <path d={areaPath} fill="url(#studentProgressGrad)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#4F93D2"
                  strokeWidth="2.25"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line
                  x1={lastPt.x}
                  y1={lastPt.y}
                  x2={lastPt.x}
                  y2={chartH}
                  stroke="#4F93D2"
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="3 3"
                  opacity="0.55"
                />
              </svg>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#4F93D2]/25"
                style={{ left: `${lastXPct}%`, top: `${lastYPct}%` }}
              >
                <span className="h-2 w-2 rounded-full bg-[#4F93D2] ring-2 ring-[#EDF5FD] dark:ring-[#151D26]" />
              </span>
            </div>

            {/* Bottom Stat Pills: balanced 2x2 grid on mobile, inline flex on tablet/desktop */}
            <div className="mt-3.5 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              {quickChips.map((chip) => (
                <Link
                  key={chip.label}
                  href={chip.href}
                  className={`inline-flex items-center justify-between gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-colors sm:justify-start sm:py-1 ${
                    chip.active
                      ? "bg-[#15181E] text-white shadow-sm dark:bg-[#F3F4F6] dark:text-[#111318]"
                      : "bg-white/75 text-foreground/80 hover:bg-white dark:bg-white/[0.06] dark:text-foreground/80 dark:hover:bg-white/[0.12]"
                  }`}
                >
                  <span className="opacity-75">{chip.label}</span>
                  <span className="font-semibold tabular-nums">{chip.value}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: 3 Pastel Metric Cards (compact 2+1 grid on mobile, 3 tall columns on desktop) */}
        <div className="flex min-w-0 flex-col space-y-2.5 sm:space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-heading text-sm font-semibold text-foreground sm:text-base lg:text-lg">
              Your Progress
            </h2>
            <Link
              href="/student/results"
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              View reports
            </Link>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
            {assetCards.map((item, idx) => {
              const Icon = item.icon;
              const isWideMobile = idx === 2;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`group flex min-w-0 rounded-2xl border p-3.5 transition-all hover:-translate-y-0.5 sm:min-h-[212px] sm:flex-col sm:justify-between sm:rounded-3xl sm:p-5 ${item.mobileSpan} ${
                    isWideMobile
                      ? "flex-row items-center justify-between gap-3"
                      : "min-h-[118px] flex-col justify-between"
                  } ${item.cardClass}`}
                >
                  <div className="flex min-w-0 items-start justify-between gap-2 sm:w-full">
                    <div className="min-w-0 space-y-0.5 sm:space-y-1">
                      <div className="font-heading text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl lg:text-[26px]">
                        {item.value}
                      </div>
                      <div className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">
                        {item.label}
                      </div>
                    </div>
                    <ArrowRight
                      className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground ${
                        isWideMobile ? "hidden sm:block" : ""
                      }`}
                    />
                  </div>

                  <div
                    className={`flex items-center gap-2 sm:mt-6 sm:w-full sm:justify-between ${
                      isWideMobile ? "shrink-0 flex-row-reverse sm:flex-row" : "mt-3 justify-between"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 sm:rounded-2xl ${item.iconBg}`}
                    >
                      <Icon className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={1.9} />
                    </div>
                    <span className={`truncate text-[11px] font-semibold sm:text-xs ${item.subClass}`}>
                      {item.sub}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. BOTTOM WORKSPACE — Optimized action-first order on mobile, exact Reference 2 split on desktop */}
      <div className="flex min-w-0 flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6">
        {/* LEFT COLUMN (desktop): Recent Results + Upcoming Examinations */}
        <div className="contents lg:col-span-8 lg:block lg:space-y-6">
          {/* Recent Results */}
          <section className="order-4 min-w-0 space-y-2.5 sm:space-y-3 lg:order-none">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="font-heading text-sm font-semibold text-foreground sm:text-base lg:text-lg">
                  Recent Results
                </h2>
                {recentResults.length > 0 && (
                  <Badge variant="outline" className="hidden rounded-full text-[11px] tabular-nums sm:inline-flex">
                    Avg {formatPercentage(stats.avg_exam_score)}
                  </Badge>
                )}
              </div>
              <Button variant="outline" size="sm" className="h-7 shrink-0 rounded-full px-3 text-xs sm:h-8" asChild>
                <Link href="/student/results">All results</Link>
              </Button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {recentResults.length === 0 ? (
                <div className="px-4 py-7 text-center sm:px-5 sm:py-8">
                  <p className="text-sm font-medium text-foreground">No graded exam results yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Complete a published exam to see your scores and breakdown here.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile zero-scroll stacked list */}
                  <div className="divide-y divide-border/70 sm:hidden">
                    {recentResults.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#15181E] text-white dark:bg-[#232832] dark:text-[#E5E7EB]">
                            <Award className="h-3.5 w-3.5" strokeWidth={1.9} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-foreground">
                              {r.exams?.title ?? "Exam"}
                            </div>
                            <div className="truncate text-[10px] text-muted-foreground">
                              {formatDateTime(r.calculated_at)}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <div className="flex items-center gap-1.5 text-xs tabular-nums">
                            <span className="font-medium text-muted-foreground">
                              {r.marks_obtained}/{r.total_marks}
                            </span>
                            <span
                              className={`font-semibold ${
                                r.passed
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {formatPercentage(r.percentage)}
                            </span>
                          </div>
                          <Badge
                            variant={r.passed ? "success" : "destructive"}
                            className="rounded-full px-2 py-0 text-[10px]"
                          >
                            {r.passed ? "Passed" : "Review"}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tablet & desktop crisp table */}
                  <div className="hidden sm:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          <th className="px-5 py-3">Assessment</th>
                          <th className="px-3 py-3 text-right">Score</th>
                          <th className="px-3 py-3 text-right">Accuracy</th>
                          <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {recentResults.map((r) => (
                          <tr key={r.id} className="transition-colors hover:bg-elevated/40">
                            <td className="max-w-0 px-5 py-3.5">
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
                            <td className="whitespace-nowrap px-3 py-3.5 text-right text-xs font-semibold tabular-nums text-foreground">
                              {r.marks_obtained}/{r.total_marks}
                            </td>
                            <td
                              className={`whitespace-nowrap px-3 py-3.5 text-right text-xs font-semibold tabular-nums ${
                                r.passed
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {formatPercentage(r.percentage)}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right">
                              <Badge variant={r.passed ? "success" : "destructive"} className="rounded-full">
                                {r.passed ? "Passed" : "Review"}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Upcoming Examinations */}
          <section className="order-3 min-w-0 space-y-2.5 sm:space-y-3 lg:order-none">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-sm font-semibold text-foreground sm:text-base lg:text-lg">
                Upcoming Examinations
              </h2>
              <Button variant="outline" size="sm" className="h-7 shrink-0 rounded-full px-3 text-xs sm:h-8" asChild>
                <Link href="/student/exams">View all</Link>
              </Button>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              {upcomingExams.length === 0 ? (
                <div className="flex flex-col items-center justify-between gap-3 px-4 py-5 text-center sm:flex-row sm:px-5 sm:py-6 sm:text-left">
                  <div>
                    <p className="text-sm font-semibold text-foreground">No active exams right now</p>
                    <p className="text-xs text-muted-foreground">
                      Stay sharp with topic-wise drills in the Practice Center.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" className="w-full shrink-0 rounded-full sm:w-auto" asChild>
                    <Link href="/student/practice">Go to Practice Center</Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border/70">
                  {upcomingExams.map((exam) => (
                    <div
                      key={exam.id}
                      className="flex flex-col gap-3 px-3.5 py-3.5 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#15181E] text-white dark:bg-[#232832] dark:text-[#E5E7EB] sm:h-9 sm:w-9">
                          <ClipboardList className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.9} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-foreground sm:text-sm">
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
                      <Button size="sm" className="h-8 w-full shrink-0 rounded-full text-xs sm:h-9 sm:w-auto sm:text-sm" asChild>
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

        {/* RIGHT COLUMN (desktop): Featured Dark Card + Live Sessions + Focus Areas */}
        <div className="contents lg:col-span-4 lg:block lg:space-y-5">
          {/* Bold Dark Featured Card (Streak & Rank) */}
          <div className="order-1 relative overflow-hidden rounded-2xl border border-[#242933] bg-[#14171D] p-5 text-white shadow-sm dark:border-[#2B323E] dark:bg-[#0D1014] sm:rounded-3xl sm:p-6 lg:order-none">
            <svg
              aria-hidden="true"
              viewBox="0 0 180 120"
              className="pointer-events-none absolute -bottom-3 -right-4 h-28 w-40 opacity-20 sm:h-32 sm:w-44"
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

            <div className="relative space-y-3.5 sm:space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-base font-bold leading-snug tracking-tight sm:text-lg lg:text-xl">
                <Flame className="h-4 w-4 shrink-0 text-amber-400 sm:h-5 sm:w-5" strokeWidth={2.2} />
                <span>{currentStreak > 0 ? "Keep your" : "Build your"}</span>
                <span className="inline-flex items-center rounded-xl border border-white/25 bg-white/10 px-2 py-0.5 text-xs font-semibold tabular-nums sm:px-2.5 sm:text-sm">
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

              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <Button
                  size="sm"
                  className="h-8 rounded-full bg-[#CFE4FA] px-4 text-xs font-semibold text-[#111827] hover:bg-[#BCD8F7] sm:h-9 sm:px-5"
                  asChild
                >
                  <Link href="/student/leaderboard">
                    <Trophy className="h-3.5 w-3.5" strokeWidth={2.1} />
                    Leaderboard
                  </Link>
                </Button>
                <Link
                  href="/student/coding"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 transition-colors hover:text-white"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  Coding ({stats.coding_problems_solved})
                </Link>
              </div>
            </div>
          </div>

          {/* Live Sessions */}
          <Card className="order-2 overflow-hidden rounded-2xl border-border lg:order-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-3.5 pb-3 sm:p-4 sm:pb-3">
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
                    className="flex flex-col gap-2.5 px-3.5 py-3 transition-colors hover:bg-elevated/40 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3.5"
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
          <Card className="order-5 overflow-hidden rounded-2xl border-border lg:order-none">
            <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border p-3.5 pb-3 sm:p-4 sm:pb-3">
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
            <CardContent className="p-3.5 sm:p-4">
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
