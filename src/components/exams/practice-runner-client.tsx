"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DifficultyLevel, QuestionType } from "@/types/domain";

export interface SafePracticeQuestion {
  id: string;
  question_type: QuestionType;
  prompt: string;
  code_snippet: string | null;
  difficulty: DifficultyLevel;
  default_marks: number;
  subject: string | null;
  topic: string | null;
  options: Array<{ id: string; option_text: string; sort_order: number }>;
}

interface PracticeResultPayload {
  attemptId: string;
  totalQuestions: number;
  correctCount: number;
  accuracyPercent: number;
  breakdown: Array<{
    questionId: string;
    isCorrect: boolean;
    correctOptionIds: string[];
    correctAnswerText: string | null;
    explanation: string | null;
  }>;
}

export function PracticeRunnerClient({
  practiceSetId,
  title,
  questions,
}: {
  practiceSetId: string;
  title: string;
  questions: SafePracticeQuestion[];
}) {
  const [startedAt] = useState(() => Date.now());
  const [answers, setAnswers] = useState<
    Record<string, { selectedOptionIds: string[]; answerText: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PracticeResultPayload | null>(null);

  const toggleOption = (q: SafePracticeQuestion, optionId: string) => {
    if (result) return;
    const isMulti = q.question_type === "multi_mcq";
    setAnswers((prev) => {
      const curr = prev[q.id] ?? { selectedOptionIds: [], answerText: "" };
      const exists = curr.selectedOptionIds.includes(optionId);
      const nextIds = isMulti
        ? exists
          ? curr.selectedOptionIds.filter((x) => x !== optionId)
          : [...curr.selectedOptionIds, optionId]
        : [optionId];
      return { ...prev, [q.id]: { ...curr, selectedOptionIds: nextIds } };
    });
  };

  const setText = (qId: string, text: string) => {
    if (result) return;
    setAnswers((prev) => {
      const curr = prev[qId] ?? { selectedOptionIds: [], answerText: "" };
      return { ...prev, [qId]: { ...curr, answerText: text } };
    });
  };

  const handleSubmit = async () => {
    if (submitting || result) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/practice/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          practiceSetId,
          timeTakenSeconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
          answers: questions.map((q) => ({
            questionId: q.id,
            selectedOptionIds: answers[q.id]?.selectedOptionIds ?? [],
            answerText: answers[q.id]?.answerText ?? "",
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to submit practice test");
        return;
      }
      setResult(data as PracticeResultPayload);
      toast.success(`Scored ${data.correctCount}/${data.totalQuestions} (${data.accuracyPercent}%)`);
    } catch {
      toast.error("Network error while submitting practice test");
    } finally {
      setSubmitting(false);
    }
  };

  const breakdownMap = new Map(
    (result?.breakdown ?? []).map((b) => [b.questionId, b]),
  );

  return (
    <div className="space-y-5">
      {result && (
        <Card className="border-success/30 bg-success/10">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <h3 className="font-heading text-lg font-semibold text-foreground">
                Practice Completed: {title}
              </h3>
              <p className="text-sm text-muted-foreground">
                You answered <strong className="text-foreground">{result.correctCount}</strong> out of{" "}
                <strong className="text-foreground">{result.totalQuestions}</strong> correctly (
                <strong className="text-foreground">{result.accuracyPercent}%</strong>).
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/student/practice">Back to Practice Center</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {questions.map((q, idx) => {
        const curr = answers[q.id] ?? { selectedOptionIds: [], answerText: "" };
        const fb = breakdownMap.get(q.id);
        const hasOptions = q.options.length > 0;
        const isMulti = q.question_type === "multi_mcq";

        return (
          <Card key={q.id} className="border-royal-100/80">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">Q{idx + 1}</Badge>
                <Badge variant="outline" className="capitalize">
                  {q.question_type.replace(/_/g, " ")}
                </Badge>
                <Badge variant="outline" className="capitalize">{q.difficulty}</Badge>
                {q.topic && <Badge variant="outline">{q.topic}</Badge>}
              </div>
              {fb ? (
                <Badge variant={fb.isCorrect ? "success" : "destructive"} className="gap-1">
                  {fb.isCorrect ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> Incorrect
                    </>
                  )}
                </Badge>
              ) : (
                <span className="text-xs text-muted-foreground">{q.default_marks} mark(s)</span>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="whitespace-pre-wrap text-sm font-medium text-foreground">{q.prompt}</p>
              {q.code_snippet && (
                <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
                  {q.code_snippet}
                </pre>
              )}

              {hasOptions ? (
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const selected = curr.selectedOptionIds.includes(opt.id);
                    const isAnswer = fb?.correctOptionIds.includes(opt.id) ?? false;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => toggleOption(q, opt.id)}
                        className={`flex w-full items-center gap-3 rounded-md border p-3 text-left text-sm transition-colors ${
                          fb && isAnswer
                            ? "border-success bg-success/10 text-foreground"
                            : selected
                              ? "border-primary bg-accent text-foreground"
                              : "border-border bg-surface hover:bg-elevated"
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-${isMulti ? "sm" : "full"} border text-[10px] ${
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input"
                          }`}
                        >
                          {selected ? "✓" : ""}
                        </span>
                        <span>{opt.option_text}</span>
                      </button>
                    );
                  })}
                </div>
              ) : ["fill_blank", "one_word"].includes(q.question_type) ? (
                <Input
                  disabled={Boolean(result)}
                  placeholder="Type your answer..."
                  value={curr.answerText}
                  onChange={(e) => setText(q.id, e.target.value)}
                />
              ) : (
                <Textarea
                  disabled={Boolean(result)}
                  rows={4}
                  placeholder="Write your answer..."
                  value={curr.answerText}
                  onChange={(e) => setText(q.id, e.target.value)}
                />
              )}

              {fb && (fb.explanation || fb.correctAnswerText) && (
                <div className="rounded-md border border-border bg-elevated/50 p-3 text-xs text-foreground">
                  {fb.correctAnswerText && (
                    <div className="mb-1">
                      <strong>Expected Answer:</strong> {fb.correctAnswerText}
                    </div>
                  )}
                  {fb.explanation && (
                    <div>
                      <strong>Explanation:</strong> {fb.explanation}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {!result && questions.length > 0 && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="royal"
            disabled={submitting}
            onClick={() => void handleSubmit()}
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Submit Practice Test
          </Button>
        </div>
      )}
    </div>
  );
}
