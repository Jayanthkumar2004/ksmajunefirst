"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, Download, Link2, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { buildCsv } from "@/lib/utils";
import type { DifficultyLevel, QuestionType } from "@/types/domain";

export interface QuestionOptionRow {
  id?: string;
  option_text: string;
  is_correct: boolean;
  sort_order: number;
}

export interface QuestionRow {
  id: string;
  question_type: QuestionType;
  prompt: string;
  code_snippet?: string | null;
  difficulty: DifficultyLevel;
  subject: string | null;
  topic: string | null;
  default_marks: number;
  default_negative_marks: number;
  correct_answer_text?: string | null;
  explanation: string | null;
  question_options?: QuestionOptionRow[];
}

export interface LinkTargetOption {
  id: string;
  title: string;
}

const QUESTION_TYPES: QuestionType[] = [
  "single_mcq",
  "multi_mcq",
  "true_false",
  "fill_blank",
  "one_word",
  "short_answer",
  "long_answer",
  "match_following",
  "code_output",
  "find_error",
  "coding",
  "sql",
];

const BLANK_OPTIONS = [
  { text: "", isCorrect: true },
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
  { text: "", isCorrect: false },
];

export function QuestionBankManager({
  initialQuestions,
  practiceSets = [],
  exams = [],
  initialLinkedIds = [],
}: {
  initialQuestions: QuestionRow[];
  practiceSets?: LinkTargetOption[];
  exams?: LinkTargetOption[];
  initialLinkedIds?: string[];
}) {
  const [questions, setQuestions] = useState(initialQuestions);
  const [linkedIds, setLinkedIds] = useState<Set<string>>(() => new Set(initialLinkedIds));
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [qType, setQType] = useState<QuestionType>("single_mcq");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("medium");
  const [subject, setSubject] = useState("Python");
  const [topic, setTopic] = useState("");
  const [prompt, setPrompt] = useState("");
  const [codeSnippet, setCodeSnippet] = useState("");
  const [explanation, setExplanation] = useState("");
  const [marks, setMarks] = useState("2");
  const [negMarks, setNegMarks] = useState("0.5");
  const [correctText, setCorrectText] = useState("");
  const [options, setOptions] = useState(BLANK_OPTIONS.map((o) => ({ ...o })));
  const [linkPracticeSetId, setLinkPracticeSetId] = useState("");
  const [linkExamId, setLinkExamId] = useState("");
  const [busy, setBusy] = useState(false);

  const needsOptions = ["single_mcq", "multi_mcq", "true_false", "code_output", "find_error"].includes(qType);

  const resetForm = () => {
    setEditingId(null);
    setQType("single_mcq");
    setDifficulty("medium");
    setSubject("Python");
    setTopic("");
    setPrompt("");
    setCodeSnippet("");
    setExplanation("");
    setMarks("2");
    setNegMarks("0.5");
    setCorrectText("");
    setOptions(BLANK_OPTIONS.map((o) => ({ ...o })));
    setLinkPracticeSetId("");
    setLinkExamId("");
  };

  const startEdit = (q: QuestionRow) => {
    setEditingId(q.id);
    setQType(q.question_type);
    setDifficulty(q.difficulty);
    setSubject(q.subject ?? "");
    setTopic(q.topic ?? "");
    setPrompt(q.prompt);
    setCodeSnippet(q.code_snippet ?? "");
    setExplanation(q.explanation ?? "");
    setMarks(String(q.default_marks));
    setNegMarks(String(q.default_negative_marks));
    setCorrectText(q.correct_answer_text ?? "");
    const existingOpts = [...(q.question_options ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    setOptions(
      existingOpts.length > 0
        ? existingOpts.map((o) => ({ text: o.option_text, isCorrect: o.is_correct }))
        : BLANK_OPTIONS.map((o) => ({ ...o })),
    );
    setLinkPracticeSetId("");
    setLinkExamId("");
  };

  const linkQuestionToTargets = async (
    supabase: ReturnType<typeof createSupabaseBrowserClient>,
    questionId: string,
    qMarks: number,
    qNegMarks: number,
  ) => {
    if (linkPracticeSetId) {
      const { data: setRow } = await supabase
        .from("practice_sets")
        .select("question_ids")
        .eq("id", linkPracticeSetId)
        .single();
      const currentIds = ((setRow?.question_ids ?? []) as string[]);
      if (!currentIds.includes(questionId)) {
        const nextIds = [...currentIds, questionId];
        await supabase
          .from("practice_sets")
          .update({ question_ids: nextIds, question_count: nextIds.length })
          .eq("id", linkPracticeSetId);
      }
    }
    if (linkExamId) {
      const { count } = await supabase
        .from("exam_questions")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", linkExamId);
      await supabase.from("exam_questions").upsert(
        {
          exam_id: linkExamId,
          question_id: questionId,
          marks: qMarks,
          negative_marks: qNegMarks,
          sort_order: (count ?? 0) + 1,
        },
        { onConflict: "exam_id,question_id" },
      );
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const qMarks = Math.max(0.25, Number(marks) || 1);
      const qNeg = Math.max(0, Number(negMarks) || 0);
      const payload = {
        question_type: qType,
        prompt: prompt.trim(),
        code_snippet: codeSnippet.trim() || null,
        difficulty,
        subject: subject.trim() || null,
        topic: topic.trim() || null,
        default_marks: qMarks,
        default_negative_marks: qNeg,
        correct_answer_text: !needsOptions ? correctText.trim() || null : null,
        explanation: explanation.trim() || null,
        is_active: true,
      };

      const selectCols =
        "id, question_type, prompt, code_snippet, difficulty, subject, topic, default_marks, default_negative_marks, correct_answer_text, explanation";

      if (editingId) {
        const { data: updated, error } = await supabase
          .from("questions")
          .update(payload)
          .eq("id", editingId)
          .select(selectCols)
          .single();
        if (error || !updated) {
          toast.error(error?.message || "Failed to update question");
          return;
        }

        await supabase.from("question_options").delete().eq("question_id", editingId);
        let savedOptions: QuestionOptionRow[] = [];
        if (needsOptions) {
          const validOpts = options.filter((o) => o.text.trim().length > 0);
          if (validOpts.length > 0) {
            const { data: insertedOpts } = await supabase
              .from("question_options")
              .insert(
                validOpts.map((o, idx) => ({
                  question_id: editingId,
                  option_text: o.text.trim(),
                  is_correct: o.isCorrect,
                  sort_order: idx + 1,
                })),
              )
              .select("id, option_text, is_correct, sort_order");
            savedOptions = (insertedOpts ?? []) as QuestionOptionRow[];
          }
        }

        await linkQuestionToTargets(supabase, editingId, qMarks, qNeg);
        if (linkPracticeSetId || linkExamId) {
          setLinkedIds((prev) => new Set(prev).add(editingId));
        }

        setQuestions((prev) =>
          prev.map((q) =>
            q.id === editingId
              ? ({ ...(updated as QuestionRow), question_options: savedOptions })
              : q,
          ),
        );
        resetForm();
        toast.success("Question updated");
      } else {
        const { data: q, error } = await supabase
          .from("questions")
          .insert(payload)
          .select(selectCols)
          .single();

        if (error || !q) {
          toast.error(error?.message || "Failed to save question");
          return;
        }

        let savedOptions: QuestionOptionRow[] = [];
        if (needsOptions) {
          const validOpts = options.filter((o) => o.text.trim().length > 0);
          if (validOpts.length > 0) {
            const { data: insertedOpts } = await supabase
              .from("question_options")
              .insert(
                validOpts.map((o, idx) => ({
                  question_id: q.id,
                  option_text: o.text.trim(),
                  is_correct: o.isCorrect,
                  sort_order: idx + 1,
                })),
              )
              .select("id, option_text, is_correct, sort_order");
            savedOptions = (insertedOpts ?? []) as QuestionOptionRow[];
          }
        }

        await linkQuestionToTargets(supabase, q.id, qMarks, qNeg);
        if (linkPracticeSetId || linkExamId) {
          setLinkedIds((prev) => new Set(prev).add(q.id));
        }

        setQuestions((prev) => [
          { ...(q as QuestionRow), question_options: savedOptions },
          ...prev,
        ]);
        resetForm();
        toast.success(
          linkPracticeSetId || linkExamId
            ? "Question saved & linked!"
            : "Question added to centralized bank",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    const isLinked = linkedIds.has(id);
    const confirmMsg = isLinked
      ? "This question is used in an exam or practice set. Archive it from the Question Bank while preserving historical student responses?"
      : "Remove this question from the bank?";
    if (!window.confirm(confirmMsg)) return;

    const supabase = createSupabaseBrowserClient();

    // Check historical references first to avoid a 409 Foreign Key Conflict (ON DELETE RESTRICT).
    const [eqRes, erRes, prRes] = await Promise.all([
      supabase.from("exam_questions").select("id", { count: "exact", head: true }).eq("question_id", id),
      supabase.from("exam_responses").select("id", { count: "exact", head: true }).eq("question_id", id),
      supabase.from("practice_responses").select("id", { count: "exact", head: true }).eq("question_id", id),
    ]);

    const refCount = (eqRes.count ?? 0) + (erRes.count ?? 0) + (prRes.count ?? 0);

    if (refCount > 0) {
      const { error: archErr } = await supabase
        .from("questions")
        .update({ is_active: false })
        .eq("id", id);

      if (archErr) {
        toast.error(archErr.message);
        return;
      }

      setQuestions((prev) => prev.filter((q) => q.id !== id));
      if (editingId === id) resetForm();
      toast.success("Question archived from bank (historical exam & practice responses preserved).");
      return;
    }

    const { error } = await supabase.from("questions").delete().eq("id", id);
    if (error) {
      if (error.code === "23503") {
        const { error: archErr } = await supabase
          .from("questions")
          .update({ is_active: false })
          .eq("id", id);
        if (archErr) {
          toast.error(archErr.message);
          return;
        }
        setQuestions((prev) => prev.filter((q) => q.id !== id));
        if (editingId === id) resetForm();
        toast.success("Question archived from bank (historical exam & practice responses preserved).");
        return;
      }
      toast.error(error.message);
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    if (editingId === id) resetForm();
    toast.success("Question deleted");
  };

  const handleDuplicate = async (item: QuestionRow) => {
    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase
      .from("questions")
      .insert({
        question_type: item.question_type,
        prompt: `${item.prompt} (Copy)`,
        code_snippet: item.code_snippet ?? null,
        difficulty: item.difficulty,
        subject: item.subject,
        topic: item.topic,
        default_marks: item.default_marks,
        default_negative_marks: item.default_negative_marks,
        correct_answer_text: item.correct_answer_text ?? null,
        explanation: item.explanation,
      })
      .select(
        "id, question_type, prompt, code_snippet, difficulty, subject, topic, default_marks, default_negative_marks, correct_answer_text, explanation",
      )
      .single();
    if (error || !data) {
      toast.error(error?.message || "Duplicate failed");
      return;
    }
    let copiedOpts: QuestionOptionRow[] = [];
    if (item.question_options && item.question_options.length > 0) {
      const { data: inserted } = await supabase
        .from("question_options")
        .insert(
          item.question_options.map((o, idx) => ({
            question_id: data.id,
            option_text: o.option_text,
            is_correct: o.is_correct,
            sort_order: o.sort_order ?? idx + 1,
          })),
        )
        .select("id, option_text, is_correct, sort_order");
      copiedOpts = (inserted ?? []) as QuestionOptionRow[];
    }
    setQuestions((prev) => [{ ...(data as QuestionRow), question_options: copiedOpts }, ...prev]);
    toast.success("Question duplicated");
  };

  const exportCsv = () => {
    const csv = buildCsv(
      ["Type", "Difficulty", "Subject", "Topic", "Prompt", "Marks", "Negative Marks"],
      questions.map((q) => [
        q.question_type,
        q.difficulty,
        q.subject ?? "",
        q.topic ?? "",
        q.prompt,
        q.default_marks,
        q.default_negative_marks,
      ]),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "question-bank-export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = questions.filter((q) => {
    const s = search.trim().toLowerCase();
    return (
      !s ||
      q.prompt.toLowerCase().includes(s) ||
      (q.topic ?? "").toLowerCase().includes(s) ||
      (q.subject ?? "").toLowerCase().includes(s)
    );
  });

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-5">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              {editingId ? (
                <>
                  <Pencil className="h-4 w-4 text-royal-600" /> Edit Question
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 text-royal-600" /> Add Question
                </>
              )}
            </CardTitle>
            <CardDescription>Supports all 12 exam question types with negative marking.</CardDescription>
          </div>
          {editingId && (
            <Button type="button" variant="ghost" size="icon" onClick={resetForm} title="Cancel edit">
              <X className="h-4 w-4" />
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Question Type</Label>
                <select
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm"
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                >
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Difficulty</Label>
                <select
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Subject (e.g. Python)" value={subject} onChange={(e) => setSubject(e.target.value)} />
              <Input placeholder="Topic (e.g. Nested If-Else)" value={topic} onChange={(e) => setTopic(e.target.value)} />
            </div>

            <Textarea placeholder="Enter question prompt..." value={prompt} onChange={(e) => setPrompt(e.target.value)} required />
            <Textarea
              className="font-mono text-xs"
              placeholder="Optional code snippet..."
              value={codeSnippet}
              onChange={(e) => setCodeSnippet(e.target.value)}
            />

            {needsOptions ? (
              <div className="space-y-2 rounded-xl border border-border p-3">
                <div className="text-xs font-semibold text-foreground">Options (check correct answer(s))</div>
                {options.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={opt.isCorrect}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((p, idx) => (idx === i ? { ...p, isCorrect: e.target.checked } : p)),
                        )
                      }
                    />
                    <Input
                      placeholder={`Option ${i + 1}`}
                      value={opt.text}
                      onChange={(e) =>
                        setOptions((prev) =>
                          prev.map((p, idx) => (idx === i ? { ...p, text: e.target.value } : p)),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <Input
                placeholder="Expected answer / grading keyword"
                value={correctText}
                onChange={(e) => setCorrectText(e.target.value)}
              />
            )}

            <Input
              placeholder="Explanation (shown after submission)"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Marks</Label>
                <Input type="number" step="0.25" min="0.25" value={marks} onChange={(e) => setMarks(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Negative Marks</Label>
                <Input type="number" step="0.25" min="0" value={negMarks} onChange={(e) => setNegMarks(e.target.value)} />
              </div>
            </div>

            {(practiceSets.length > 0 || exams.length > 0) && (
              <div className="space-y-2 rounded-md border border-border bg-elevated/30 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Link2 className="h-3.5 w-3.5 text-primary" />
                  Connect to Student Test / Exam (optional)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    className="h-9 rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={linkPracticeSetId}
                    onChange={(e) => setLinkPracticeSetId(e.target.value)}
                  >
                    <option value="">Practice Test...</option>
                    {practiceSets.map((ps) => (
                      <option key={ps.id} value={ps.id}>{ps.title}</option>
                    ))}
                  </select>
                  <select
                    className="h-9 rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={linkExamId}
                    onChange={(e) => setLinkExamId(e.target.value)}
                  >
                    <option value="">Exam...</option>
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>{ex.title}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId ? "Update Question" : "Save Question"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Input
            className="max-w-xs"
            placeholder="Search questions or topics..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>

        <div className="space-y-3">
          {filtered.map((q) => (
            <Card key={q.id} className="border-royal-100/80">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{q.question_type.replace(/_/g, " ")}</Badge>
                    <Badge variant={q.difficulty === "hard" ? "destructive" : q.difficulty === "medium" ? "warning" : "success"}>
                      {q.difficulty}
                    </Badge>
                    {q.topic && <Badge variant="outline">{q.topic}</Badge>}
                    <Badge variant={linkedIds.has(q.id) ? "success" : "warning"}>
                      {linkedIds.has(q.id) ? "Linked to test/exam" : "Unlinked"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" onClick={() => startEdit(q)} aria-label="Edit question">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDuplicate(q)} aria-label="Duplicate question">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(q.id)} aria-label="Delete question">
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
                <p className="mt-2 text-sm font-medium text-royal-950">{q.prompt}</p>
                <div className="mt-2 text-xs text-muted-foreground">
                  Marks: {q.default_marks} · Negative: -{q.default_negative_marks} · Subject: {q.subject ?? "General"}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
