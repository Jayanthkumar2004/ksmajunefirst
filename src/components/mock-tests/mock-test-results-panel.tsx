"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  MOCK_TEST_FORMATS,
  TEST_FORMAT_LABELS,
  formatDurationSeconds,
  type MockTestFormat,
  type SectionBreakdownItem,
} from "@/lib/mock-tests";
import { buildCsv, formatDateTime, formatPercentage } from "@/lib/utils";

interface MockResultRow {
  id: string;
  mock_test_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  company_name: string | null;
  test_title: string;
  test_format: MockTestFormat;
  attempt_number: number;
  status: string;
  total_marks: number;
  marks_obtained: number;
  percentage: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  accuracy_percent: number;
  time_taken_seconds: number;
  passed: boolean;
  coding_passed_tests: number;
  coding_total_tests: number;
  coding_marks_obtained: number;
  coding_total_marks: number;
  mcq_marks_obtained: number;
  mcq_total_marks: number;
  section_breakdown: SectionBreakdownItem[];
  started_at: string;
  submitted_at: string | null;
}

interface ResultsPayload {
  migrationRequired?: boolean;
  summary: {
    totalStudentsAttempted: number;
    totalCompletedAttempts: number;
    avgScore: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
    avgCompletionSeconds: number;
    mcqAvgPercent: number | null;
    codingAvgPercent: number | null;
  } | null;
  sectionPerformance: Array<{ title: string; kind: string; attempts: number; avgPercent: number }>;
  results: MockResultRow[];
  tests: Array<{ id: string; title: string; company_name: string | null; test_format: MockTestFormat }>;
  companies: string[];
}

export function MockTestResultsPanel() {
  const [data, setData] = useState<ResultsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [company, setCompany] = useState("all");
  const [testId, setTestId] = useState("all");
  const [testFormat, setTestFormat] = useState("all");
  const [pass, setPass] = useState("all");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minScore, setMinScore] = useState("");
  const [maxScore, setMaxScore] = useState("");

  const [selected, setSelected] = useState<MockResultRow | null>(null);
  const [recalculatingId, setRecalculatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        company,
        testId,
        testFormat,
        pass,
        q,
        dateFrom,
        dateTo,
        minScore,
        maxScore,
      });
      const res = await fetch(`/api/admin/mock-tests/results?${sp.toString()}`);
      const json = (await res.json()) as ResultsPayload & { error?: string };
      if (res.status === 503 && json.migrationRequired) {
        setMigrationRequired(true);
        setData(null);
        return;
      }
      if (!res.ok) {
        toast.error(json.error || "Failed to load mock test results");
        return;
      }
      setMigrationRequired(false);
      setData(json);
    } catch {
      toast.error("Network error loading mock test results");
    } finally {
      setLoading(false);
    }
  }, [company, testId, testFormat, pass, q, dateFrom, dateTo, minScore, maxScore]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecalculate = async (attemptId: string) => {
    setRecalculatingId(attemptId);
    try {
      const res = await fetch("/api/admin/mock-tests/results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(json.error || "Recalculation failed");
        return;
      }
      toast.success("Result recalculated using verified answer keys");
      await load();
      setSelected(null);
    } finally {
      setRecalculatingId(null);
    }
  };

  const handleExportCsv = () => {
    const rows = data?.results ?? [];
    if (rows.length === 0) {
      toast.info("No rows to export.");
      return;
    }
    const headers = [
      "Student Name",
      "Student Email",
      "Student ID",
      "Company",
      "Mock Test",
      "Test Format",
      "Attempt #",
      "Status",
      "Obtained Marks",
      "Total Marks",
      "Percentage",
      "Correct",
      "Incorrect",
      "Unanswered",
      "Time Taken",
      "Pass/Fail",
      "Submitted Date",
    ];
    const csvRows = rows.map((r) => [
      r.student_name,
      r.student_email,
      r.student_id,
      r.company_name ?? "General",
      r.test_title,
      TEST_FORMAT_LABELS[r.test_format] ?? r.test_format,
      r.attempt_number,
      r.status,
      r.marks_obtained,
      r.total_marks,
      `${r.percentage}%`,
      r.correct_count,
      r.incorrect_count,
      r.unanswered_count,
      formatDurationSeconds(r.time_taken_seconds),
      r.status === "in_progress" ? "In Progress" : r.passed ? "Pass" : "Fail",
      r.submitted_at ?? r.started_at,
    ]);
    const csv = buildCsv(headers, csvRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mock-test-results-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (migrationRequired) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-xs text-muted-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <div>
          Run <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0018_mock_test_center.sql</code>,{" "}
          <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0019_mock_test_security_and_companies.sql</code>, and{" "}
          <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0020_mock_test_formats_and_rankings.sql</code>{" "}
          in Supabase project <code className="rounded bg-elevated px-1 py-0.5 text-foreground">ihsfuvirywtocqfuqqal</code> to enable Mock Test Results.
        </div>
      </div>
    );
  }

  const results = data?.results ?? [];
  const summary = data?.summary;

  return (
    <div className="space-y-4">
      {/* Live KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Students</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{summary?.totalStudentsAttempted ?? 0}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Completed</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{summary?.totalCompletedAttempts ?? 0}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Avg Score</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{formatPercentage(summary?.avgScore ?? 0)}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">High / Low</div><div className="mt-0.5 font-heading text-base font-bold tabular-nums">{formatPercentage(summary?.highestScore ?? 0, 0)} / {formatPercentage(summary?.lowestScore ?? 0, 0)}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Pass Rate</div><div className="mt-0.5 font-heading text-xl font-bold text-primary tabular-nums">{formatPercentage(summary?.passRate ?? 0)}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Avg Time</div><div className="mt-0.5 font-heading text-base font-bold tabular-nums">{formatDurationSeconds(summary?.avgCompletionSeconds ?? 0)}</div></CardContent></Card>
      </div>

      {/* MCQ vs Coding & Section Performance */}
      {(summary?.mcqAvgPercent !== null && summary?.mcqAvgPercent !== undefined) ||
      (summary?.codingAvgPercent !== null && summary?.codingAvgPercent !== undefined) ||
      (data?.sectionPerformance?.length ?? 0) > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {((summary?.mcqAvgPercent !== null && summary?.mcqAvgPercent !== undefined) ||
            (summary?.codingAvgPercent !== null && summary?.codingAvgPercent !== undefined)) && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">MCQ vs Coding Performance</CardTitle></CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-border bg-background/40 p-3">
                  <div className="text-muted-foreground">MCQ Average</div>
                  <div className="mt-1 font-heading text-lg font-bold tabular-nums">
                    {summary?.mcqAvgPercent !== null && summary?.mcqAvgPercent !== undefined
                      ? formatPercentage(summary.mcqAvgPercent)
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background/40 p-3">
                  <div className="text-muted-foreground">Coding Average</div>
                  <div className="mt-1 font-heading text-lg font-bold tabular-nums">
                    {summary?.codingAvgPercent !== null && summary?.codingAvgPercent !== undefined
                      ? formatPercentage(summary.codingAvgPercent)
                      : "—"}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
          {(data?.sectionPerformance?.length ?? 0) > 0 && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Section-Wise Averages</CardTitle></CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {(data?.sectionPerformance ?? []).map((s) => (
                  <div key={s.title} className="flex items-center justify-between gap-2 rounded border border-border px-2.5 py-1.5">
                    <span className="truncate font-medium text-foreground">{s.title}</span>
                    <Badge variant="outline" className="shrink-0 tabular-nums">{s.avgPercent}%</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student, ID, test..." className="h-9 pl-8 text-xs" />
          </div>
          <select value={company} onChange={(e) => setCompany(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
            <option value="all">All Companies</option>
            {(data?.companies ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={testFormat} onChange={(e) => setTestFormat(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
            <option value="all">All Formats</option>
            {MOCK_TEST_FORMATS.map((f) => <option key={f} value={f}>{TEST_FORMAT_LABELS[f]}</option>)}
          </select>
          <select value={testId} onChange={(e) => setTestId(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
            <option value="all">All Mock Tests</option>
            {(data?.tests ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.company_name ? `[${t.company_name}] ` : ""}{t.title}
              </option>
            ))}
          </select>
          <select value={pass} onChange={(e) => setPass(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
            <option value="all">Pass &amp; Fail</option>
            <option value="pass">Passed Only</option>
            <option value="fail">Failed Only</option>
          </select>
          <div className="flex items-center gap-1.5">
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 text-xs" aria-label="From date" />
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 text-xs" aria-label="To date" />
          </div>
          <div className="flex items-center gap-1.5">
            <Input type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} placeholder="Min %" className="h-9 text-xs" />
            <Input type="number" min={0} max={100} value={maxScore} onChange={(e) => setMaxScore(e.target.value)} placeholder="Max %" className="h-9 text-xs" />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </Button>
            <Button type="button" variant="forest" size="sm" onClick={handleExportCsv} disabled={results.length === 0}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Results Table (Desktop) + Cards (Mobile) */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="py-12 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></div>
        ) : results.length === 0 ? (
          <div className="py-10 text-center text-xs text-muted-foreground">No mock test attempts match your filters.</div>
        ) : (
          <>
            <div className="divide-y divide-border md:hidden">
              {results.map((r) => (
                <div key={r.id} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">{r.student_name}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{r.company_name ? `${r.company_name} · ` : ""}{r.test_title}</div>
                    </div>
                    <Badge variant={r.status === "in_progress" ? "secondary" : r.passed ? "success" : "destructive"}>
                      {r.status === "in_progress" ? "In Progress" : r.passed ? "Pass" : "Fail"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
                    <Badge variant="outline" className="text-[10px]">{TEST_FORMAT_LABELS[r.test_format]}</Badge>
                    <span>#{r.attempt_number}</span>
                    <strong className="text-foreground">{r.marks_obtained}/{r.total_marks} ({formatPercentage(r.percentage)})</strong>
                    <span>{formatDurationSeconds(r.time_taken_seconds)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" onClick={() => setSelected(r)}>
                      <Eye className="h-3 w-3" /> Details
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 flex-1 text-xs"
                      disabled={recalculatingId === r.id}
                      onClick={() => void handleRecalculate(r.id)}
                    >
                      <RefreshCw className={`h-3 w-3 ${recalculatingId === r.id ? "animate-spin" : ""}`} /> Recalculate
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Student</th>
                    <th className="px-3.5 py-2.5">Company / Test</th>
                    <th className="px-3.5 py-2.5">Format</th>
                    <th className="px-3.5 py-2.5 text-center">Att.</th>
                    <th className="px-3.5 py-2.5 text-right">Score</th>
                    <th className="px-3.5 py-2.5 text-center">C / W / S</th>
                    <th className="px-3.5 py-2.5 text-right">Time</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Date</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {results.map((r) => (
                    <tr key={r.id} className="hover:bg-elevated/30">
                      <td className="px-3.5 py-2.5">
                        <div className="font-medium text-foreground">{r.student_name}</div>
                        <div className="text-[10px] text-muted-foreground">{r.student_email}</div>
                      </td>
                      <td className="max-w-[220px] px-3.5 py-2.5">
                        <div className="truncate font-medium text-foreground">{r.test_title}</div>
                        <div className="text-[10px] text-muted-foreground">{r.company_name || "General"}</div>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <Badge variant="outline" className="text-[10px]">{TEST_FORMAT_LABELS[r.test_format]}</Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-center tabular-nums">#{r.attempt_number}</td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                        <div className="font-semibold text-foreground">{r.marks_obtained}/{r.total_marks}</div>
                        <div className="text-[10px] text-muted-foreground">{formatPercentage(r.percentage)}</div>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-center tabular-nums text-muted-foreground">
                        <span className="text-emerald-600 dark:text-emerald-400">{r.correct_count}</span>
                        {" / "}
                        <span className="text-destructive">{r.incorrect_count}</span>
                        {" / "}
                        <span>{r.unanswered_count}</span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums text-muted-foreground">
                        {formatDurationSeconds(r.time_taken_seconds)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <Badge variant={r.status === "in_progress" ? "secondary" : r.passed ? "success" : "destructive"}>
                          {r.status === "in_progress" ? "In Progress" : r.passed ? "Pass" : "Fail"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(r.submitted_at ?? r.started_at)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setSelected(r)}>
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            title="Recalculate using verified answer keys"
                            disabled={recalculatingId === r.id}
                            onClick={() => void handleRecalculate(r.id)}
                          >
                            <RefreshCw className={`h-3 w-3 ${recalculatingId === r.id ? "animate-spin" : ""}`} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* Attempt Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setSelected(null)}>
          <Card onClick={(e) => e.stopPropagation()} className="custom-scrollbar max-h-[88vh] w-full max-w-xl overflow-y-auto">
            <CardHeader className="flex flex-row items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <CardTitle className="text-base">{selected.student_name}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {selected.test_title} {selected.company_name ? `· ${selected.company_name}` : ""} · Attempt #{selected.attempt_number}
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setSelected(null)}><X className="h-4 w-4" /></Button>
            </CardHeader>
            <CardContent className="space-y-4 p-4 text-xs">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded border border-border p-2.5 text-center"><div className="text-[10px] text-muted-foreground">Score</div><div className="font-bold tabular-nums">{selected.marks_obtained}/{selected.total_marks}</div></div>
                <div className="rounded border border-border p-2.5 text-center"><div className="text-[10px] text-muted-foreground">Percent</div><div className="font-bold tabular-nums">{formatPercentage(selected.percentage)}</div></div>
                <div className="rounded border border-border p-2.5 text-center"><div className="text-[10px] text-muted-foreground">Accuracy</div><div className="font-bold tabular-nums">{formatPercentage(selected.accuracy_percent)}</div></div>
                <div className="rounded border border-border p-2.5 text-center"><div className="text-[10px] text-muted-foreground">Time</div><div className="font-bold tabular-nums">{formatDurationSeconds(selected.time_taken_seconds)}</div></div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded border border-border bg-background/40 p-3">
                  <div className="text-[10px] uppercase text-muted-foreground">MCQ Score</div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums">
                    {selected.mcq_marks_obtained} {selected.mcq_total_marks > 0 ? `/ ${selected.mcq_total_marks}` : "pts"}
                  </div>
                </div>
                <div className="rounded border border-border bg-background/40 p-3">
                  <div className="text-[10px] uppercase text-muted-foreground">Coding Score</div>
                  <div className="mt-0.5 text-sm font-bold tabular-nums">
                    {selected.coding_marks_obtained} {selected.coding_total_marks > 0 ? `/ ${selected.coding_total_marks}` : "pts"}
                    {selected.coding_total_tests > 0 && ` (${selected.coding_passed_tests}/${selected.coding_total_tests} cases)`}
                  </div>
                </div>
              </div>
              {selected.section_breakdown.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-foreground">Section Breakdown</div>
                  {selected.section_breakdown.map((s, idx) => (
                    <div key={`${s.section_id ?? idx}`} className="flex items-center justify-between rounded border border-border px-3 py-2">
                      <span>{s.section_title} <span className="text-[10px] text-muted-foreground">({s.correct}✓ {s.incorrect}✗ {s.unanswered}–)</span></span>
                      <Badge variant="outline" className="tabular-nums">{s.marks_obtained}/{s.total_marks}</Badge>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" size="sm" onClick={() => setSelected(null)}>Close</Button>
                <Button
                  type="button"
                  variant="forest"
                  size="sm"
                  disabled={recalculatingId === selected.id}
                  onClick={() => void handleRecalculate(selected.id)}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${recalculatingId === selected.id ? "animate-spin" : ""}`} />
                  Recalculate Score
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
