import { Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatPercentage, getInitials } from "@/lib/utils";
import type { LeaderboardEntry } from "@/types/domain";

export function LeaderboardTable({
  entries,
  scopeLabel,
}: {
  entries: LeaderboardEntry[];
  scopeLabel: string;
}) {
  return (
    <Card className="border-royal-100/80">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-500" />
          {scopeLabel} Rankings
        </CardTitle>
        <Badge variant="outline">Tie-breaker: Points → Avg Score → Coding → Speed</Badge>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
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
            {entries.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-muted-foreground">
                  No ranked entries available yet.
                </td>
              </tr>
            ) : (
              entries.map((row) => (
                <tr key={row.student_id} className={row.rank <= 3 ? "bg-royal-50/50" : ""}>
                  <td className="py-3 pr-4 font-heading font-bold text-royal-800">#{row.rank}</td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-royal-700 text-xs font-semibold text-white">
                        {getInitials(row.full_name)}
                      </span>
                      <span className="font-medium text-royal-950">{row.full_name}</span>
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-right font-bold text-royal-700">{row.total_points}</td>
                  <td className="py-3 pr-4 text-right">{formatPercentage(row.avg_exam_percentage)}</td>
                  <td className="py-3 pr-4 text-right">{row.accepted_coding_count}</td>
                  <td className="py-3 pr-4 text-right">{row.completed_assignments}</td>
                  <td className="py-3 text-right">
                    <Badge variant="secondary">{row.badge_count}</Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
