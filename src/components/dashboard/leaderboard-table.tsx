import { Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  entries,
  scopeLabel,
}: {
  entries: LeaderboardEntry[];
  scopeLabel: string;
}) {
  return (
    <Card className="overflow-hidden border-border">
      <CardHeader className="flex flex-col items-start gap-2.5 sm:flex-row sm:items-center sm:justify-between">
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
      </CardHeader>

      <CardContent className="p-0 sm:p-6 sm:pt-0">
        {entries.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            No ranked entries available yet.
          </div>
        ) : (
          <>
            {/* Mobile card layout: fits cleanly with zero horizontal overflow */}
            <div className="divide-y divide-border md:hidden">
              {entries.map((row) => (
                <div
                  key={row.student_id}
                  className={`space-y-3 px-4 py-3.5 ${row.rank <= 3 ? "bg-accent/25" : ""}`}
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
                </div>
              ))}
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
                    <th className="py-3 text-right">Badges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((row) => (
                    <tr key={row.student_id} className={row.rank <= 3 ? "bg-accent/25" : ""}>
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
                      <td className="py-3 text-right">
                        <Badge variant="secondary" className="tabular-nums">
                          {row.badge_count}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
