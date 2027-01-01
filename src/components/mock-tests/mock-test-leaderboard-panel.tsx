"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Award, Clock, Loader2, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/user-avatar";
import {
  MOCK_TEST_FORMATS,
  TEST_FORMAT_LABELS,
  formatDurationSeconds,
  type MockTestFormat,
} from "@/lib/mock-tests";
import { formatDate, formatPercentage } from "@/lib/utils";

interface LeaderboardEntry {
  rank: number;
  student_id: string;
  full_name: string;
  avatar_url: string | null;
  attempt_id: string;
  marks_obtained: number;
  total_marks: number;
  percentage: number;
  accuracy_percent: number;
  time_taken_seconds: number;
  submitted_at: string;
}

interface TestOption {
  id: string;
  title: string;
  company_name: string | null;
  test_format: MockTestFormat;
  total_marks: number;
}

interface LeaderboardPayload {
  migrationRequired?: boolean;
  tests: TestOption[];
  companies: string[];
  selectedTestId: string | null;
  selectedTest: TestOption | null;
  basis: "best" | "latest";
  entries: LeaderboardEntry[];
  top10: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  totalParticipants: number;
  summary: {
    avgScore: number;
    highestScore: number;
    lowestScore: number;
    avgTimeSeconds: number;
  } | null;
}

function rankBadgeClass(rank: number): string {
  if (rank === 1) return "border border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300";
  if (rank === 2) return "border border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-200";
  if (rank === 3) return "border border-orange-500/35 bg-orange-500/15 text-orange-700 dark:text-orange-300";
  return "border border-border bg-elevated/60 text-muted-foreground";
}

export function MockTestLeaderboardPanel({
  currentUserId,
  showAdminStats = false,
}: {
  currentUserId: string;
  showAdminStats?: boolean;
}) {
  const [company, setCompany] = useState("all");
  const [testFormat, setTestFormat] = useState("all");
  const [testId, setTestId] = useState("");
  const [basis, setBasis] = useState<"best" | "latest">("best");
  const [showAll, setShowAll] = useState(false);

  const [data, setData] = useState<LeaderboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams({
        company,
        testFormat,
        basis,
      });
      if (testId) sp.set("testId", testId);
      const res = await fetch(`/api/mock-tests/leaderboard?${sp.toString()}`);
      const json = (await res.json()) as LeaderboardPayload & { error?: string };
      if (!res.ok) {
        setError(json.error || "Could not load leaderboard");
        return;
      }
      setData(json);
    } catch {
      setError("Network error loading leaderboard");
    } finally {
      setLoading(false);
    }
  }, [company, testFormat, testId, basis]);

  useEffect(() => {
    void load();
  }, [load]);

  if (data?.migrationRequired) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-xs text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <div>
          Run migrations <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0018</code>,{" "}
          <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0019</code>, and{" "}
          <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0020</code> in Supabase project{" "}
          <code className="rounded bg-elevated px-1 py-0.5 text-foreground">ihsfuvirywtocqfuqqal</code> to activate Mock Test Leaderboards.
        </div>
      </div>
    );
  }

  const displayedRows = showAll ? (data?.entries ?? []) : (data?.top10 ?? []);
  const myEntry = data?.myEntry ?? null;
  const myOutsideTop10 = myEntry && !showAll && !(data?.top10 ?? []).some((e) => e.student_id === currentUserId);

  return (
    <div className="space-y-4">
      {/* Filters: Never mixes different tests */}
      <Card>
        <CardContent className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Company</div>
            <select
              value={company}
              onChange={(e) => {
                setCompany(e.target.value);
                setTestId("");
              }}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="all">All Companies</option>
              {(data?.companies ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Test Format</div>
            <select
              value={testFormat}
              onChange={(e) => {
                setTestFormat(e.target.value);
                setTestId("");
              }}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="all">All Formats</option>
              {MOCK_TEST_FORMATS.map((f) => <option key={f} value={f}>{TEST_FORMAT_LABELS[f]}</option>)}
            </select>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Mock Test (Single Test Ranking)</div>
            <select
              value={data?.selectedTestId ?? ""}
              onChange={(e) => setTestId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
              disabled={(data?.tests?.length ?? 0) === 0}
            >
              {(data?.tests?.length ?? 0) === 0 ? (
                <option value="">No tests available</option>
              ) : (
                (data?.tests ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.company_name ? `[${t.company_name}] ` : ""}{t.title}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Ranking Basis</div>
            <select
              value={basis}
              onChange={(e) => setBasis(e.target.value as "best" | "latest")}
              className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="best">Best Submitted Score</option>
              <option value="latest">Latest Attempt</option>
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Admin Test Summary Stats */}
      {showAdminStats && data?.summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Participants</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{data.totalParticipants}</div></CardContent></Card>
          <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Average %</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{formatPercentage(data.summary.avgScore)}</div></CardContent></Card>
          <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">High / Low</div><div className="mt-0.5 font-heading text-base font-bold tabular-nums">{formatPercentage(data.summary.highestScore, 0)} / {formatPercentage(data.summary.lowestScore, 0)}</div></CardContent></Card>
          <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Avg Time</div><div className="mt-0.5 font-heading text-base font-bold tabular-nums">{formatDurationSeconds(data.summary.avgTimeSeconds)}</div></CardContent></Card>
        </div>
      )}

      {/* Logged-in Student's Own Rank Card (always visible even outside Top 10) */}
      {myEntry && data?.selectedTest && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 min-w-[3rem] items-center justify-center rounded-lg border border-primary/40 bg-primary/15 px-2.5 font-heading text-base font-bold tabular-nums text-primary">
                #{myEntry.rank}
              </span>
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Award className="h-4 w-4 text-primary" /> Your Rank in {data.selectedTest.title}
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  Out of {data.totalParticipants} participant(s) &middot; Accuracy {formatPercentage(myEntry.accuracy_percent)} &middot; Time {formatDurationSeconds(myEntry.time_taken_seconds)}
                </div>
              </div>
            </div>
            <div className="text-right tabular-nums">
              <div className="font-heading text-lg font-bold text-primary">
                {myEntry.marks_obtained}/{myEntry.total_marks}
              </div>
              <div className="text-xs text-muted-foreground">{formatPercentage(myEntry.percentage)}</div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Ranking Table */}
      <Card className="overflow-hidden border-border">
        <CardHeader className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Trophy className="h-5 w-5 shrink-0 text-amber-500" />
            <span>
              {data?.selectedTest
                ? `${data.selectedTest.company_name ? `${data.selectedTest.company_name} · ` : ""}${data.selectedTest.title}`
                : "Mock Test Leaderboard"}
            </span>
            {data?.selectedTest && (
              <Badge variant="outline" className="text-[10px]">
                {TEST_FORMAT_LABELS[data.selectedTest.test_format]}
              </Badge>
            )}
          </CardTitle>
          <Badge variant="outline" className="h-auto whitespace-normal px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            Tie-breaker: Marks &rarr; Accuracy &rarr; Time &rarr; Earlier Submit
          </Badge>
        </CardHeader>

        <CardContent className="p-0 sm:p-6 sm:pt-0">
          {loading ? (
            <div className="py-12 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>
          ) : error ? (
            <div className="py-10 text-center text-xs text-destructive">{error}</div>
          ) : displayedRows.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">
              {data?.selectedTest
                ? "No completed attempts for this mock test yet."
                : "Select a mock test to view its rankings."}
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="divide-y divide-border md:hidden">
                {displayedRows.map((row) => {
                  const isMe = row.student_id === currentUserId;
                  return (
                    <div key={row.attempt_id} className={`space-y-2 px-4 py-3.5 ${isMe ? "bg-primary/10" : row.rank <= 3 ? "bg-accent/25" : ""}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`inline-flex h-7 min-w-[2.25rem] shrink-0 items-center justify-center rounded-md px-1.5 font-heading text-xs font-bold tabular-nums ${rankBadgeClass(row.rank)}`}>
                            #{row.rank}
                          </span>
                          <UserAvatar src={row.avatar_url} name={row.full_name} size="sm" />
                          <span className="truncate text-sm font-semibold text-foreground">
                            {row.full_name} {isMe && <Badge variant="info" className="ml-1 text-[9px]">You</Badge>}
                          </span>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="font-heading text-sm font-bold text-primary">{row.marks_obtained}/{row.total_marks}</div>
                          <div className="text-[10px] text-muted-foreground">{formatPercentage(row.percentage)}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                        <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {formatDurationSeconds(row.time_taken_seconds)}</span>
                        <span>{formatDate(row.submitted_at)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="py-3 pr-4">Rank</th>
                      <th className="py-3 pr-4">Student</th>
                      <th className="py-3 pr-4 text-right">Score</th>
                      <th className="py-3 pr-4 text-right">Percentage</th>
                      <th className="py-3 pr-4 text-right">Time Taken</th>
                      <th className="py-3 text-right">Attempt Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {displayedRows.map((row) => {
                      const isMe = row.student_id === currentUserId;
                      return (
                        <tr key={row.attempt_id} className={isMe ? "bg-primary/10" : row.rank <= 3 ? "bg-accent/25" : ""}>
                          <td className="py-3 pr-4">
                            <span className={`inline-flex h-6 min-w-[2.25rem] items-center justify-center rounded-md px-2 font-heading text-xs font-bold tabular-nums ${rankBadgeClass(row.rank)}`}>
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
                            {row.marks_obtained}/{row.total_marks}
                          </td>
                          <td className="py-3 pr-4 text-right tabular-nums text-foreground">
                            {formatPercentage(row.percentage)}
                          </td>
                          <td className="py-3 pr-4 text-right tabular-nums text-muted-foreground">
                            {formatDurationSeconds(row.time_taken_seconds)}
                          </td>
                          <td className="py-3 text-right text-xs tabular-nums text-muted-foreground">
                            {formatDate(row.submitted_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {(data?.totalParticipants ?? 0) > 10 && (
                <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-0">
                  <span>
                    Showing {displayedRows.length} of {data?.totalParticipants ?? 0} participant(s)
                    {myOutsideTop10 ? ` · Your rank is #${myEntry?.rank}` : ""}
                  </span>
                  <Button type="button" variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
                    {showAll ? "Show Top 10" : `Show All (${data?.totalParticipants})`}
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
