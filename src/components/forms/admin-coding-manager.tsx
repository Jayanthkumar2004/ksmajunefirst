"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeSlug } from "@/lib/utils";
import type { CodingLanguage, DifficultyLevel } from "@/types/domain";

const ALL_LANGUAGES: CodingLanguage[] = ["python", "java", "c", "cpp", "javascript"];

export interface CodingTestCaseRow {
  id?: string;
  input_data: string;
  expected_output: string;
  is_hidden: boolean;
  weight: number;
  sort_order: number;
}

export interface AdminCodingProblemRow {
  id: string;
  title: string;
  slug: string;
  description: string;
  input_format: string | null;
  output_format: string | null;
  constraints: string | null;
  sample_input: string | null;
  sample_output: string | null;
  explanation: string | null;
  difficulty: DifficultyLevel;
  total_marks: number;
  supported_languages: string[];
  tags: string[];
  is_published: boolean;
  time_limit_seconds: number;
  memory_limit_kb: number;
  starter_code: Record<string, string>;
  coding_test_cases: CodingTestCaseRow[];
}

const DEFAULT_STARTER: Record<CodingLanguage, string> = {
  python: "# Write your solution here\n",
  javascript: 'const fs = require("fs");\n// Write your solution here\n',
  java: "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    // Write your solution here\n  }\n}\n",
  c: "#include <stdio.h>\nint main() {\n  // Write your solution here\n  return 0;\n}\n",
  cpp: "#include <iostream>\nusing namespace std;\nint main() {\n  // Write your solution here\n  return 0;\n}\n",
};

export function AdminCodingManager({
  initialProblems,
}: {
  initialProblems: AdminCodingProblemRow[];
}) {
  const [problems, setProblems] = useState(initialProblems);
  const [search, setSearch] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modal state (shared for create & edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("easy");
  const [totalMarks, setTotalMarks] = useState("25");
  const [languages, setLanguages] = useState<CodingLanguage[]>([...ALL_LANGUAGES]);
  const [inputFormat, setInputFormat] = useState("");
  const [outputFormat, setOutputFormat] = useState("");
  const [constraints, setConstraints] = useState("");
  const [sampleInput, setSampleInput] = useState("");
  const [sampleOutput, setSampleOutput] = useState("");
  const [explanation, setExplanation] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [isPublished, setIsPublished] = useState(true);
  const [testCases, setTestCases] = useState<CodingTestCaseRow[]>([
    { input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 },
  ]);

  const openCreateModal = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setDifficulty("easy");
    setTotalMarks("25");
    setLanguages([...ALL_LANGUAGES]);
    setInputFormat("");
    setOutputFormat("");
    setConstraints("");
    setSampleInput("");
    setSampleOutput("");
    setExplanation("");
    setTagsInput("");
    setIsPublished(false);
    setTestCases([
      { input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (problem: AdminCodingProblemRow) => {
    setEditingId(problem.id);
    setTitle(problem.title);
    setDescription(problem.description);
    setDifficulty(problem.difficulty);
    setTotalMarks(String(problem.total_marks));
    setLanguages(
      problem.supported_languages.length > 0
        ? (problem.supported_languages.filter((l): l is CodingLanguage =>
            ALL_LANGUAGES.includes(l as CodingLanguage),
          ) as CodingLanguage[])
        : [...ALL_LANGUAGES],
    );
    setInputFormat(problem.input_format ?? "");
    setOutputFormat(problem.output_format ?? "");
    setConstraints(problem.constraints ?? "");
    setSampleInput(problem.sample_input ?? "");
    setSampleOutput(problem.sample_output ?? "");
    setExplanation(problem.explanation ?? "");
    setTagsInput((problem.tags ?? []).join(", "));
    setIsPublished(problem.is_published);
    const existingCases = [...(problem.coding_test_cases ?? [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
    );
    setTestCases(
      existingCases.length > 0
        ? existingCases.map((tc, i) => ({
            id: tc.id,
            input_data: tc.input_data ?? "",
            expected_output: tc.expected_output ?? "",
            is_hidden: Boolean(tc.is_hidden),
            weight: Number(tc.weight) || 1,
            sort_order: tc.sort_order ?? i + 1,
          }))
        : [{ input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 }],
    );
    setModalOpen(true);
  };

  const toggleLanguage = (lang: CodingLanguage) => {
    setLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang],
    );
  };

  const addTestCase = (isHidden: boolean) => {
    setTestCases((prev) => [
      ...prev,
      {
        input_data: "",
        expected_output: "",
        is_hidden: isHidden,
        weight: isHidden ? 2 : 1,
        sort_order: prev.length + 1,
      },
    ]);
  };

  const updateTestCase = (idx: number, patch: Partial<CodingTestCaseRow>) => {
    setTestCases((prev) => prev.map((tc, i) => (i === idx ? { ...tc, ...patch } : tc)));
  };

  const removeTestCase = (idx: number) => {
    setTestCases((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error("Title and description are required");
      return;
    }
    if (languages.length === 0) {
      toast.error("Select at least one programming language");
      return;
    }

    const cleanedCases = testCases.filter((tc) => tc.expected_output.trim().length > 0);
    if (cleanedCases.length === 0) {
      toast.error("Add at least one test case with an expected output");
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const basePayload = {
        title: title.trim(),
        description: description.trim(),
        input_format: inputFormat.trim() || null,
        output_format: outputFormat.trim() || null,
        constraints: constraints.trim() || null,
        sample_input: sampleInput.trim() || null,
        sample_output: sampleOutput.trim() || null,
        explanation: explanation.trim() || null,
        difficulty,
        total_marks: Math.max(1, Number(totalMarks) || 25),
        supported_languages: languages,
        tags,
        is_published: isPublished,
      };

      if (editingId) {
        const { data: updated, error } = await supabase
          .from("coding_problems")
          .update(basePayload)
          .eq("id", editingId)
          .select("*")
          .single();

        if (error || !updated) {
          toast.error(error?.message || "Failed to update coding challenge");
          return;
        }

        // Preserve untouched test cases by deleting only removed ones and upserting/inserting the rest.
        const existingProblem = problems.find((p) => p.id === editingId);
        const keptIds = new Set(cleanedCases.map((tc) => tc.id).filter(Boolean));
        const removedIds = (existingProblem?.coding_test_cases ?? [])
          .map((tc) => tc.id)
          .filter((id): id is string => Boolean(id && !keptIds.has(id)));

        if (removedIds.length > 0) {
          const { error: delErr } = await supabase
            .from("coding_test_cases")
            .delete()
            .in("id", removedIds);
          if (delErr) {
            toast.error(`Challenge updated, but failed removing old test case: ${delErr.message}`);
            return;
          }
        }

        for (let i = 0; i < cleanedCases.length; i++) {
          const tc = cleanedCases[i]!;
          const row = {
            problem_id: editingId,
            input_data: tc.input_data,
            expected_output: tc.expected_output,
            is_hidden: tc.is_hidden,
            weight: Math.max(0.5, Number(tc.weight) || 1),
            sort_order: i + 1,
          };
          if (tc.id) {
            const { error: updErr } = await supabase
              .from("coding_test_cases")
              .update(row)
              .eq("id", tc.id);
            if (updErr) {
              toast.error(updErr.message);
              return;
            }
          } else {
            const { error: insErr } = await supabase.from("coding_test_cases").insert(row);
            if (insErr) {
              toast.error(insErr.message);
              return;
            }
          }
        }

        const { data: refreshedCases } = await supabase
          .from("coding_test_cases")
          .select("id, input_data, expected_output, is_hidden, weight, sort_order")
          .eq("problem_id", editingId)
          .order("sort_order");

        const merged: AdminCodingProblemRow = {
          ...(updated as AdminCodingProblemRow),
          coding_test_cases: (refreshedCases ?? []) as CodingTestCaseRow[],
        };
        setProblems((prev) => prev.map((p) => (p.id === editingId ? merged : p)));
        setModalOpen(false);
        toast.success("Coding challenge updated");
      } else {
        const slug = `${safeSlug(title)}-${Date.now().toString(36).slice(-4)}`;
        const { data: created, error } = await supabase
          .from("coding_problems")
          .insert({
            ...basePayload,
            slug,
            starter_code: DEFAULT_STARTER,
          })
          .select("*")
          .single();

        if (error || !created) {
          toast.error(error?.message || "Failed to create coding challenge");
          return;
        }

        const rowsToInsert = cleanedCases.map((tc, i) => ({
          problem_id: created.id,
          input_data: tc.input_data,
          expected_output: tc.expected_output,
          is_hidden: tc.is_hidden,
          weight: Math.max(0.5, Number(tc.weight) || 1),
          sort_order: i + 1,
        }));

        const { data: insertedCases, error: tcErr } = await supabase
          .from("coding_test_cases")
          .insert(rowsToInsert)
          .select("id, input_data, expected_output, is_hidden, weight, sort_order");

        if (tcErr) {
          toast.error(`Challenge saved, but test cases failed: ${tcErr.message}`);
          return;
        }

        const newRow: AdminCodingProblemRow = {
          ...(created as AdminCodingProblemRow),
          coding_test_cases: (insertedCases ?? []) as CodingTestCaseRow[],
        };
        setProblems((prev) => [newRow, ...prev]);
        setModalOpen(false);
        toast.success("Coding challenge created");
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (problem: AdminCodingProblemRow) => {
    setBusyId(problem.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const nextPub = !problem.is_published;
      const { error } = await supabase
        .from("coding_problems")
        .update({ is_published: nextPub })
        .eq("id", problem.id);

      if (error) {
        toast.error(error.message);
        return;
      }
      setProblems((prev) =>
        prev.map((p) => (p.id === problem.id ? { ...p, is_published: nextPub } : p)),
      );
      toast.success(nextPub ? "Challenge published for students" : "Challenge moved to draft");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (problem: AdminCodingProblemRow) => {
    if (
      !window.confirm(
        `Delete "${problem.title}" and all ${problem.coding_test_cases.length} associated test case(s)?`,
      )
    ) {
      return;
    }
    setBusyId(problem.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("coding_problems").delete().eq("id", problem.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setProblems((prev) => prev.filter((p) => p.id !== problem.id));
      toast.success("Coding challenge deleted");
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problems.filter((p) => {
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.tags ?? []).some((t) => t.toLowerCase().includes(q));
      const matchesDiff = difficultyFilter === "all" || p.difficulty === difficultyFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "published" && p.is_published) ||
        (statusFilter === "draft" && !p.is_published);
      return matchesSearch && matchesDiff && matchesStatus;
    });
  }, [problems, search, difficultyFilter, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="w-56 pl-9"
              placeholder="Search challenges or tags..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground"
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
          >
            <option value="all">All difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <select
            className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>

        <Button type="button" variant="royal" size="sm" onClick={openCreateModal}>
          <Plus className="h-4 w-4" /> Add Coding Challenge
        </Button>
      </div>

      {filtered.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No coding challenges found. Click &ldquo;Add Coding Challenge&rdquo; to create one.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((p) => {
            const publicCount = p.coding_test_cases.filter((t) => !t.is_hidden).length;
            const hiddenCount = p.coding_test_cases.filter((t) => t.is_hidden).length;
            return (
              <Card key={p.id} className="border-royal-100/80">
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{p.title}</CardTitle>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge
                        variant={
                          p.difficulty === "hard"
                            ? "destructive"
                            : p.difficulty === "medium"
                              ? "warning"
                              : "success"
                        }
                        className="capitalize"
                      >
                        {p.difficulty}
                      </Badge>
                      <Badge variant={p.is_published ? "success" : "warning"}>
                        {p.is_published ? "Published" : "Draft"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Edit challenge"
                      onClick={() => openEditModal(p)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title={p.is_published ? "Unpublish" : "Publish"}
                      disabled={busyId === p.id}
                      onClick={() => void togglePublish(p)}
                    >
                      {p.is_published ? (
                        <EyeOff className="h-3.5 w-3.5 text-warning" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Delete challenge"
                      disabled={busyId === p.id}
                      onClick={() => void handleDelete(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <div>
                    Marks: <strong className="text-foreground">{p.total_marks}</strong> · Test
                    Cases: {publicCount} public · {hiddenCount} hidden (protected)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {p.supported_languages.map((lang) => (
                      <Badge key={lang} variant="outline" className="text-[10px] uppercase">
                        {lang}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-3xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>
                {editingId ? "Edit Coding Challenge" : "Add Coding Challenge"}
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setModalOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Title *</Label>
                    <Input
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Reverse a String"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Difficulty</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-sm text-foreground"
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Marks</Label>
                    <Input
                      type="number"
                      min={1}
                      value={totalMarks}
                      onChange={(e) => setTotalMarks(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Problem Description *</Label>
                  <Textarea
                    required
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Clearly describe the task..."
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Input Format</Label>
                    <Textarea
                      rows={2}
                      value={inputFormat}
                      onChange={(e) => setInputFormat(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Output Format</Label>
                    <Textarea
                      rows={2}
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Constraints</Label>
                    <Input
                      value={constraints}
                      onChange={(e) => setConstraints(e.target.value)}
                      placeholder="1 <= N <= 10^5"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Tags (comma-separated)</Label>
                    <Input
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="arrays, loops, strings"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Sample Input</Label>
                    <Textarea
                      className="font-mono text-xs"
                      rows={2}
                      value={sampleInput}
                      onChange={(e) => setSampleInput(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Sample Output</Label>
                    <Textarea
                      className="font-mono text-xs"
                      rows={2}
                      value={sampleOutput}
                      onChange={(e) => setSampleOutput(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Explanation</Label>
                  <Input
                    value={explanation}
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Walkthrough of the sample output..."
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Supported Languages *</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border border-border p-3 text-xs">
                    {ALL_LANGUAGES.map((lang) => (
                      <label key={lang} className="flex cursor-pointer items-center gap-1.5 uppercase">
                        <input
                          type="checkbox"
                          checked={languages.includes(lang)}
                          onChange={() => toggleLanguage(lang)}
                        />
                        {lang}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Test Cases ({testCases.length})
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addTestCase(false)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Public Case
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addTestCase(true)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Hidden Case
                      </Button>
                    </div>
                  </div>
                  {testCases.map((tc, idx) => (
                    <div
                      key={tc.id ?? `new-${idx}`}
                      className="space-y-2 rounded-md border border-border bg-elevated/30 p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Badge variant={tc.is_hidden ? "warning" : "success"}>
                            {tc.is_hidden ? "Hidden (server-only)" : "Public sample"}
                          </Badge>
                          <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            Weight:
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              className="w-14 rounded border border-input bg-surface px-1.5 py-0.5 text-foreground"
                              value={tc.weight}
                              onChange={(e) =>
                                updateTestCase(idx, { weight: Number(e.target.value) || 1 })
                              }
                            />
                          </label>
                        </div>
                        {testCases.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => removeTestCase(idx)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Textarea
                          className="min-h-[60px] font-mono text-xs"
                          placeholder="stdin input..."
                          value={tc.input_data}
                          onChange={(e) => updateTestCase(idx, { input_data: e.target.value })}
                        />
                        <Textarea
                          className="min-h-[60px] font-mono text-xs"
                          placeholder="expected stdout *"
                          value={tc.expected_output}
                          onChange={(e) => updateTestCase(idx, { expected_output: e.target.value })}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                  />
                  Publish immediately (visible to students on Coding Practice page)
                </label>

                <div className="flex justify-end gap-2 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="royal" disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editingId ? "Save Changes" : "Create Challenge"}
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
