"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { MockCodingIde } from "@/components/mock-tests/mock-coding-ide";
import {
  QUESTION_TYPE_LABELS,
  TEST_FORMAT_LABELS,
  type MockTestFormat,
  type MockTestSection,
  type SafeMockQuestion,
} from "@/lib/mock-tests";

type PaletteStatus = "not_visited" | "not_answered" | "answered" | "marked_review" | "answered_marked_review";

interface SavedMockAnswer {
  selected_option_ids: string[];
  answer_text: string;
  coding_submission_id: string | null;
  code_language: string | null;
  is_marked_for_review: boolean;
  palette_status: PaletteStatus;
}

const PALETTE_CLASS: Record<PaletteStatus, string> = {
  not_visited: "border-border bg-elevated text-muted-foreground",
  not_answered: "border-destructive/40 bg-destructive/15 text-destructive",
  answered: "border-emerald-600 bg-emerald-600 text-white",
  marked_review: "border-amber-500 bg-amber-500/20 text-amber-700 dark:text-amber-300",
  answered_marked_review: "border-amber-500 bg-amber-500 text-black",
};

function formatCountdown(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(rem)}` : `${pad(m)}:${pad(rem)}`;
}

export function MockExamClient({
  testId,
  attemptId,
  testTitle,
  companyName = null,
  testFormat = "mixed",
  fullscreenEnabled = true,
  fullscreenMandatory = false,
  sections = [],
  expiresAtIso,
  questions,
  initialAnswers,
}: {
  testId: string;
  attemptId: string;
  testTitle: string;
  companyName?: string | null;
  testFormat?: MockTestFormat;
  fullscreenEnabled?: boolean;
  fullscreenMandatory?: boolean;
  sections?: MockTestSection[];
  expiresAtIso: string;
  questions: SafeMockQuestion[];
  initialAnswers: Record<string, SavedMockAnswer>;
}) {
  const router = useRouter();
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, SavedMockAnswer>>(initialAnswers);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000)),
  );
  const autoSubmittedRef = useRef(false);

  const current = questions[currentIdx];

  const computeStatus = (ans: SavedMockAnswer): PaletteStatus => {
    const hasAns =
      ans.selected_option_ids.length > 0 ||
      ans.answer_text.trim().length > 0 ||
      Boolean(ans.coding_submission_id);
    if (hasAns && ans.is_marked_for_review) return "answered_marked_review";
    if (ans.is_marked_for_review) return "marked_review";
    if (hasAns) return "answered";
    return "not_answered";
  };

  const persistAnswer = useCallback(
    async (q: SafeMockQuestion, ans: SavedMockAnswer) => {
      setSaving(true);
      try {
        await fetch(`/api/mock-tests/attempts/${attemptId}/answer`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mockTestQuestionId: q.mock_test_question_id,
            questionId: q.question_id,
            codingProblemId: q.coding_problem_id,
            selectedOptionIds: ans.selected_option_ids,
            answerText: ans.answer_text || null,
            codingSubmissionId: ans.coding_submission_id,
            codeLanguage: ans.code_language,
            isMarkedForReview: ans.is_marked_for_review,
            paletteStatus: ans.palette_status,
          }),
        });
      } finally {
        setSaving(false);
      }
    },
    [attemptId],
  );

  const updateCurrent = (partial: Partial<SavedMockAnswer>) => {
    if (!current) return;
    const prev = answers[current.mock_test_question_id] ?? {
      selected_option_ids: [],
      answer_text: "",
      coding_submission_id: null,
      code_language: null,
      is_marked_for_review: false,
      palette_status: "not_visited" as PaletteStatus,
    };
    const merged: SavedMockAnswer = { ...prev, ...partial };
    merged.palette_status = computeStatus(merged);
    setAnswers((map) => ({ ...map, [current.mock_test_question_id]: merged }));
    void persistAnswer(current, merged);
  };

  const submitExam = useCallback(
    async (auto = false) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        const res = await fetch(`/api/mock-tests/attempts/${attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ auto }),
        });
        if (!res.ok) {
          toast.error("Could not submit test. Please retry.");
          return;
        }
        toast.success(auto ? "Time expired — test auto-submitted." : "Test submitted successfully!");
        router.push(`/mock-tests/${testId}/result/${attemptId}`);
      } finally {
        setSubmitting(false);
        setConfirmOpen(false);
      }
    },
    [attemptId, router, submitting, testId],
  );

  // Countdown timer with automatic submission on expiry
  useEffect(() => {
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.floor((new Date(expiresAtIso).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void submitExam(true);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [expiresAtIso, submitExam]);

  // Listen to browser fullscreen changes gracefully
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      toast.info("Fullscreen mode is unavailable in this browser.");
    }
  };

  // Mark visited status on navigate
  useEffect(() => {
    if (!current) return;
    if (!answers[current.mock_test_question_id]) {
      const visited: SavedMockAnswer = {
        selected_option_ids: [],
        answer_text: "",
        coding_submission_id: null,
        code_language: null,
        is_marked_for_review: false,
        palette_status: "not_answered",
      };
      setAnswers((m) => ({ ...m, [current.mock_test_question_id]: visited }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIdx]);

  const answeredCount = questions.filter((q) => {
    const s = answers[q.mock_test_question_id]?.palette_status;
    return s === "answered" || s === "answered_marked_review";
  }).length;
  const reviewCount = questions.filter((q) => {
    const s = answers[q.mock_test_question_id]?.palette_status;
    return s === "marked_review" || s === "answered_marked_review";
  }).length;
  const notVisitedCount = questions.filter((q) => {
    const s = answers[q.mock_test_question_id]?.palette_status;
    return !s || s === "not_visited";
  }).length;
  const unansweredCount = questions.length - answeredCount;
  const isCodingOnly = testFormat === "coding_only";
  const isMcqOnly = testFormat === "mcq_only";
  const activeSectionId = current?.section_id ?? null;

  const jumpToSection = (sectionId: string) => {
    const targetIdx = questions.findIndex((q) => q.section_id === sectionId);
    if (targetIdx >= 0) setCurrentIdx(targetIdx);
  };

  const currentAns = current
    ? answers[current.mock_test_question_id] ?? {
        selected_option_ids: [],
        answer_text: "",
        coding_submission_id: null,
        code_language: null,
        is_marked_for_review: false,
        palette_status: "not_visited" as PaletteStatus,
      }
    : null;

  return (
    <div className="space-y-4">
      {/* Top Examination Header */}
      <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 sm:px-4 lg:bg-surface/95 lg:backdrop-blur">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate font-heading text-sm font-bold text-foreground sm:text-base">{testTitle}</span>
            {companyName && <Badge variant="secondary" className="text-[10px]">{companyName}</Badge>}
            <Badge variant={isCodingOnly ? "info" : isMcqOnly ? "outline" : "secondary"} className="text-[10px]">
              {TEST_FORMAT_LABELS[testFormat]}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
            <span>Q {currentIdx + 1}/{questions.length}</span>
            <span className="text-emerald-600 dark:text-emerald-400">{answeredCount} Answered</span>
            <span>{unansweredCount} Unanswered</span>
            <span className="text-amber-600 dark:text-amber-400">{reviewCount} Review</span>
            <span>{notVisitedCount} Not Visited</span>
            {saving && <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Saving...</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-sm font-bold tabular-nums ${secondsLeft < 300 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-background text-foreground"}`}>
            <Clock className="h-4 w-4" />
            {formatCountdown(secondsLeft)}
          </span>
          {(fullscreenEnabled || fullscreenMandatory) && (
            <Button type="button" variant="outline" size="sm" onClick={toggleFullscreen} title="Toggle Fullscreen" className="hidden sm:inline-flex">
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          )}
          <Button type="button" variant="forest" size="sm" onClick={() => setConfirmOpen(true)} disabled={submitting}>
            <Send className="h-3.5 w-3.5" /> Submit Test
          </Button>
        </div>
      </div>

      {/* Section Switcher Bar (for Mixed / Multi-section Tests) */}
      {sections.length > 0 && !isCodingOnly && (
        <div className="custom-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {sections.map((sec) => {
            const secQs = questions.filter((q) => q.section_id === sec.id);
            const secDone = secQs.filter((q) => {
              const st = answers[q.mock_test_question_id]?.palette_status;
              return st === "answered" || st === "answered_marked_review";
            }).length;
            const active = activeSectionId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => jumpToSection(sec.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span>{sec.title}</span>
                <span className="rounded bg-elevated px-1.5 py-0.5 text-[10px] tabular-nums">
                  {secDone}/{secQs.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Coding-Only Compact Problem Switcher */}
      {isCodingOnly && questions.length > 1 && (
        <div className="custom-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {questions.map((q, idx) => {
            const st = answers[q.mock_test_question_id]?.palette_status ?? "not_visited";
            const active = idx === currentIdx;
            return (
              <button
                key={q.mock_test_question_id}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${st === "answered" || st === "answered_marked_review" ? "bg-emerald-500" : st === "marked_review" ? "bg-amber-500" : "bg-border"}`} />
                <span>P{idx + 1}: {q.coding_problem?.title ?? `Problem ${idx + 1}`}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Workspace + Question Navigator */}
      <div className={isCodingOnly ? "space-y-4" : "grid gap-4 lg:grid-cols-[1fr_256px]"}>
        <div className="min-w-0 space-y-4">
          {!isMcqOnly && current && currentAns && current.kind === "coding" && current.coding_problem ? (
            <MockCodingIde
              key={current.mock_test_question_id}
              problem={current.coding_problem}
              marks={current.marks}
              initialCode={currentAns.answer_text}
              initialLanguage={currentAns.code_language ?? undefined}
              onSaveCode={(code, lang, subId) =>
                updateCurrent({
                  answer_text: code,
                  code_language: lang,
                  ...(subId ? { coding_submission_id: subId } : {}),
                })
              }
            />
          ) : current && currentAns ? (
            <div className="space-y-4 rounded-xl border border-border bg-surface p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">Q{currentIdx + 1}</Badge>
                  <Badge variant="secondary">{QUESTION_TYPE_LABELS[current.question_type] ?? current.question_type}</Badge>
                  {current.section_title && <Badge variant="outline" className="text-[10px]">{current.section_title}</Badge>}
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  +{current.marks} pts {current.negative_marks > 0 ? `/ -${current.negative_marks}` : ""}
                </div>
              </div>

              <p className="whitespace-pre-line text-sm leading-relaxed text-foreground sm:text-base">{current.prompt}</p>
              {current.code_snippet && (
                <pre className="overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground">{current.code_snippet}</pre>
              )}

              {/* Option-based answers */}
              {current.options.length > 0 ? (
                <div className="space-y-2.5">
                  {current.options.map((opt) => {
                    const isMulti = current.question_type === "multi_mcq";
                    const selected = currentAns.selected_option_ids.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const nextIds = isMulti
                            ? selected
                              ? currentAns.selected_option_ids.filter((id) => id !== opt.id)
                              : [...currentAns.selected_option_ids, opt.id]
                            : [opt.id];
                          updateCurrent({ selected_option_ids: nextIds });
                        }}
                        className={`flex w-full items-center gap-3 rounded-lg border p-3.5 text-left text-sm transition-colors ${selected ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background/40 text-foreground/90 hover:border-primary/40"}`}
                      >
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-${isMulti ? "sm" : "full"} border ${selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>
                          {selected && <CheckCircle2 className="h-3.5 w-3.5" />}
                        </span>
                        <span>{opt.option_text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : current.question_type === "sql" || current.question_type === "long_answer" ? (
                <Textarea
                  rows={current.question_type === "sql" ? 6 : 4}
                  value={currentAns.answer_text}
                  onChange={(e) => updateCurrent({ answer_text: e.target.value })}
                  placeholder={current.question_type === "sql" ? "Write your SQL query here (self-review mode)..." : "Write your answer here..."}
                  className={current.question_type === "sql" ? "font-mono text-xs" : ""}
                />
              ) : (
                <Input
                  value={currentAns.answer_text}
                  onChange={(e) => updateCurrent({ answer_text: e.target.value })}
                  placeholder="Type your answer..."
                />
              )}
            </div>
          ) : null}

          {/* Bottom Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={currentIdx === 0} onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}>
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>
              <Button variant="outline" size="sm" onClick={() => updateCurrent({ is_marked_for_review: !(currentAns?.is_marked_for_review ?? false) })}>
                <Flag className="h-3.5 w-3.5" /> {currentAns?.is_marked_for_review ? "Unmark Review" : "Mark for Review"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => updateCurrent({ selected_option_ids: [], answer_text: "" })}>
                <Eraser className="h-3.5 w-3.5" /> Clear
              </Button>
            </div>
            <Button variant="forest" size="sm" disabled={currentIdx >= questions.length - 1} onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}>
              Save &amp; Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Question Navigator Palette (hidden in Coding-Only full-width IDE view) */}
        {!isCodingOnly && (
        <aside className="rounded-xl border border-border bg-surface p-3.5 lg:sticky lg:top-32 lg:self-start">
          <div className="mb-2.5 text-xs font-semibold text-foreground">Question Navigator</div>
          <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-5">
            {questions.map((q, idx) => {
              const st = answers[q.mock_test_question_id]?.palette_status ?? "not_visited";
              return (
                <button
                  key={q.mock_test_question_id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`flex h-8 w-full items-center justify-center rounded border text-xs font-semibold tabular-nums transition-all ${PALETTE_CLASS[st]} ${idx === currentIdx ? "ring-2 ring-primary ring-offset-1 ring-offset-surface" : ""}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-border pt-3 text-[10px] text-muted-foreground">
            <div className="flex items-center justify-between gap-1 rounded bg-background/50 px-2 py-1">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-emerald-600" /> Answered</span>
              <span className="font-semibold tabular-nums text-foreground">{answeredCount}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded bg-background/50 px-2 py-1">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded border border-destructive/40 bg-destructive/15" /> Left</span>
              <span className="font-semibold tabular-nums text-foreground">{unansweredCount}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded bg-background/50 px-2 py-1">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded border border-amber-500 bg-amber-500/20" /> Review</span>
              <span className="font-semibold tabular-nums text-foreground">{reviewCount}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded bg-background/50 px-2 py-1">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded border border-border bg-elevated" /> Unvisited</span>
              <span className="font-semibold tabular-nums text-foreground">{notVisitedCount}</span>
            </div>
          </div>
        </aside>
        )}
      </div>

      {/* Submit Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setConfirmOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-xl border border-border bg-surface p-5 shadow-elevated space-y-3">
            <h3 className="font-heading text-lg font-bold">Submit Mock Test?</h3>
            <p className="text-xs text-muted-foreground">
              You have answered <strong className="text-foreground">{answeredCount}</strong> of <strong className="text-foreground">{questions.length}</strong> questions ({unansweredCount} unanswered). You cannot edit responses after submission.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancel</Button>
              <Button variant="forest" size="sm" onClick={() => void submitExam(false)} disabled={submitting}>
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm Submit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
