"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle, ExternalLink, FileText, PlayCircle } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LessonItem, ModuleItem } from "@/types/domain";

export function CoursePlayerClient({
  studentId,
  modules,
  lessons,
  initialCompletedIds,
}: {
  studentId: string;
  modules: ModuleItem[];
  lessons: LessonItem[];
  initialCompletedIds: string[];
}) {
  const [completed, setCompleted] = useState<Set<string>>(new Set(initialCompletedIds));
  const [toggling, setToggling] = useState<string | null>(null);

  const toggleLesson = async (lessonId: string) => {
    setToggling(lessonId);
    const nextDone = !completed.has(lessonId);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("lesson_progress").upsert(
        {
          student_id: studentId,
          lesson_id: lessonId,
          is_completed: nextDone,
          completed_at: nextDone ? new Date().toISOString() : null,
        },
        { onConflict: "student_id,lesson_id" },
      );
      if (error) {
        toast.error(error.message);
        return;
      }
      setCompleted((prev) => {
        const copy = new Set(prev);
        if (nextDone) copy.add(lessonId);
        else copy.delete(lessonId);
        return copy;
      });
      toast.success(nextDone ? "Lesson marked complete!" : "Lesson marked incomplete");
    } finally {
      setToggling(null);
    }
  };

  return (
    <div className="space-y-5">
      {modules.map((mod, idx) => {
        const modLessons = lessons
          .filter((l) => l.module_id === mod.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        const doneCount = modLessons.filter((l) => completed.has(l.id)).length;

        return (
          <Card key={mod.id} className="border-royal-100/80">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">Module {idx + 1}</Badge>
                  <CardTitle>{mod.title}</CardTitle>
                </div>
                <Badge variant={doneCount === modLessons.length && modLessons.length > 0 ? "success" : "outline"}>
                  {doneCount}/{modLessons.length} completed
                </Badge>
              </div>
              <CardDescription>{mod.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {modLessons.map((lesson) => {
                const isDone = completed.has(lesson.id);
                const Icon = lesson.lesson_type === "video" ? PlayCircle : lesson.lesson_type === "external" ? ExternalLink : FileText;
                return (
                  <div
                    key={lesson.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                      isDone ? "border-success/30 bg-success/10" : "border-border bg-surface"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        disabled={toggling === lesson.id}
                        onClick={() => toggleLesson(lesson.id)}
                        className="mt-0.5 text-royal-600 hover:text-royal-800"
                        aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                      >
                        {isDone ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-400" />
                        )}
                      </button>
                      <div>
                        <div className="flex items-center gap-2 text-sm font-medium text-royal-950">
                          <Icon className="h-4 w-4 text-royal-500" />
                          <span>{lesson.title}</span>
                          {lesson.is_required && <Badge variant="outline" className="text-[10px]">Required</Badge>}
                        </div>
                        {lesson.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{lesson.description}</p>
                        )}
                      </div>
                    </div>
                    {(lesson.video_url || lesson.external_url) && (
                      <a
                        href={(lesson.video_url || lesson.external_url) ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-royal-700 hover:underline"
                      >
                        Open Resource →
                      </a>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
