"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Course, ExamType } from "@/types/domain";

interface ExamRow {
  id: string;
  title: string;
  exam_type: ExamType;
  total_marks: number;
  passing_marks: number;
  duration_minutes: number;
  max_attempts: number;
  status: string;
  course_id: string;
}

interface QuestionSummary {
  id: string;
  prompt: string;
  question_type: string;
  default_marks: number;
  default_negative_marks: number;
  difficulty: string;
}

export function AdminExamsManager({
  courses,
  questions,
  initialExams,
}: {
  courses: Course[];
  questions: QuestionSummary[];
  initialExams: ExamRow[];
}) {
  const [exams, setExams] = useState(initialExams);
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [examType, setExamType] = useState<ExamType>("weekly_test");
  const [duration, setDuration] = useState("30");
  const [passing, setPassing] = useState("4");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [negMarking, setNegMarking] = useState(false);
  const [randomizeQ, setRandomizeQ] = useState(true);
  const [showImmediate, setShowImmediate] = useState(true);
  const [instructions, setInstructions] = useState("");
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const toggleQ = (id: string) => {
    setSelectedQIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const totalSelectedMarks = questions
    .filter((q) => selectedQIds.includes(q.id))
    .reduce((sum, q) => sum + Number(q.default_marks), 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !courseId) return;
    if (selectedQIds.length === 0) {
      toast.error("Select at least one question from the question bank");
      return;
    }
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const totalMarks = Math.max(1, totalSelectedMarks);
      const passingMarks = Math.min(totalMarks, Math.max(0, Number(passing) || 0));

      const { data: exam, error } = await supabase
        .from("exams")
        .insert({
          course_id: courseId,
          title: title.trim(),
          instructions: instructions.trim() || null,
          exam_type: examType,
          total_marks: totalMarks,
          passing_marks: passingMarks,
          duration_minutes: Math.max(1, Number(duration) || 30),
          max_attempts: Math.max(1, Number(maxAttempts) || 1),
          negative_marking_enabled: negMarking,
          randomize_questions: randomizeQ,
          randomize_options: true,
          show_results_immediately: showImmediate,
          status: "draft",
        })
        .select("id, title, exam_type, total_marks, passing_marks, duration_minutes, max_attempts, status, course_id")
        .single();

      if (error || !exam) {
        toast.error(error?.message || "Could not create exam");
        return;
      }

      const eqRows = selectedQIds.map((qid, idx) => {
        const q = questions.find((x) => x.id === qid);
        return {
          exam_id: exam.id,
          question_id: qid,
          marks: q?.default_marks ?? 1,
          negative_marks: negMarking ? (q?.default_negative_marks ?? 0) : 0,
          sort_order: idx + 1,
        };
      });

      const { error: eqErr } = await supabase.from("exam_questions").insert(eqRows);
      if (eqErr) {
        toast.error(eqErr.message);
        return;
      }

      setExams((prev) => [exam as ExamRow, ...prev]);
      setTitle("");
      setInstructions("");
      setSelectedQIds([]);
      toast.success("Exam created in draft status");
    } finally {
      setBusy(false);
    }
  };

  const publishExam = async (id: string, nextStatus: "published" | "archived") => {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.from("exams").update({ status: nextStatus }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setExams((prev) => prev.map((e) => (e.id === id ? { ...e, status: nextStatus } : e)));
    toast.success(`Exam ${nextStatus}`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Create Examination</CardTitle>
          <CardDescription>Total marks calculate automatically from selected questions.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <Input placeholder="Exam title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <div className="grid grid-cols-2 gap-2">
              <select
                className="h-10 rounded-lg border border-input bg-background px-2 text-sm"
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <select
                className="h-10 rounded-lg border border-input bg-background px-2 text-sm"
                value={examType}
                onChange={(e) => setExamType(e.target.value as ExamType)}
              >
                <option value="daily_test">Daily Test</option>
                <option value="weekly_test">Weekly Test</option>
                <option value="module_test">Module Test</option>
                <option value="practice_test">Practice Test</option>
                <option value="mock_test">Mock Test</option>
                <option value="final_exam">Final Exam</option>
                <option value="coding_assessment">Coding Assessment</option>
                <option value="aptitude_test">Aptitude Test</option>
                <option value="communication_assessment">Communication Assessment</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">Duration (m)</Label>
                <Input type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Pass Marks</Label>
                <Input type="number" min={0} value={passing} onChange={(e) => setPassing(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Max Attempts</Label>
                <Input type="number" min={1} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />
              </div>
            </div>
            <Textarea placeholder="Instructions for students..." value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={randomizeQ} onChange={(e) => setRandomizeQ(e.target.checked)} />
                Randomize questions
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={negMarking} onChange={(e) => setNegMarking(e.target.checked)} />
                Negative marking
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showImmediate} onChange={(e) => setShowImmediate(e.target.checked)} />
                Instant results
              </label>
            </div>

            <div className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                <span>Pick Questions ({selectedQIds.length})</span>
                <span>Total: {totalSelectedMarks} marks</span>
              </div>
              <div className="custom-scrollbar max-h-48 space-y-1.5 overflow-y-auto">
                {questions.map((q) => (
                  <label key={q.id} className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 text-xs hover:bg-royal-50">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={selectedQIds.includes(q.id)}
                      onChange={() => toggleQ(q.id)}
                    />
                    <span className="line-clamp-2 flex-1">
                      {q.prompt} <span className="text-muted-foreground">({q.default_marks}m · {q.difficulty})</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create Exam
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-7">
        {exams.map((exam) => (
          <Card key={exam.id} className="border-royal-100/80">
            <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-base font-semibold text-royal-950">{exam.title}</h3>
                  <Badge variant={exam.status === "published" ? "success" : "warning"}>{exam.status}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {exam.exam_type.replace(/_/g, " ")} · {exam.duration_minutes} mins · {exam.total_marks} marks (Pass: {exam.passing_marks}) · Max {exam.max_attempts} attempt(s)
                </div>
              </div>
              <div className="flex gap-2">
                {exam.status !== "published" && (
                  <Button size="sm" variant="outline" onClick={() => publishExam(exam.id, "published")}>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Publish
                  </Button>
                )}
                {exam.status === "published" && (
                  <Button size="sm" variant="ghost" onClick={() => publishExam(exam.id, "archived")}>
                    Archive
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
