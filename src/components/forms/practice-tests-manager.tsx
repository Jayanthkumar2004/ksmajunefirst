"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Archive, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeSlug } from "@/lib/utils";

interface PracticeRow {
  id: string;
  title: string;
  category: string;
  difficulty: string;
  test_type?: string;
  time_limit_minutes: number | null;
  total_marks?: number;
  status?: string;
  is_published: boolean;
}

export function PracticeTestsManager({ initialTests }: { initialTests: PracticeRow[] }) {
  const [tests, setTests] = useState(initialTests);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Python");
  const [testType, setTestType] = useState("practice");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [duration, setDuration] = useState("15");
  const [totalMarks, setTotalMarks] = useState("20");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("practice_sets")
        .insert({
          title: title.trim(),
          slug: `${safeSlug(title)}-${Date.now().toString(36).slice(-4)}`,
          category,
          test_type: testType,
          difficulty,
          description: description.trim() || null,
          time_limit_minutes: Number(duration) || null,
          total_marks: Number(totalMarks) || 10,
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
      toast.success("Practice test created as draft");
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (id: string, status: "published" | "archived") => {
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
    setTests((prev) => prev.map((t) => (t.id === id ? { ...t, status, is_published: status === "published" } : t)));
    toast.success(`Test ${status}`);
  };

  const removeDraft = async (row: PracticeRow) => {
    if (row.is_published) {
      toast.error("Archive published tests to preserve student attempt history.");
      return;
    }
    if (!window.confirm(`Delete draft test "${row.title}"?`)) return;
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.from("practice_sets").delete().eq("id", row.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setTests((prev) => prev.filter((t) => t.id !== row.id));
    toast.success("Draft test deleted");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Create Practice Test</CardTitle>
          <CardDescription>Daily challenges, aptitude, DSA, SQL, and topic-wise drills.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="space-y-3">
            <Input required placeholder="Test title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={testType} onChange={(e) => setTestType(e.target.value)}>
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
              <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={difficulty} onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}>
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
            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create Test
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3 lg:col-span-8">
        {tests.map((t) => (
          <Card key={t.id} className="border-royal-100/80">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-heading font-semibold text-royal-950">{t.title}</span>
                  <Badge variant={t.is_published ? "success" : t.status === "archived" ? "destructive" : "warning"}>
                    {t.status ?? (t.is_published ? "published" : "draft")}
                  </Badge>
                  <Badge variant="outline" className="capitalize">{(t.test_type ?? "practice").replace(/_/g, " ")}</Badge>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t.category} · {t.difficulty} · {t.time_limit_minutes ?? "Untimed"} min · {t.total_marks ?? 10} marks
                </div>
              </div>
              <div className="flex gap-1.5">
                {!t.is_published && t.status !== "archived" && (
                  <Button size="sm" variant="outline" onClick={() => void setStatus(t.id, "published")}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Publish
                  </Button>
                )}
                {t.status !== "archived" && (
                  <Button size="icon" variant="ghost" title="Archive" onClick={() => void setStatus(t.id, "archived")}>
                    <Archive className="h-4 w-4 text-amber-600" />
                  </Button>
                )}
                {!t.is_published && (
                  <Button size="icon" variant="ghost" title="Delete draft" onClick={() => void removeDraft(t)}>
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
