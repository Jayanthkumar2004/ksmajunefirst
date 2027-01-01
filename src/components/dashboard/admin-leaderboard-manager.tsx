"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Award,
  Building2,
  Code2,
  Coins,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Trophy,
  Undo2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/ui/user-avatar";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import { MockTestLeaderboardPanel } from "@/components/mock-tests/mock-test-leaderboard-panel";
import { formatDateTime, formatPercentage } from "@/lib/utils";
import type { LeaderboardEntry } from "@/types/domain";

export type ManagedMetric = "points" | "avg_exam_percentage" | "coding_solved";

export interface ManualPointEntry {
  id: string;
  student_id: string;
  event_type: string;
  points: number;
  description: string | null;
  created_at: string;
}

export interface StudentMetricRow {
  student_id: string;
  full_name: string;
  avatar_url: string | null;
  auto_points: number;
  auto_avg_exam_percentage: number;
  auto_coding_solved: number;
  points_override: number | null;
  avg_exam_percentage_override: number | null;
  coding_solved_override: number | null;
  completed_assignments: number;
  badge_count: number;
}

function metricLabel(metric: ManagedMetric): string {
  if (metric === "points") return "Points";
  if (metric === "avg_exam_percentage") return "Average Exam %";
  return "Coding Solved";
}

export function AdminLeaderboardManager({
  entries,
  students: initialStudents,
  manualPoints: initialManualPoints,
  migrationRequired,
  currentUserId = "",
}: {
  entries: LeaderboardEntry[];
  students: StudentMetricRow[];
  manualPoints: ManualPointEntry[];
  migrationRequired: boolean;
  currentUserId?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"rankings" | "mock_tests" | ManagedMetric>("rankings");
  const [students, setStudents] = useState(initialStudents);
  const [manualPoints, setManualPoints] = useState(initialManualPoints);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  // Edit exact metric modal
  const [editTarget, setEditTarget] = useState<{
    student: StudentMetricRow;
    metric: ManagedMetric;
  } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Add bonus points modal
  const [addTarget, setAddTarget] = useState<StudentMetricRow | null>(null);
  const [addAmount, setAddAmount] = useState("10");
  const [addDesc, setAddDesc] = useState("");

  // Inspect manual point entries modal
  const [entriesTarget, setEntriesTarget] = useState<StudentMetricRow | null>(null);

  // Explicit confirmation modal for reset / reset_all / remove_override / delete_manual_point
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "reset_single"; student: StudentMetricRow; metric: ManagedMetric }
    | { kind: "reset_all"; metric: ManagedMetric }
    | { kind: "remove_override"; student: StudentMetricRow; metric: ManagedMetric }
    | { kind: "delete_manual_point"; tx: ManualPointEntry; studentName: string }
    | null
  >(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.full_name.toLowerCase().includes(q));
  }, [students, search]);

  const manualByStudent = useMemo(() => {
    const map = new Map<string, ManualPointEntry[]>();
    for (const tx of manualPoints) {
      const list = map.get(tx.student_id) ?? [];
      list.push(tx);
      map.set(tx.student_id, list);
    }
    return map;
  }, [manualPoints]);

  const openEdit = (student: StudentMetricRow, metric: ManagedMetric) => {
    const current =
      metric === "points"
        ? student.points_override ?? student.auto_points
        : metric === "avg_exam_percentage"
          ? student.avg_exam_percentage_override ?? student.auto_avg_exam_percentage
          : student.coding_solved_override ?? student.auto_coding_solved;
    setEditTarget({ student, metric });
    setEditValue(String(current));
    setEditNotes("");
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const num = Number(editValue);
    if (Number.isNaN(num)) {
      toast.error("Enter a valid number.");
      return;
    }
    if (editTarget.metric === "points" && (!Number.isInteger(num) || num < 0)) {
      toast.error("Points must be a non-negative whole number.");
      return;
    }
    if (editTarget.metric === "avg_exam_percentage" && (num < 0 || num > 100)) {
      toast.error("Average Exam % must be between 0 and 100.");
      return;
    }
    if (editTarget.metric === "coding_solved" && (!Number.isInteger(num) || num < 0)) {
      toast.error("Coding Solved must be a non-negative whole number.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/admin/leaderboard/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_metric",
          studentId: editTarget.student.student_id,
          metric: editTarget.metric,
          value: num,
          notes: editNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Update failed");
        return;
      }

      const key =
        editTarget.metric === "points"
          ? "points_override"
          : editTarget.metric === "avg_exam_percentage"
            ? "avg_exam_percentage_override"
            : "coding_solved_override";
      const storedVal =
        editTarget.metric === "avg_exam_percentage" ? Number(num.toFixed(2)) : Math.round(num);

      setStudents((prev) =>
        prev.map((row) =>
          row.student_id === editTarget.student.student_id
            ? { ...row, [key]: storedVal }
            : row,
        ),
      );
      setEditTarget(null);
      toast.success(data.message || "Metric updated");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAddPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addTarget) return;
    const amt = Number(addAmount);
    if (!Number.isInteger(amt) || amt < 1) {
      toast.error("Enter a positive whole number of points.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/admin/leaderboard/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_points",
          studentId: addTarget.student_id,
          amount: amt,
          description: addDesc.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to add points");
        return;
      }

      setStudents((prev) =>
        prev.map((row) =>
          row.student_id === addTarget.student_id
            ? {
                ...row,
                auto_points: row.auto_points + amt,
                points_override:
                  row.points_override !== null ? row.points_override + amt : null,
              }
            : row,
        ),
      );
      if (data.transaction) {
        setManualPoints((prev) => [data.transaction as ManualPointEntry, ...prev]);
      }
      setAddTarget(null);
      setAddAmount("10");
      setAddDesc("");
      toast.success(data.message || "Points added");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction.kind === "delete_manual_point") {
        const res = await fetch("/api/admin/leaderboard/metrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "delete_manual_point",
            transactionId: confirmAction.tx.id,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || "Delete failed");
          return;
        }
        setManualPoints((prev) => prev.filter((x) => x.id !== confirmAction.tx.id));
        setStudents((prev) =>
          prev.map((row) =>
            row.student_id === confirmAction.tx.student_id
              ? { ...row, auto_points: row.auto_points - Number(confirmAction.tx.points) }
              : row,
          ),
        );
        setConfirmAction(null);
        toast.success(data.message || "Manual entry deleted");
        router.refresh();
        return;
      }

      const body =
        confirmAction.kind === "reset_all"
          ? { action: "reset_all", metric: confirmAction.metric }
          : {
              action: confirmAction.kind,
              studentId: confirmAction.student.student_id,
              metric: confirmAction.metric,
            };

      const res = await fetch("/api/admin/leaderboard/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Operation failed");
        return;
      }

      const colKey =
        confirmAction.metric === "points"
          ? "points_override"
          : confirmAction.metric === "avg_exam_percentage"
            ? "avg_exam_percentage_override"
            : "coding_solved_override";

      if (confirmAction.kind === "reset_all") {
        setStudents((prev) => prev.map((row) => ({ ...row, [colKey]: 0 })));
      } else if (confirmAction.kind === "reset_single") {
        setStudents((prev) =>
          prev.map((row) =>
            row.student_id === confirmAction.student.student_id
              ? { ...row, [colKey]: 0 }
              : row,
          ),
        );
      } else if (confirmAction.kind === "remove_override") {
        setStudents((prev) =>
          prev.map((row) =>
            row.student_id === confirmAction.student.student_id
              ? { ...row, [colKey]: null }
              : row,
          ),
        );
      }

      setConfirmAction(null);
      toast.success(data.message || "Updated successfully");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const renderMetricSection = (metric: ManagedMetric) => {
    const label = metricLabel(metric);
    return (
      <Card className="border-border">
        <CardHeader className="flex flex-col gap-3 border-b border-border sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <CardTitle className="text-base">{label} Management</CardTitle>
            <CardDescription className="text-xs">
              {metric === "points" &&
                "Add bonus points, set exact point values, reset to 0, or remove overrides to restore automatic ledger totals."}
              {metric === "avg_exam_percentage" &&
                "Manually set (0–100%), reset, or remove overrides to restore exact percentages calculated from released exam results."}
              {metric === "coding_solved" &&
                "Manually set (whole number ≥ 0), reset, or remove overrides to restore counts from accepted coding submissions."}
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="w-full shrink-0 sm:w-auto"
            disabled={busy || migrationRequired || students.length === 0}
            onClick={() => setConfirmAction({ kind: "reset_all", metric })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All {label}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4 pt-4">
          <div className="relative max-w-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="h-9 pl-9 text-xs"
              placeholder="Search student by name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2.5 pr-4">Student</th>
                  <th className="py-2.5 pr-4">Current {label}</th>
                  <th className="py-2.5 pr-4">Source</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-muted-foreground">
                      No students match your search.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => {
                    const autoVal =
                      metric === "points"
                        ? s.auto_points
                        : metric === "avg_exam_percentage"
                          ? s.auto_avg_exam_percentage
                          : s.auto_coding_solved;
                    const overrideVal =
                      metric === "points"
                        ? s.points_override
                        : metric === "avg_exam_percentage"
                          ? s.avg_exam_percentage_override
                          : s.coding_solved_override;
                    const effectiveVal = overrideVal !== null ? overrideVal : autoVal;
                    const isOverridden = overrideVal !== null;
                    const formatVal = (v: number) =>
                      metric === "avg_exam_percentage" ? formatPercentage(v) : String(v);
                    const studentManualEntries = manualByStudent.get(s.student_id) ?? [];

                    return (
                      <tr key={s.student_id} className="hover:bg-elevated/35">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar src={s.avatar_url} name={s.full_name} size="sm" />
                            <span className="font-medium text-foreground">{s.full_name}</span>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="font-heading text-base font-bold tabular-nums text-primary">
                            {formatVal(effectiveVal)}
                          </span>
                          {isOverridden && (
                            <span className="ml-2 text-[11px] text-muted-foreground">
                              (Auto: {formatVal(autoVal)})
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          {isOverridden ? (
                            <Badge variant="warning">Manual Override</Badge>
                          ) : (
                            <Badge variant="outline">Auto Calculated</Badge>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {metric === "points" && (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2.5 text-xs"
                                  disabled={busy}
                                  onClick={() => {
                                    setAddTarget(s);
                                    setAddAmount("10");
                                    setAddDesc("");
                                  }}
                                >
                                  <Plus className="h-3 w-3" /> Add
                                </Button>
                                {studentManualEntries.length > 0 && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => setEntriesTarget(s)}
                                  >
                                    <ListChecks className="h-3 w-3" /> Entries ({studentManualEntries.length})
                                  </Button>
                                )}
                              </>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={busy || migrationRequired}
                              onClick={() => openEdit(s, metric)}
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={busy || migrationRequired || effectiveVal === 0}
                              onClick={() =>
                                setConfirmAction({ kind: "reset_single", student: s, metric })
                              }
                            >
                              <RotateCcw className="h-3 w-3" /> Reset
                            </Button>
                            {isOverridden && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-primary"
                                disabled={busy}
                                title="Remove manual override and restore automatic calculation"
                                onClick={() =>
                                  setConfirmAction({
                                    kind: "remove_override",
                                    student: s,
                                    metric,
                                  })
                                }
                              >
                                <Undo2 className="h-3 w-3" /> Restore Auto
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <div className="font-semibold">Run migration 0014 to activate independent overrides</div>
            <p className="text-muted-foreground">
              Execute{" "}
              <code className="rounded bg-background/70 px-1 py-0.5">
                supabase/migrations/0014_leaderboard_metric_overrides.sql
              </code>{" "}
              in Supabase SQL Editor to enable setting, resetting, and restoring Points, Average Exam %, and Coding Solved independently.
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <Button
          type="button"
          size="sm"
          variant={tab === "rankings" ? "royal" : "outline"}
          onClick={() => setTab("rankings")}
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
        <Button
          type="button"
          size="sm"
          variant={tab === "points" ? "royal" : "outline"}
          onClick={() => setTab("points")}
        >
          <Coins className="h-4 w-4" /> Points Management
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "avg_exam_percentage" ? "royal" : "outline"}
          onClick={() => setTab("avg_exam_percentage")}
        >
          <Award className="h-4 w-4" /> Average Exam %
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "coding_solved" ? "royal" : "outline"}
          onClick={() => setTab("coding_solved")}
        >
          <Code2 className="h-4 w-4" /> Coding Solved
        </Button>
      </div>

      {tab === "rankings" ? (
        <LeaderboardTable entries={entries} scopeLabel="Global" />
      ) : tab === "mock_tests" ? (
        <MockTestLeaderboardPanel currentUserId={currentUserId} showAdminStats />
      ) : (
        renderMetricSection(tab)
      )}

      {/* MODAL: EDIT EXACT VALUE */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
              <div>
                <CardTitle className="text-base">
                  Edit {metricLabel(editTarget.metric)}
                </CardTitle>
                <CardDescription>{editTarget.student.full_name}</CardDescription>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <div>
                  <Label className="text-xs">
                    {editTarget.metric === "points" && "Exact Points (whole number ≥ 0)"}
                    {editTarget.metric === "avg_exam_percentage" && "Exact Average Exam % (0 to 100)"}
                    {editTarget.metric === "coding_solved" && "Exact Coding Solved Count (whole number ≥ 0)"}
                  </Label>
                  <Input
                    required
                    type="number"
                    min={0}
                    max={editTarget.metric === "avg_exam_percentage" ? 100 : undefined}
                    step={editTarget.metric === "avg_exam_percentage" ? "0.01" : "1"}
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Audit Note (optional)</Label>
                  <Input
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Reason for manual adjustment..."
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  This sets a manual override for{" "}
                  <strong>{metricLabel(editTarget.metric)}</strong> only. You can remove the
                  override anytime to restore the automatic calculation.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setEditTarget(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="royal" size="sm" disabled={busy}>
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Save Value
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL: ADD BONUS POINTS */}
      {addTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
              <div>
                <CardTitle className="text-base">Add Points</CardTitle>
                <CardDescription>{addTarget.full_name}</CardDescription>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setAddTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-4">
              <form onSubmit={handleAddPoints} className="space-y-3">
                <div>
                  <Label className="text-xs">Points to Add (whole number &ge; 1)</Label>
                  <Input
                    required
                    type="number"
                    min={1}
                    step={1}
                    value={addAmount}
                    onChange={(e) => setAddAmount(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">Description / Reason</Label>
                  <Input
                    value={addDesc}
                    onChange={(e) => setAddDesc(e.target.value)}
                    placeholder="e.g. Live quiz bonus"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setAddTarget(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="royal" size="sm" disabled={busy}>
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Add Points
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL: MANUAL POINT ENTRIES (VIEW & DELETE) */}
      {entriesTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="custom-scrollbar max-h-[85vh] w-full max-w-lg overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-3">
              <div>
                <CardTitle className="text-base">Manual Point Entries</CardTitle>
                <CardDescription>{entriesTarget.full_name}</CardDescription>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEntriesTarget(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-4">
              {(manualByStudent.get(entriesTarget.student_id) ?? []).length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No manual bonus or reset entries for this student.
                </p>
              ) : (
                (manualByStudent.get(entriesTarget.student_id) ?? []).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-foreground">
                        {tx.description || tx.event_type}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatDateTime(tx.created_at)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant={tx.points >= 0 ? "success" : "destructive"} className="tabular-nums">
                        {tx.points >= 0 ? `+${tx.points}` : tx.points}
                      </Badge>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        disabled={busy}
                        title="Delete manual entry"
                        onClick={() =>
                          setConfirmAction({
                            kind: "delete_manual_point",
                            tx,
                            studentName: entriesTarget.full_name,
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* MODAL: EXPLICIT CONFIRMATION */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <Card className="w-full max-w-md border-destructive/40">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/15 text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <CardTitle className="text-base">
                  {confirmAction.kind === "reset_all" &&
                    `Reset ALL Students' ${metricLabel(confirmAction.metric)}?`}
                  {confirmAction.kind === "reset_single" &&
                    `Reset ${metricLabel(confirmAction.metric)}?`}
                  {confirmAction.kind === "remove_override" &&
                    `Restore Automatic ${metricLabel(confirmAction.metric)}?`}
                  {confirmAction.kind === "delete_manual_point" &&
                    "Delete Manual Points Entry?"}
                </CardTitle>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              {confirmAction.kind === "reset_all" && (
                <p>
                  This will reset{" "}
                  <strong className="text-foreground">
                    {metricLabel(confirmAction.metric)}
                  </strong>{" "}
                  to <strong className="text-foreground">0</strong> for{" "}
                  <strong className="text-foreground">ALL {students.length} students</strong>. Other
                  metrics will not be affected.
                </p>
              )}
              {confirmAction.kind === "reset_single" && (
                <p>
                  This will reset{" "}
                  <strong className="text-foreground">{confirmAction.student.full_name}</strong>
                  &apos;s{" "}
                  <strong className="text-foreground">
                    {metricLabel(confirmAction.metric)}
                  </strong>{" "}
                  to <strong className="text-foreground">0</strong>. Other metrics will not change.
                </p>
              )}
              {confirmAction.kind === "remove_override" && (
                <p>
                  This removes the manual override on{" "}
                  <strong className="text-foreground">{confirmAction.student.full_name}</strong>
                  &apos;s{" "}
                  <strong className="text-foreground">
                    {metricLabel(confirmAction.metric)}
                  </strong>{" "}
                  and immediately restores the automatically calculated value.
                </p>
              )}
              {confirmAction.kind === "delete_manual_point" && (
                <p>
                  Delete manual points entry (
                  <strong className="tabular-nums text-foreground">
                    {confirmAction.tx.points >= 0
                      ? `+${confirmAction.tx.points}`
                      : confirmAction.tx.points}{" "}
                    pts
                  </strong>
                  ) for <strong className="text-foreground">{confirmAction.studentName}</strong>?
                </p>
              )}
              <p className="rounded-lg border border-border bg-elevated/40 p-2.5 text-xs">
                Historical exam attempts, coding submissions, assignments, and badges are never
                deleted. This action is audit logged.
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmAction(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={confirmAction.kind === "remove_override" ? "royal" : "destructive"}
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleConfirm()}
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirm
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
