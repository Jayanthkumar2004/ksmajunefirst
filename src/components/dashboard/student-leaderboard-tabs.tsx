"use client";

import { useState } from "react";
import { Building2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import { MockTestLeaderboardPanel } from "@/components/mock-tests/mock-test-leaderboard-panel";
import type { LeaderboardEntry } from "@/types/domain";

export function StudentLeaderboardTabs({
  entries,
  currentUserId,
}: {
  entries: LeaderboardEntry[];
  currentUserId: string;
}) {
  const [tab, setTab] = useState<"global" | "mock_tests">("global");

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
        <LeaderboardTable entries={entries} scopeLabel="Global" />
      ) : (
        <MockTestLeaderboardPanel currentUserId={currentUserId} />
      )}
    </div>
  );
}
