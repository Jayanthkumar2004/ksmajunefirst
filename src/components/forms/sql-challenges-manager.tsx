"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeSlug } from "@/lib/utils";

interface SqlChallengeRow {
  id: string;
  title: string;
  difficulty: string;
  total_marks: number;
  is_published: boolean;
  schema_sql: string;
}

export function SqlChallengesManager({ initialChallenges }: { initialChallenges: SqlChallengeRow[] }) {
  const [items, setItems] = useState(initialChallenges);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [schemaSql, setSchemaSql] = useState("CREATE TABLE students (id INT, name TEXT, score INT);");
  const [expectedJson, setExpectedJson] = useState('[{"name":"Aarav","score":92}]');
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [marks, setMarks] = useState("20");
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedExpected: unknown = [];
    try {
      parsedExpected = JSON.parse(expectedJson);
    } catch {
      toast.error("Expected result must be valid JSON array");
      return;
    }
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("sql_challenges")
        .insert({
          title: title.trim(),
          slug: `${safeSlug(title)}-${Date.now().toString(36).slice(-4)}`,
          description: description.trim(),
          schema_sql: schemaSql,
          expected_result_json: parsedExpected,
          difficulty,
          total_marks: Number(marks) || 20,
          is_published: false,
        })
        .select("id, title, difficulty, total_marks, is_published, schema_sql")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to create SQL challenge");
        return;
      }
      setItems((prev) => [data as SqlChallengeRow, ...prev]);
      setTitle("");
      setDescription("");
      toast.success("SQL challenge created");
    } finally {
      setBusy(false);
    }
  };

  const publish = async (id: string, nextPub: boolean) => {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.from("sql_challenges").update({ is_published: nextPub }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, is_published: nextPub } : x)));
    toast.success(nextPub ? "SQL challenge published" : "SQL challenge unpublished");
  };

  const archive = async (id: string) => {
    if (!window.confirm("Archive this SQL challenge?")) return;
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase
      .from("sql_challenges")
      .update({ is_published: false, archived_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== id));
    toast.success("SQL challenge archived");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-4 text-xs text-foreground">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>
          <strong>Security policy:</strong> Student SQL queries are NEVER executed against the production Supabase database. Connect an isolated read-only SQL sandbox container (e.g. Judge0 SQLite / ephemeral Postgres) before enabling live evaluation.
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-royal-100/80 lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Create SQL Challenge</CardTitle>
            <CardDescription>Define table schema, prompt, and expected JSON rows.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="space-y-3">
              <Input required placeholder="Challenge title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Textarea required placeholder="Problem statement..." value={description} onChange={(e) => setDescription(e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={difficulty} onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
                <Input type="number" min={1} value={marks} onChange={(e) => setMarks(e.target.value)} placeholder="Marks" />
              </div>
              <div>
                <Label className="text-xs">Schema SQL</Label>
                <Textarea className="font-mono text-xs" rows={3} value={schemaSql} onChange={(e) => setSchemaSql(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Expected Result Rows (JSON)</Label>
                <Textarea className="font-mono text-xs" rows={3} value={expectedJson} onChange={(e) => setExpectedJson(e.target.value)} />
              </div>
              <Button type="submit" variant="royal" className="w-full" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save SQL Challenge
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-3 lg:col-span-7">
          {items.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">No SQL challenges created yet.</Card>
          ) : (
            items.map((c) => (
              <Card key={c.id} className="border-royal-100/80">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-heading font-semibold text-royal-950">{c.title}</span>
                      <Badge variant={c.is_published ? "success" : "warning"}>{c.is_published ? "Published" : "Draft"}</Badge>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground capitalize">{c.difficulty} · {c.total_marks} marks</div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => void publish(c.id, !c.is_published)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {c.is_published ? "Unpublish" : "Publish"}
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => void archive(c.id)}>
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
