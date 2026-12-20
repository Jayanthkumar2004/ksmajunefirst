"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  CheckCircle2,
  EyeOff,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeSlug } from "@/lib/utils";

export interface PracticeQuestionOption {
  id: string;
  prompt: string;
  question_type: string;
  difficulty: string;
  topic: string | null;
}

export interface PracticeRow {
  id: string;
  title: string;
  category: string;
  description: string | null;
  difficulty: string;
  test_type?: string;
  time_limit_minutes: number | null;
  total_marks?: number;
  status?: string;
  is_published: boolean;
  question_ids?: string[] | null;
}

export function PracticeTestsManager({
  initialTests,
  questions = [],
}: {
  initialTests: PracticeRow[];
  questions?: PracticeQuestionOption[];
}) {
  const [tests, setTests] = useState(initialTests);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Create form state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Python");
  const [testType, setTestType] = useState("practice");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [duration, setDuration] = useState("15");
  const [totalMarks, setTotalMarks] = useState("20");
  const [description, setDescription] = useState("");
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<PracticeRow | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eCategory, setECategory] = useState("");
  const [eTestType, setETestType] = useState("practice");
  const [eDifficulty, setEDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [eDuration, setEDuration] = useState("");
  const [eTotalMarks, setETotalMarks] = useState("10");
  const [eDescription, setEDescription] = useState("");
  const [eStatus, setEStatus] = useState<"draft" | "published" | "archived">("draft");
  const [eQIds, setEQIds] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  const toggleCreateQ = (id: string) => {
    setSelectedQIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleEditQ = (id: string) => {
    setEQIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("practice_sets")
        .insert({
          title: title.trim(),
          slug: `${safeSlug(title)}-${Date.now().toString(36).slice(-4)}`,
          category: category.trim() || "General",
          test_type: testType,
          difficulty,
          description: description.trim() || null,
          time_limit_minutes: duration ? Number(duration) : null,
          total_marks: Number(totalMarks) || 10,
          question_ids: selectedQIds,
          question_count: selectedQIds.length,
          is_daily_challenge: testType === "daily_challenge",
          is_published: false,
          status: "draft",
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to create practice test");
        return;
      }
      setTests((prev) => [data as PracticeRow, ...prev]);
      setTitle("");
      setDescription("");
      setSelectedQIds([]);
      toast.success("Practice test created as draft");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (t: PracticeRow) => {
    setEditing(t);
    setETitle(t.title);
    setECategory(t.category);
    setETestType(t.test_type ?? "practice");
    setEDifficulty((t.difficulty as "easy" | "medium" | "hard") || "easy");
    setEDuration(t.time_limit_minutes != null ? String(t.time_limit_minutes) : "");
    setETotalMarks(String(t.total_marks ?? 10));
    setEDescription(t.description ?? "");
    const resolvedStatus =
      t.status === "archived"
        ? "archived"
        : t.is_published || t.status === "published"
          ? "published"
          : "draft";
    setEStatus(resolvedStatus);
    setEQIds([...(t.question_ids ?? [])]);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !eTitle.trim()) return;
    setSavingEdit(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("practice_sets")
        .update({
          title: eTitle.trim(),
          category: eCategory.trim() || "General",
          test_type: eTestType,
          difficulty: eDifficulty,
          description: eDescription.trim() || null,
          time_limit_minutes: eDuration ? Number(eDuration) : null,
          total_marks: Math.max(1, Number(eTotalMarks) || 10),
          question_ids: eQIds,
          question_count: eQIds.length,
          is_daily_challenge: eTestType === "daily_challenge",
          status: eStatus,
          is_published: eStatus === "published",
          archived_at: eStatus === "archived" ? new Date().toISOString() : null,
        })
        .eq("id", editing.id)
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to update practice test");
        return;
      }
      setTests((prev) => prev.map((row) => (row.id === editing.id ? (data as PracticeRow) : row)));
      setEditing(null);
      toast.success("Practice test updated");
    } finally {
      setSavingEdit(false);
    }
  };

  const setStatus = async (id: string, status: "draft" | "published" | "archived") => {
    setBusyId(id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("practice_sets")
        .update({
          status,
          is_published: status === "published",
          archived_at: status === "archived" ? new Date().toISOString() : null,
        })
        .eq("id", id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setTests((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, status, is_published: status === "published" } : t,
        ),
      );
      toast.success(`Practice test ${status}`);
    } finally {
      setBusyId(null);
    }
  };

  const removeTest = async (row: PracticeRow) => {
    const confirmMsg = row.is_published
      ? `Delete published test "${row.title}"? (Consider archiving instead if students already attempted it.)`
      : `Delete practice test "${row.title}"?`;
    if (!window.confirm(confirmMsg)) return;
    setBusyId(row.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("practice_sets").delete().eq("id", row.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setTests((prev) => prev.filter((t) => t.id !== row.id));
      toast.success("Practice test deleted");
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tests.filter((t) => {
      const resolvedStatus =
        t.status === "archived"
          ? "archived"
          : t.is_published || t.status === "published"
            ? "published"
            : "draft";
      const matchesStatus = statusFilter === "all" || resolvedStatus === statusFilter;
      const matchesQuery =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.test_type ?? "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [tests, search, statusFilter]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-primary" /> Create Practice Test
          </CardTitle>
          <CardDescription>Daily challenges, aptitude, DSA, SQL, and topic-wise drills.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="space-y-3">
            <Input required placeholder="Test title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <select className="h-9 rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={testType} onChange={(e) => setTestType(e.target.value)}>
                <option value="practice">Practice</option>
                <option value="daily_challenge">Daily Challenge</option>
                <option value="weekly_test">Weekly Test</option>
                <option value="aptitude">Aptitude</option>
                <option value="reasoning">Reasoning</option>
                <option value="programming">Programming</option>
                <option value="sql">SQL</option>
                <option value="dsa">DSA</option>
                <option value="topic_wise">Topic-wise</option>
                <option value="random">Random Mix</option>
              </select>
              <select className="h-9 rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={difficulty} onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <Input placeholder="Category (e.g. Python, SQL, Arrays)" value={category} onChange={(e) => setCategory(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Duration (min)</Label><Input type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} /></div>
              <div><Label className="text-xs">Total Marks</Label><Input type="number" min={1} value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)} /></div>
            </div>
            <Textarea placeholder="Instructions / focus topics" value={description} onChange={(e) => setDescription(e.target.value)} />

            {questions.length > 0 && (
              <div className="space-y-1.5 rounded-md border border-border p-2.5">
                <div className="text-xs font-semibold text-foreground">
                  Link Questions ({selectedQIds.length})
                </div>
                <div className="custom-scrollbar max-h-36 space-y-1 overflow-y-auto">
                  {questions.map((q) => (
                    <label key={q.id} className="flex cursor-pointer items-start gap-2 rounded p-1 text-xs hover:bg-elevated">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={selectedQIds.includes(q.id)}
                        onChange={() => toggleCreateQ(q.id)}
                      />
                      <span className="line-clamp-1">{q.prompt}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Create Test
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="w-56 pl-9"
              placeholder="Search practice tests..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="space-y-3">
          {filtered.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No matching practice tests found.
            </Card>
          ) : (
            filtered.map((t) => {
              const resolvedStatus =
                t.status === "archived"
                  ? "archived"
                  : t.is_published || t.status === "published"
                    ? "published"
                    : "draft";
              return (
                <Card key={t.id} className="border-royal-100/80">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading font-semibold text-foreground">{t.title}</span>
                        <Badge
                          variant={
                            resolvedStatus === "published"
                              ? "success"
                              : resolvedStatus === "archived"
                                ? "destructive"
                                : "warning"
                          }
                          className="capitalize"
                        >
                          {resolvedStatus}
                        </Badge>
                        <Badge variant="outline" className="capitalize">
                          {(t.test_type ?? "practice").replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t.category} · {t.difficulty} · {t.time_limit_minutes ?? "Untimed"} min ·{" "}
                        {t.total_marks ?? 10} marks ·{" "}
                        <strong className="text-foreground">
                          {(t.question_ids ?? []).length} question(s)
                        </strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Edit practice test"
                        onClick={() => openEdit(t)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {resolvedStatus !== "published" && resolvedStatus !== "archived" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === t.id}
                          onClick={() => void setStatus(t.id, "published")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Publish
                        </Button>
                      )}
                      {resolvedStatus === "published" && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Unpublish (move to draft)"
                          disabled={busyId === t.id}
                          onClick={() => void setStatus(t.id, "draft")}
                        >
                          <EyeOff className="h-3.5 w-3.5 text-warning" />
                        </Button>
                      )}
                      {resolvedStatus === "archived" ? (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Restore to draft"
                          disabled={busyId === t.id}
                          onClick={() => void setStatus(t.id, "draft")}
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-primary" />
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title="Archive"
                          disabled={busyId === t.id}
                          onClick={() => void setStatus(t.id, "archived")}
                        >
                          <Archive className="h-3.5 w-3.5 text-warning" />
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Delete test"
                        disabled={busyId === t.id}
                        onClick={() => void removeTest(t)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Practice Test</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditing(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEdit} className="space-y-3">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={eTitle} onChange={(e) => setETitle(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">Type</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={eTestType} onChange={(e) => setETestType(e.target.value)}>
                      <option value="practice">Practice</option>
                      <option value="daily_challenge">Daily Challenge</option>
                      <option value="weekly_test">Weekly Test</option>
                      <option value="aptitude">Aptitude</option>
                      <option value="reasoning">Reasoning</option>
                      <option value="programming">Programming</option>
                      <option value="sql">SQL</option>
                      <option value="dsa">DSA</option>
                      <option value="topic_wise">Topic-wise</option>
                      <option value="random">Random Mix</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Difficulty</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={eDifficulty} onChange={(e) => setEDifficulty(e.target.value as "easy" | "medium" | "hard")}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Status</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={eStatus} onChange={(e) => setEStatus(e.target.value as "draft" | "published" | "archived")}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">Category</Label>
                    <Input value={eCategory} onChange={(e) => setECategory(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Duration (min)</Label>
                    <Input type="number" min={1} placeholder="Untimed" value={eDuration} onChange={(e) => setEDuration(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Total Marks</Label>
                    <Input type="number" min={1} value={eTotalMarks} onChange={(e) => setETotalMarks(e.target.value)} />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Description / Instructions</Label>
                  <Textarea rows={3} value={eDescription} onChange={(e) => setEDescription(e.target.value)} />
                </div>

                {questions.length > 0 && (
                  <div className="space-y-1.5 rounded-md border border-border p-3">
                    <div className="text-xs font-semibold text-foreground">
                      Linked Questions ({eQIds.length})
                    </div>
                    <div className="custom-scrollbar max-h-44 space-y-1 overflow-y-auto">
                      {questions.map((q) => (
                        <label key={q.id} className="flex cursor-pointer items-start gap-2 rounded p-1.5 text-xs hover:bg-elevated">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={eQIds.includes(q.id)}
                            onChange={() => toggleEditQ(q.id)}
                          />
                          <span className="line-clamp-2 flex-1">
                            {q.prompt}{" "}
                            <span className="text-muted-foreground">
                              ({q.question_type.replace(/_/g, " ")} · {q.difficulty})
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={savingEdit}>
                    {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Changes
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
