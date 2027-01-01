"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2, RotateCcw, Search, Trophy, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatPercentage } from "@/lib/utils";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { LeaderboardEntry } from "@/types/domain";

function rankBadgeClass(rank: number): string {
  if (rank === 1) {
    return "border border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300";
  }
  if (rank === 2) {
    return "border border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-200";
  }
  if (rank === 3) {
    return "border border-orange-500/35 bg-orange-500/15 text-orange-700 dark:text-orange-300";
  }
  return "border border-border bg-elevated/60 text-muted-foreground";
}

export function LeaderboardTable({
  entries: initialEntries,
  scopeLabel,
  adminResetEnabled = false,
  currentUserId,
}: {
  entries: LeaderboardEntry[];
  scopeLabel: string;
  adminResetEnabled?: boolean;
  currentUserId?: string;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(initialEntries);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  // Confirmation modal state
  const [confirmTarget, setConfirmTarget] = useState<
    | { mode: "single"; student: LeaderboardEntry }
    | { mode: "all" }
    | null
  >(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((row) => row.full_name.toLowerCase().includes(q));
  }, [entries, search]);

  const studentsWithPoints = useMemo(
    () => entries.filter((e) => Number(e.total_points) !== 0).length,
    [entries],
  );

  const executeReset = async () => {
    if (!confirmTarget) return;
    setBusy(true);
    try {
      const payload =
        confirmTarget.mode === "single"
          ? { mode: "single", studentId: confirmTarget.student.student_id }
          : { mode: "all" };

      const res = await fetch("/api/admin/leaderboard/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to reset leaderboard points");
        return;
      }

      if (confirmTarget.mode === "single") {
        const targetId = confirmTarget.student.student_id;
        setEntries((prev) =>
          prev.map((row) =>
            row.student_id === targetId ? { ...row, total_points: 0 } : row,
          ),
        );
      } else {
        setEntries((prev) => prev.map((row) => ({ ...row, total_points: 0 })));
      }

      setConfirmTarget(null);
      toast.success(data.message || "Leaderboard points reset to 0");
      router.refresh();
    } catch {
      toast.error("Network error while resetting points");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card className="overflow-hidden border-border">
        <CardHeader className="flex flex-col gap-3">
          <div className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Trophy className="h-5 w-5 shrink-0 text-amber-500" />
              <span>{scopeLabel} Rankings</span>
            </CardTitle>
            <Badge
              variant="outline"
              className="h-auto max-w-full whitespace-normal px-2.5 py-1 text-left text-[11px] font-medium leading-snug text-muted-foreground"
            >
              Tie-breaker: Points &rarr; Avg Score &rarr; Coding &rarr; Speed
            </Badge>
          </div>

          {adminResetEnabled && (
            <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="h-9 pl-9 text-xs"
                  placeholder="Search students by name..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="w-full sm:w-auto"
                disabled={busy || entries.length === 0 || studentsWithPoints === 0}
                onClick={() => setConfirmTarget({ mode: "all" })}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset All Points
              </Button>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0 sm:p-6 sm:pt-0">
          {filtered.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {entries.length === 0
                ? "No ranked entries available yet."
                : "No students matched your search."}
            </div>
          ) : (
            <>
              {/* Mobile card layout: fits cleanly with zero horizontal overflow */}
              <div className="divide-y divide-border md:hidden">
                {filtered.map((row) => {
                  const isMe = Boolean(currentUserId && row.student_id === currentUserId);
                  return (
                  <div
                    key={row.student_id}
                    className={`space-y-3 px-4 py-3.5 ${isMe ? "bg-primary/10" : row.rank <= 3 ? "bg-accent/25" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`inline-flex h-7 min-w-[2.25rem] shrink-0 items-center justify-center rounded-md px-1.5 font-heading text-xs font-bold tabular-nums ${rankBadgeClass(row.rank)}`}
                        >
                          #{row.rank}
                        </span>
                        <UserAvatar src={row.avatar_url} name={row.full_name} size="sm" />
                        <span className="truncate text-sm font-semibold text-foreground">
                          {row.full_name}
                          {isMe && <Badge variant="info" className="ml-1.5 text-[9px]">You</Badge>}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-heading text-base font-bold tabular-nums text-primary">
                          {row.total_points}
                        </div>
                        <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          pts
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 rounded-lg border border-border/70 bg-elevated/40 px-2.5 py-2 text-center">
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Avg %
                        </div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
                          {formatPercentage(row.avg_exam_percentage)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Coding
                        </div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
                          {row.accepted_coding_count}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Tasks
                        </div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
                          {row.completed_assignments}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Badges
                        </div>
                        <div className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
                          {row.badge_count}
                        </div>
                      </div>
                    </div>

                    {adminResetEnabled && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 w-full text-xs"
                        disabled={busy || Number(row.total_points) === 0}
                        onClick={() => setConfirmTarget({ mode: "single", student: row })}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset Points
                      </Button>
                    )}
                  </div>
                  );
                })}
              </div>

              {/* Desktop table layout */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Rank</th>
                      <th className="py-3 pr-4">Student</th>
                      <th className="py-3 pr-4 text-right">Points</th>
                      <th className="py-3 pr-4 text-right">Avg Exam %</th>
                      <th className="py-3 pr-4 text-right">Coding Solved</th>
                      <th className="py-3 pr-4 text-right">Assignments</th>
                      <th className={`py-3 text-right ${adminResetEnabled ? "pr-4" : ""}`}>
                        Badges
                      </th>
                      {adminResetEnabled && <th className="py-3 text-right">Manage</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.map((row) => {
                      const isMe = Boolean(currentUserId && row.student_id === currentUserId);
                      return (
                      <tr key={row.student_id} className={isMe ? "bg-primary/10" : row.rank <= 3 ? "bg-accent/25" : ""}>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex h-6 min-w-[2.25rem] items-center justify-center rounded-md px-2 font-heading text-xs font-bold tabular-nums ${rankBadgeClass(row.rank)}`}
                          >
                            #{row.rank}
                          </span>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar src={row.avatar_url} name={row.full_name} size="sm" />
                            <span className="font-medium text-foreground">{row.full_name}</span>
                            {isMe && <Badge variant="info" className="text-[10px]">You</Badge>}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-right font-bold tabular-nums text-primary">
                          {row.total_points}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-foreground">
                          {formatPercentage(row.avg_exam_percentage)}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-foreground">
                          {row.accepted_coding_count}
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums text-foreground">
                          {row.completed_assignments}
                        </td>
                        <td className={`py-3 text-right ${adminResetEnabled ? "pr-4" : ""}`}>
                          <Badge variant="secondary" className="tabular-nums">
                            {row.badge_count}
                          </Badge>
                        </td>
                        {adminResetEnabled && (
                          <td className="py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={busy || Number(row.total_points) === 0}
                              onClick={() => setConfirmTarget({ mode: "single", student: row })}
                            >
                              <RotateCcw className="h-3 w-3" /> Reset Points
                            </Button>
                          </td>
                        )}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* EXPLICIT CONFIRMATION MODAL */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md border-destructive/40">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/15 text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle className="text-base text-foreground">
                    {confirmTarget.mode === "single"
                      ? "Reset Student Points?"
                      : "Reset ALL Students' Points?"}
                  </CardTitle>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={busy}
                onClick={() => setConfirmTarget(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              {confirmTarget.mode === "single" ? (
                <p>
                  This will reset{" "}
                  <strong className="text-foreground">{confirmTarget.student.full_name}</strong>
                  &apos;s leaderboard points from{" "}
                  <strong className="tabular-nums text-primary">
                    {confirmTarget.student.total_points} pts
                  </strong>{" "}
                  to <strong className="text-foreground">0 pts</strong>.
                </p>
              ) : (
                <p>
                  This action affects{" "}
                  <strong className="text-foreground">
                    ALL students ({studentsWithPoints} with non-zero points out of {entries.length} listed)
                  </strong>{" "}
                  and will reset everyone&apos;s leaderboard points to{" "}
                  <strong className="text-foreground">0 pts</strong>.
                </p>
              )}
              <p className="rounded-lg border border-border bg-elevated/40 p-3 text-xs">
                Student accounts, exam attempts, avg exam %, coding submissions, assignments, badges,
                and learning progress will <strong>not</strong> be deleted. This action is recorded
                in the Admin Audit Log.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => void executeReset()}
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {confirmTarget.mode === "single" ? "Confirm Reset" : "Confirm Reset All"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
