"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Building2, RefreshCw, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/user-avatar";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import { MockTestLeaderboardPanel } from "@/components/mock-tests/mock-test-leaderboard-panel";
import { formatPercentage } from "@/lib/utils";
import type { LeaderboardEntry } from "@/types/domain";
import type { PersonalRankPayload } from "@/app/api/leaderboard/me/route";

export function StudentLeaderboardTabs({
  entries,
  currentUserId,
  initialPersonalRank = null,
}: {
  entries: LeaderboardEntry[];
  currentUserId: string;
  initialPersonalRank?: PersonalRankPayload | null;
}) {
  const [tab, setTab] = useState<"global" | "mock_tests">("global");
  const [personalRank, setPersonalRank] = useState<PersonalRankPayload | null>(initialPersonalRank);
  const [refreshing, setRefreshing] = useState(false);

  const refreshRank = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/leaderboard/me?scope=global", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { position?: PersonalRankPayload | null };
        if (data.position !== undefined) setPersonalRank(data.position);
      }
    } catch {
      // Preserve current displayed rank on transient network issues
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Automatically refresh personal rank when user returns to tab after solving problems / exams
  useEffect(() => {
    const onFocus = () => {
      void refreshRank();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refreshRank]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <Button
          type="button"
          size="sm"
          variant={tab === "global" ? "royal" : "outline"}
          onClick={() => setTab("global")}
        >
          <Trophy className="h-4 w-4" /> Global Rankings
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "mock_tests" ? "royal" : "outline"}
          onClick={() => setTab("mock_tests")}
        >
          <Building2 className="h-4 w-4" /> Mock Test Leaderboard
        </Button>
      </div>

      {tab === "global" ? (
        <div className="space-y-4">
          {/* Personal Current Rank Card (always visible even outside Top 10!) */}
          {personalRank && (
            <Card className="border-primary/40 bg-primary/5">
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex h-11 min-w-[3.25rem] shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/15 px-2.5 font-heading text-lg font-bold tabular-nums text-primary">
                      #{personalRank.rank}
                    </span>
                    <UserAvatar src={personalRank.avatar_url} name={personalRank.full_name} size="sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Award className="h-4 w-4 shrink-0 text-primary" />
                        <span className="truncate">Your Current Rank</span>
                        <Badge variant="info" className="text-[10px]">You</Badge>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {personalRank.full_name} &middot; Out of {personalRank.total_students} student(s)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right tabular-nums">
                      <div className="font-heading text-xl font-bold text-primary">
                        {personalRank.total_points}
                      </div>
                      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Total Points
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      title="Refresh my rank"
                      disabled={refreshing}
                      onClick={() => void refreshRank()}
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3 text-center text-xs sm:grid-cols-5">
                  <div className="rounded-md border border-border/70 bg-surface/60 px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Above You</div>
                    <div className="font-semibold tabular-nums text-foreground">{personalRank.students_above}</div>
                  </div>
                  <div className="rounded-md border border-border/70 bg-surface/60 px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Below You</div>
                    <div className="font-semibold tabular-nums text-foreground">{personalRank.students_below}</div>
                  </div>
                  <div className="rounded-md border border-border/70 bg-surface/60 px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Avg Exam %</div>
                    <div className="font-semibold tabular-nums text-foreground">
                      {formatPercentage(personalRank.avg_exam_percentage)}
                    </div>
                  </div>
                  <div className="rounded-md border border-border/70 bg-surface/60 px-2 py-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Coding Solved</div>
                    <div className="font-semibold tabular-nums text-foreground">
                      {personalRank.accepted_coding_count}
                    </div>
                  </div>
                  <div className="col-span-2 rounded-md border border-border/70 bg-surface/60 px-2 py-1.5 sm:col-span-1">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">Badges</div>
                    <div className="font-semibold tabular-nums text-foreground">{personalRank.badge_count}</div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <LeaderboardTable entries={entries} scopeLabel="Global" currentUserId={currentUserId} />
        </div>
      ) : (
        <MockTestLeaderboardPanel currentUserId={currentUserId} />
      )}
    </div>
  );
}
