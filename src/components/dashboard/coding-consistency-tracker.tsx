"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Flame, Trophy, CalendarCheck2, Code2 } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { addUtcDays, computeDailyStreaks, toIstDayKey } from "@/lib/streaks";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface AcceptedCodingSolve {
  id: string;
  problem_id: string;
  submitted_at: string;
}

const DISPLAY_DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

function formatDayLabel(dayKey: string): string {
  const parts = dayKey.split("-");
  const y = Number(parts[0] ?? 1970);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  return DISPLAY_DATE_FMT.format(new Date(Date.UTC(y, m - 1, d, 6, 0, 0)));
}

export function CodingConsistencyTracker({
  studentId,
  initialAccepted,
}: {
  studentId: string;
  initialAccepted: AcceptedCodingSolve[];
}) {
  const [accepted, setAccepted] = useState<AcceptedCodingSolve[]>(initialAccepted);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Live automatic updates: Supabase Realtime (only accepted rows for this student) + focus refresh
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    const refreshAccepted = async () => {
      const { data, error } = await supabase
        .from("coding_submissions")
        .select("id, problem_id, submitted_at")
        .eq("student_id", studentId)
        .eq("verdict", "accepted")
        .order("submitted_at", { ascending: false })
        .limit(500);
      if (!error && data) {
        setAccepted(data as AcceptedCodingSolve[]);
      }
    };

    const channel = supabase
      .channel(`coding-consistency-${studentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "coding_submissions",
          filter: `student_id=eq.${studentId}`,
        },
        (payload) => {
          const row = payload.new as {
            id?: string;
            problem_id?: string;
            verdict?: string;
            submitted_at?: string;
          } | null;
          if (!row?.id || !row.problem_id || !row.submitted_at) return;
          // ONLY accepted submissions mark a day green!
          if (row.verdict !== "accepted") return;
          setAccepted((prev) => {
            if (prev.some((x) => x.id === row.id)) return prev;
            return [
              { id: row.id!, problem_id: row.problem_id!, submitted_at: row.submitted_at! },
              ...prev,
            ];
          });
        },
      )
      .subscribe();

    let lastFocusRefresh = Date.now();
    const onFocus = () => {
      const now = Date.now();
      if (now - lastFocusRefresh < 60_000) return;
      lastFocusRefresh = now;
      void refreshAccepted();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [studentId]);

  const tracker = useMemo(() => {
    const todayKey = toIstDayKey(new Date())!;
    const problemsByDay = new Map<string, Set<string>>();
    const allAcceptedTimestamps: string[] = [];

    for (const row of accepted) {
      const dayKey = toIstDayKey(row.submitted_at);
      if (!dayKey || dayKey > todayKey) continue; // never count future dates
      allAcceptedTimestamps.push(row.submitted_at);
      const set = problemsByDay.get(dayKey) ?? new Set<string>();
      set.add(row.problem_id);
      problemsByDay.set(dayKey, set);
    }

    // Build exact last 30 calendar days including today (oldest -> newest)
    const days: Array<{
      dayKey: string;
      dayNum: string;
      label: string;
      solvedCount: number;
      isToday: boolean;
      completed: boolean;
    }> = [];

    let activeDaysCount = 0;
    for (let offset = -29; offset <= 0; offset++) {
      const key = addUtcDays(todayKey, offset);
      const solvedCount = problemsByDay.get(key)?.size ?? 0;
      const completed = solvedCount > 0;
      if (completed) activeDaysCount += 1;
      days.push({
        dayKey: key,
        dayNum: String(Number(key.slice(8, 10))),
        label: formatDayLabel(key),
        solvedCount,
        isToday: offset === 0,
        completed,
      });
    }

    const solvedToday = problemsByDay.get(todayKey)?.size ?? 0;
    const streaks = computeDailyStreaks(allAcceptedTimestamps);

    return {
      todayKey,
      days,
      solvedToday,
      activeDaysCount,
      currentStreak: streaks.currentStreak,
      longestStreak: streaks.longestStreak,
    };
  }, [accepted]);

  const activeInfo =
    tracker.days.find((d) => d.dayKey === selectedDay) ??
    tracker.days[tracker.days.length - 1] ??
    null;

  return (
    <Card className="overflow-hidden rounded-2xl border-border sm:rounded-3xl">
      <CardHeader className="flex flex-col gap-3 border-b border-border p-4 pb-3 sm:flex-row sm:items-center sm:justify-between sm:p-5 sm:pb-4">
        <div className="min-w-0 space-y-0.5">
          <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
            <CalendarCheck2 className="h-4 w-4 shrink-0 text-primary" strokeWidth={2} />
            <span>Coding Consistency</span>
          </CardTitle>
          <CardDescription className="text-[11px] sm:text-xs">
            Last 30 calendar days (IST) &middot; Only accepted coding solutions count
          </CardDescription>
        </div>

        {/* Legend */}
        <div className="flex shrink-0 flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[4px] bg-primary text-primary-foreground">
              <Check className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
            Problem Solved
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded-[4px] border border-border bg-elevated/60" />
            No Problem Solved
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4 sm:p-5">
        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-xl border border-border bg-elevated/35 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Code2 className="h-3.5 w-3.5 text-primary" />
              Solved Today
            </div>
            <div className="mt-1 font-heading text-lg font-bold tabular-nums text-foreground">
              {tracker.solvedToday}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-elevated/35 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />
              Active Days (30d)
            </div>
            <div className="mt-1 font-heading text-lg font-bold tabular-nums text-foreground">
              {tracker.activeDaysCount}/30
            </div>
          </div>
          <div className="rounded-xl border border-border bg-elevated/35 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Flame className="h-3.5 w-3.5 text-amber-500" />
              Current Streak
            </div>
            <div className="mt-1 font-heading text-lg font-bold tabular-nums text-foreground">
              {tracker.currentStreak}d
            </div>
          </div>
          <div className="rounded-xl border border-border bg-elevated/35 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Trophy className="h-3.5 w-3.5 text-primary" />
              Longest Streak
            </div>
            <div className="mt-1 font-heading text-lg font-bold tabular-nums text-foreground">
              {tracker.longestStreak}d
            </div>
          </div>
        </div>

        {/* Exact 30-Day Square Grid (6x5 on mobile, 10x3 on tablet/desktop) */}
        <div
          className="grid grid-cols-6 gap-2 sm:grid-cols-10"
          aria-label="30-day coding consistency calendar"
        >
          {tracker.days.map((day) => {
            const isSelected = activeInfo?.dayKey === day.dayKey;
            const tooltip = day.completed
              ? `${day.label}${day.isToday ? " (Today)" : ""} — ${day.solvedCount} ${day.solvedCount === 1 ? "problem" : "problems"} solved`
              : `${day.label}${day.isToday ? " (Today)" : ""} — No problem solved`;
            return (
              <button
                key={day.dayKey}
                type="button"
                title={tooltip}
                aria-label={tooltip}
                onClick={() => setSelectedDay(day.dayKey)}
                className={`group relative flex h-10 flex-col items-center justify-center rounded-lg border text-[10px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  day.completed
                    ? "border-primary bg-primary text-primary-foreground shadow-sm hover:opacity-90"
                    : "border-border bg-elevated/45 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                } ${day.isToday ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""} ${
                  isSelected && !day.isToday ? "border-primary/80" : ""
                }`}
              >
                {day.completed ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    <span className="leading-none tabular-nums opacity-90">{day.dayNum}</span>
                  </>
                ) : (
                  <span className="tabular-nums">{day.dayNum}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Day Status Bar (supports both hover tooltips & mobile tap inspection) */}
        {activeInfo && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-elevated/30 px-3 py-2 text-xs">
            <span className="font-medium text-foreground">
              {activeInfo.label}
              {activeInfo.isToday ? " (Today)" : ""}
            </span>
            <span
              className={
                activeInfo.completed
                  ? "font-semibold text-primary"
                  : "text-muted-foreground"
              }
            >
              {activeInfo.completed
                ? `${activeInfo.solvedCount} ${activeInfo.solvedCount === 1 ? "problem" : "problems"} solved`
                : "No problem solved"}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
