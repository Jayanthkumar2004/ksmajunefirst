"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Clock,
  Code2,
  FileText,
  Lock,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/dashboard/empty-state";
import {
  MOCK_TEST_FORMATS,
  TEST_FORMAT_LABELS,
  inferTestFormat,
  type MockTest,
  type MockTestCategory,
} from "@/lib/mock-tests";
import { formatDate, formatPercentage } from "@/lib/utils";

interface RecentAttempt {
  id: string;
  mock_test_id: string;
  status: string;
  percentage: number;
  marks_obtained: number;
  total_marks: number;
  passed: boolean;
  started_at: string;
  mock_tests?: { title?: string } | null;
}

export function StudentMockCatalog({
  tests,
  categories,
  recentAttempts,
  avgScore,
  completedCount,
  migrationRequired = false,
}: {
  tests: MockTest[];
  categories: MockTestCategory[];
  recentAttempts: RecentAttempt[];
  avgScore: number;
  completedCount: number;
  migrationRequired?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [formatFilter, setFormatFilter] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const [sortBy, setSortBy] = useState<"latest" | "duration" | "marks">("latest");

  const codingRoundsCount = useMemo(
    () => tests.filter((t) => (t.coding_count ?? 0) > 0).length,
    [tests],
  );
  const companyMocksCount = useMemo(
    () => tests.filter((t) => Boolean(t.company_name?.trim())).length,
    [tests],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tests
      .filter((t) => {
        if (categoryId !== "all" && t.category_id !== categoryId) return false;
        if (formatFilter !== "all") {
          const fmt = inferTestFormat(t.test_format, t.question_count ?? 0, t.coding_count ?? 0);
          if (fmt !== formatFilter) return false;
        }
        if (difficulty !== "all" && t.difficulty !== difficulty) return false;
        if (q) {
          const hay = `${t.title} ${t.company_name ?? ""} ${t.mock_test_categories?.name ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "duration") return a.duration_minutes - b.duration_minutes;
        if (sortBy === "marks") return Number(b.total_marks) - Number(a.total_marks);
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [tests, search, categoryId, formatFilter, difficulty, sortBy]);

  if (migrationRequired) {
    return (
      <EmptyState
        title="Mock Test Center is being set up"
        description="Ask an administrator to run supabase/migrations/0018_mock_test_center.sql in Supabase SQL Editor."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          Mock Test Center
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Full-length aptitude, technical CS, company placement mocks, and timed coding rounds.
        </p>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card><CardContent className="p-4"><div className="flex items-center justify-between text-xs text-muted-foreground">Available <FileText className="h-3.5 w-3.5 text-primary" /></div><div className="mt-1.5 font-heading text-2xl font-bold tabular-nums">{tests.length}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="flex items-center justify-between text-xs text-muted-foreground">Completed <CheckCircle2 className="h-3.5 w-3.5 text-success" /></div><div className="mt-1.5 font-heading text-2xl font-bold tabular-nums">{completedCount}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="flex items-center justify-between text-xs text-muted-foreground">Coding Rounds <Code2 className="h-3.5 w-3.5 text-primary" /></div><div className="mt-1.5 font-heading text-2xl font-bold tabular-nums">{codingRoundsCount}</div></CardContent></Card>
        <Card><CardContent className="p-4"><div className="flex items-center justify-between text-xs text-muted-foreground">Company Mocks <Building2 className="h-3.5 w-3.5 text-warning" /></div><div className="mt-1.5 font-heading text-2xl font-bold tabular-nums">{companyMocksCount}</div></CardContent></Card>
        <Card className="col-span-2 sm:col-span-1"><CardContent className="p-4"><div className="flex items-center justify-between text-xs text-muted-foreground">Avg Score <Award className="h-3.5 w-3.5 text-success" /></div><div className="mt-1.5 font-heading text-2xl font-bold tabular-nums">{formatPercentage(avgScore)}</div></CardContent></Card>
      </div>

      {/* Filters */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tests or company..." className="h-10 pl-9" />
        </div>
        <select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)} className="h-10 rounded-md border border-input bg-surface px-3 text-sm text-foreground">
          <option value="all">All Formats</option>
          {MOCK_TEST_FORMATS.map((f) => <option key={f} value={f}>{TEST_FORMAT_LABELS[f]}</option>)}
        </select>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="h-10 rounded-md border border-input bg-surface px-3 text-sm text-foreground">
          <option value="all">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="h-10 rounded-md border border-input bg-surface px-3 text-sm text-foreground">
          <option value="all">All Difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as "latest" | "duration" | "marks")} className="h-10 rounded-md border border-input bg-surface px-3 text-sm text-foreground">
          <option value="latest">Sort: Latest</option>
          <option value="duration">Sort: Shortest Duration</option>
          <option value="marks">Sort: Highest Marks</option>
        </select>
      </div>

      {/* Test Cards */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No published mock tests match"
          description="Check back soon or adjust your category/difficulty filters."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((t) => (
            <article key={t.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-primary/40">
              <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-elevated/30 px-4 py-2.5 text-[11px]">
                <span className="truncate font-semibold uppercase tracking-wide text-muted-foreground">
                  {t.mock_test_categories?.name ?? "Mock Test"}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px]">
                    {TEST_FORMAT_LABELS[inferTestFormat(t.test_format, t.question_count ?? 0, t.coding_count ?? 0)]}
                  </Badge>
                  <Badge variant={t.difficulty === "hard" ? "destructive" : t.difficulty === "medium" ? "warning" : "success"} className="capitalize text-[10px]">
                    {t.difficulty}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                <div>
                  <h2 className="font-heading text-base font-semibold text-foreground">{t.title}</h2>
                  {t.company_name && (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-primary">
                      <Building2 className="h-3.5 w-3.5" /> {t.company_name}
                    </p>
                  )}
                </div>
                {t.description && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{t.description}</p>
                )}
                <div className="mt-auto grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-background/50 p-2.5 text-center text-xs">
                  <div><div className="text-[10px] text-muted-foreground">Questions</div><div className="font-semibold tabular-nums">{t.question_count ?? 0}</div></div>
                  <div><div className="text-[10px] text-muted-foreground">Marks</div><div className="font-semibold tabular-nums">{t.total_marks}</div></div>
                  <div><div className="text-[10px] text-muted-foreground">Duration</div><div className="inline-flex items-center gap-1 font-semibold tabular-nums"><Clock className="h-3 w-3" />{t.duration_minutes}m</div></div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border/60 bg-elevated/20 px-4 py-3 sm:px-5">
                <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1.5">
                  {t.password_protected && <Lock className="h-3 w-3 text-warning" />}
                  {t.negative_marking_enabled ? "Negative marking ON" : "No negative marking"}
                  {(t.coding_count ?? 0) > 0 ? ` · ${t.coding_count} coding` : ""}
                </span>
                <Button variant="forest" size="sm" asChild>
                  <Link href={`/mock-tests/${t.id}`}>
                    Open Test <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Recent Attempts */}
      {recentAttempts.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b border-border px-4 py-3 font-heading text-sm font-semibold">Recent Attempts</div>
          <div className="divide-y divide-border">
            {recentAttempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <div>
                  <div className="font-medium text-foreground">{a.mock_tests?.title ?? "Mock Test"}</div>
                  <div className="text-[11px] text-muted-foreground">{formatDate(a.started_at)}</div>
                </div>
                <div className="flex items-center gap-2">
                  {a.status === "in_progress" ? (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/mock-tests/${a.mock_test_id}/attempt/${a.id}`}>Resume</Link>
                    </Button>
                  ) : (
                    <>
                      <Badge variant={a.passed ? "success" : "destructive"} className="tabular-nums">
                        {formatPercentage(a.percentage)} · {a.passed ? "Passed" : "Failed"}
                      </Badge>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/mock-tests/${a.mock_test_id}/result/${a.id}`}>Report</Link>
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
