"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Clock, Flag, Loader2, Save, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ResponsePaletteStatus, SafeExamQuestion } from "@/types/domain";

interface SavedAnswer {
  selected_option_ids: string[];
  answer_text: string;
  is_marked_for_review: boolean;
  palette_status: ResponsePaletteStatus;
}

const PALETTE_STYLE: Record<ResponsePaletteStatus, string> = {
  not_visited: "bg-elevated text-muted-foreground border-border",
  not_answered: "bg-destructive/15 text-destructive border-destructive/30",
  answered: "bg-success text-success-foreground border-success",
  marked_review: "bg-warning/20 text-warning border-warning/40",
  answered_marked_review: "bg-primary text-primary-foreground border-primary",
};

function formatCountdown(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
}

export function ExamAttemptClient({
  attemptId,
  examTitle,
  expiresAtIso,
  questions,
  initialResponses,
}: {
  attemptId: string;
  examTitle: string;
  expiresAtIso: string;
  questions: SafeExamQuestion[];
  initialResponses: Record<string, SavedAnswer>;
}) {
  const router = useRouter();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, SavedAnswer>>(initialResponses);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000)),
  );
  const autoSubmittedRef = useRef(false);

  const currentQuestion = questions[currentIndex];

  const computePaletteStatus = (ans: SavedAnswer): ResponsePaletteStatus => {
    const hasAnswer = ans.selected_option_ids.length > 0 || ans.answer_text.trim().length > 0;
    if (hasAnswer && ans.is_marked_for_review) return "answered_marked_review";
    if (ans.is_marked_for_review) return "marked_review";
    if (hasAnswer) return "answered";
    return "not_answered";
  };

  const persistAnswer = useCallback(
    async (questionId: string, nextAns: SavedAnswer) => {
      setSaveState("saving");
      try {
        const supabase = createSupabaseBrowserClient();
        await supabase.from("exam_responses").upsert(
          {
            attempt_id: attemptId,
            question_id: questionId,
            selected_option_ids: nextAns.selected_option_ids,
            answer_text: nextAns.answer_text || null,
            is_marked_for_review: nextAns.is_marked_for_review,
            palette_status: nextAns.palette_status,
            saved_at: new Date().toISOString(),
          },
          { onConflict: "attempt_id,question_id" },
        );
        setSaveState("saved");
      } catch {
        setSaveState("idle");
      }
    },
    [attemptId],
  );

  const updateAnswer = (q: SafeExamQuestion, partial: Partial<SavedAnswer>) => {
    const prev = answers[q.question_id] ?? {
      selected_option_ids: [],
      answer_text: "",
      is_marked_for_review: false,
      palette_status: "not_visited" as ResponsePaletteStatus,
    };
    const merged: SavedAnswer = { ...prev, ...partial };
    merged.palette_status = computePaletteStatus(merged);
    setAnswers((map) => ({ ...map, [q.question_id]: merged }));
    void persistAnswer(q.question_id, merged);
  };

  const submitExam = useCallback(
    async (auto = false) => {
      if (submitting) return;
      if (!auto && !window.confirm("Submit your examination now? You cannot change answers afterwards.")) {
        return;
      }
      setSubmitting(true);
      try {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.rpc("submit_exam_attempt", {
          p_attempt_id: attemptId,
          p_auto_submitted: auto,
        });
        if (error) {
          toast.error(error.message);
          setSubmitting(false);
          return;
        }
        toast.success(auto ? "Time expired — exam auto-submitted!" : "Exam submitted successfully!");
        router.push("/student/results");
        router.refresh();
      } catch {
        toast.error("Failed to submit exam");
        setSubmitting(false);
      }
    },
    [attemptId, router, submitting],
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const rem = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void submitExam(true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAtIso, submitExam]);

  if (!currentQuestion) {
    return (
      <Card className="p-8 text-center">
        <p className="text-muted-foreground">This examination has no questions assigned yet.</p>
      </Card>
    );
  }

  const currentAns: SavedAnswer = answers[currentQuestion.question_id] ?? {
    selected_option_ids: [],
    answer_text: "",
    is_marked_for_review: false,
    palette_status: "not_visited",
  };
  const isMulti = currentQuestion.question_type === "multi_mcq";
  const hasOptions = currentQuestion.options.length > 0;
  const urgent = secondsLeft <= 300;

  return (
    <div className="space-y-4">
      {/* Top Exam Bar */}
      <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4 shadow-subtle">
        <div>
          <h2 className="font-heading text-lg font-bold text-royal-950">{examTitle}</h2>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>Question {currentIndex + 1} of {questions.length}</span>
            <span>·</span>
            <span className="flex items-center gap-1">
              {saveState === "saving" ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" /> Saving...
                </>
              ) : saveState === "saved" ? (
                <>
                  <CheckCircle2 className="h-3 w-3 text-emerald-500" /> Saved
                </>
              ) : (
                <>
                  <Save className="h-3 w-3" /> Autosave enabled
                </>
              )}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-1.5 rounded-xl px-4 py-2 font-mono text-sm font-bold ${
              urgent
                ? "bg-destructive/15 text-destructive border border-destructive/30"
                : "bg-elevated text-foreground border border-border"
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatCountdown(secondsLeft)}
          </div>
          <Button variant="royal" size="sm" disabled={submitting} onClick={() => void submitExam(false)}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Submit Exam
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Question Panel */}
        <Card className="border-royal-100 lg:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Q{currentIndex + 1}</Badge>
              <Badge variant="outline" className="capitalize">{currentQuestion.question_type.replace(/_/g, " ")}</Badge>
              <Badge variant="outline">{currentQuestion.difficulty}</Badge>
            </div>
            <div className="text-xs font-medium text-muted-foreground">
              +{currentQuestion.marks} marks
              {currentQuestion.negative_marks > 0 ? ` / -${currentQuestion.negative_marks}` : ""}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="whitespace-pre-wrap text-base font-medium leading-relaxed text-royal-950">
              {currentQuestion.prompt}
            </p>

            {currentQuestion.code_snippet && (
              <pre className="overflow-x-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-slate-100">
                {currentQuestion.code_snippet}
              </pre>
            )}

            {hasOptions ? (
              <div className="space-y-2.5">
                {currentQuestion.options.map((opt) => {
                  const selected = currentAns.selected_option_ids.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const nextIds = isMulti
                          ? selected
                            ? currentAns.selected_option_ids.filter((x) => x !== opt.id)
                            : [...currentAns.selected_option_ids, opt.id]
                          : [opt.id];
                        updateAnswer(currentQuestion, { selected_option_ids: nextIds });
                      }}
                      className={`flex w-full items-center gap-3 rounded-md border p-3 text-left text-sm transition-colors ${
                        selected
                          ? "border-primary bg-accent font-medium text-foreground"
                          : "border-border bg-surface hover:bg-elevated"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-${isMulti ? "md" : "full"} border text-xs ${
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-input bg-surface text-foreground"
                        }`}
                      >
                        {selected ? "✓" : ""}
                      </span>
                      <span>{opt.option_text}</span>
                    </button>
                  );
                })}
              </div>
            ) : ["fill_blank", "one_word"].includes(currentQuestion.question_type) ? (
              <Input
                placeholder="Type your exact answer..."
                value={currentAns.answer_text}
                onChange={(e) => updateAnswer(currentQuestion, { answer_text: e.target.value })}
              />
            ) : (
              <Textarea
                rows={6}
                placeholder="Write your response here..."
                value={currentAns.answer_text}
                onChange={(e) => updateAnswer(currentQuestion, { answer_text: e.target.value })}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    updateAnswer(currentQuestion, {
                      is_marked_for_review: !currentAns.is_marked_for_review,
                    })
                  }
                >
                  <Flag className="h-4 w-4 text-amber-600" />
                  {currentAns.is_marked_for_review ? "Unmark Review" : "Mark for Review"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    updateAnswer(currentQuestion, { selected_option_ids: [], answer_text: "" })
                  }
                >
                  Clear Response
                </Button>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="royal"
                  size="sm"
                  disabled={currentIndex >= questions.length - 1}
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Question Palette */}
        <Card className="border-royal-100 lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-base">Question Palette</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const status = answers[q.question_id]?.palette_status ?? "not_visited";
                return (
                  <button
                    key={q.question_id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`h-10 rounded-lg border text-sm font-semibold transition-transform ${
                      PALETTE_STYLE[status]
                    } ${idx === currentIndex ? "ring-2 ring-royal-800 ring-offset-1" : ""}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-slate-200" /> Not visited</div>
              <div className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-emerald-500" /> Answered</div>
              <div className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-red-200" /> Not answered</div>
              <div className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-amber-400" /> Marked review</div>
              <div className="col-span-2 flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-royal-600" /> Answered & marked for review</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
