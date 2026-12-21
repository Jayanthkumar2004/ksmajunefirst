"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  Eye,
  FileText,
  PlayCircle,
  Video,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fileTypeLabel, formatBytes, getYouTubeEmbedUrl } from "@/lib/content-helpers";
import { formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LessonItem, ModuleItem } from "@/types/domain";

export interface StudentLessonResource {
  id: string;
  lesson_id: string;
  title: string;
  resource_type: string;
  storage_bucket: string | null;
  storage_path: string | null;
  external_url: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  signed_url: string | null;
}

export interface StudentCourseMeeting {
  id: string;
  title: string;
  description: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_url: string;
  materials_url?: string | null;
  status: string;
}

export function CoursePlayerClient({
  studentId,
  modules,
  lessons,
  resources = [],
  meetings = [],
  initialCompletedIds,
}: {
  studentId: string;
  modules: ModuleItem[];
  lessons: LessonItem[];
  resources?: StudentLessonResource[];
  meetings?: StudentCourseMeeting[];
  initialCompletedIds: string[];
}) {
  const [completed, setCompleted] = useState<Set<string>>(new Set(initialCompletedIds));
  const [toggling, setToggling] = useState<string | null>(null);
  const [openVideoId, setOpenVideoId] = useState<string | null>(null);
  const [openNotesId, setOpenNotesId] = useState<string | null>(null);
  const [previewPdfId, setPreviewPdfId] = useState<string | null>(null);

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
      {/* Live Course Meetings */}
      {meetings.length > 0 && (
        <Card className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-4 w-4 text-primary" /> Live Class &amp; Meeting Links
            </CardTitle>
            <CardDescription>Join scheduled Google Meet, Zoom, or Teams sessions for this course.</CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {meetings.map((m) => (
              <div key={m.id} className="space-y-3 px-5 py-4 text-sm">
                {m.materials_url && (
                  <a
                    href={m.materials_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block overflow-hidden rounded-lg border border-border bg-white"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={m.materials_url}
                      alt={m.title}
                      className="max-h-64 w-full object-contain"
                    />
                  </a>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{m.title}</span>
                      {m.status === "live" && <Badge variant="success">Live Now</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateTime(m.scheduled_start)} &rarr; {formatDateTime(m.scheduled_end)}
                    </div>
                    {m.description && (
                      <p className="whitespace-pre-line text-xs text-muted-foreground">{m.description}</p>
                    )}
                  </div>
                  <Button size="sm" variant="royal" asChild>
                    <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                      Join Meeting <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Modules & Lessons */}
      {modules.map((mod, idx) => {
        const modLessons = lessons
          .filter((l) => l.module_id === mod.id)
          .sort((a, b) => a.sort_order - b.sort_order);
        const doneCount = modLessons.filter((l) => completed.has(l.id)).length;

        return (
          <Card key={mod.id} className="border-border">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">Module {idx + 1}</Badge>
                  <CardTitle className="text-base">{mod.title}</CardTitle>
                </div>
                <Badge
                  variant={
                    doneCount === modLessons.length && modLessons.length > 0 ? "success" : "outline"
                  }
                >
                  {doneCount}/{modLessons.length} completed
                </Badge>
              </div>
              {mod.description && <CardDescription>{mod.description}</CardDescription>}
            </CardHeader>
            <CardContent className="space-y-3">
              {modLessons.length === 0 ? (
                <p className="text-xs text-muted-foreground">No published content in this module yet.</p>
              ) : (
                modLessons.map((lesson) => {
                  const isDone = completed.has(lesson.id);
                  const lessonFiles = resources.filter((r) => r.lesson_id === lesson.id);
                  const ytEmbed =
                    lesson.lesson_type === "video" ? getYouTubeEmbedUrl(lesson.video_url) : null;
                  const Icon =
                    lesson.lesson_type === "video"
                      ? PlayCircle
                      : lesson.lesson_type === "external"
                        ? Video
                        : FileText;

                  return (
                    <div
                      key={lesson.id}
                      className={`space-y-3 rounded-xl border p-4 transition-colors ${
                        isDone ? "border-success/30 bg-success/[0.06]" : "border-border bg-surface"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <button
                            type="button"
                            disabled={toggling === lesson.id}
                            onClick={() => void toggleLesson(lesson.id)}
                            className="mt-0.5 shrink-0 text-primary"
                            aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="h-5 w-5 text-muted-foreground" />
                            )}
                          </button>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                              <Icon className="h-4 w-4 shrink-0 text-primary" />
                              <span>{lesson.title}</span>
                              {lesson.is_required && (
                                <Badge variant="outline" className="text-[10px]">
                                  Required
                                </Badge>
                              )}
                            </div>
                            {lesson.description && (
                              <p className="text-xs text-muted-foreground">{lesson.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {lesson.lesson_type === "video" && lesson.video_url && (
                            <>
                              {ytEmbed && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="royal"
                                  onClick={() =>
                                    setOpenVideoId((prev) => (prev === lesson.id ? null : lesson.id))
                                  }
                                >
                                  <PlayCircle className="h-3.5 w-3.5" />
                                  {openVideoId === lesson.id ? "Hide Video" : "Watch Video"}
                                </Button>
                              )}
                              <Button type="button" size="sm" variant="outline" asChild>
                                <a href={lesson.video_url} target="_blank" rel="noopener noreferrer">
                                  Open <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </Button>
                            </>
                          )}
                          {lesson.lesson_type === "external" && lesson.external_url && (
                            <Button type="button" size="sm" variant="royal" asChild>
                              <a href={lesson.external_url} target="_blank" rel="noopener noreferrer">
                                <Video className="h-3.5 w-3.5" /> Watch Recording
                              </a>
                            </Button>
                          )}
                          {lesson.lesson_type === "article" && lesson.content_markdown && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setOpenNotesId((prev) => (prev === lesson.id ? null : lesson.id))
                              }
                            >
                              <FileText className="h-3.5 w-3.5" />
                              {openNotesId === lesson.id ? "Hide Notes" : "Read Notes"}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Embedded YouTube Player */}
                      {ytEmbed && openVideoId === lesson.id && (
                        <div className="aspect-video w-full overflow-hidden rounded-lg border border-border bg-black">
                          <iframe
                            src={ytEmbed}
                            title={lesson.title}
                            className="h-full w-full"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      )}

                      {/* Text Notes Content */}
                      {lesson.lesson_type === "article" &&
                        lesson.content_markdown &&
                        openNotesId === lesson.id && (
                          <div className="whitespace-pre-wrap rounded-lg border border-border bg-elevated/40 p-4 text-sm leading-relaxed text-foreground">
                            {lesson.content_markdown}
                          </div>
                        )}

                      {/* Attached PDF / PPT / DOC / Image Files */}
                      {lessonFiles.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {lessonFiles.map((res) => {
                            const url = res.signed_url || res.external_url;
                            const isPdf =
                              res.resource_type === "pdf" ||
                              /\.pdf$/i.test(res.storage_path ?? res.title);
                            return (
                              <div
                                key={res.id}
                                className="space-y-2 rounded-lg border border-border bg-elevated/35 p-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2 text-xs">
                                    <Badge variant="secondary" className="text-[10px]">
                                      {fileTypeLabel(res.storage_path ?? res.title, res.resource_type)}
                                    </Badge>
                                    <span className="truncate font-medium text-foreground">
                                      {res.title}
                                    </span>
                                    {res.file_size_bytes ? (
                                      <span className="text-muted-foreground">
                                        ({formatBytes(res.file_size_bytes)})
                                      </span>
                                    ) : null}
                                  </div>
                                  {url && (
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {isPdf && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 px-2 text-xs"
                                          onClick={() =>
                                            setPreviewPdfId((prev) =>
                                              prev === res.id ? null : res.id,
                                            )
                                          }
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                          {previewPdfId === res.id ? "Hide" : "Preview"}
                                        </Button>
                                      )}
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-xs"
                                        asChild
                                      >
                                        <a href={url} target="_blank" rel="noopener noreferrer">
                                          <ExternalLink className="h-3.5 w-3.5" /> Open
                                        </a>
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="royal"
                                        className="h-7 px-2 text-xs"
                                        asChild
                                      >
                                        <a
                                          href={url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          download={res.title}
                                        >
                                          <Download className="h-3.5 w-3.5" /> Download
                                        </a>
                                      </Button>
                                    </div>
                                  )}
                                </div>
                                {isPdf && url && previewPdfId === res.id && (
                                  <iframe
                                    src={url}
                                    title={res.title}
                                    className="h-96 w-full rounded-md border border-border bg-white"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
