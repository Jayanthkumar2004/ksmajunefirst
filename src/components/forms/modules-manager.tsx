"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Course, LessonItem, ModuleItem } from "@/types/domain";

export function ModulesManager({
  courses,
  initialModules,
  initialLessons,
}: {
  courses: Course[];
  initialModules: ModuleItem[];
  initialLessons: LessonItem[];
}) {
  const [selectedCourseId, setSelectedCourseId] = useState(courses[0]?.id ?? "");
  const [modules, setModules] = useState(initialModules);
  const [lessons, setLessons] = useState(initialLessons);
  const [modTitle, setModTitle] = useState("");
  const [modDesc, setModDesc] = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonModuleId, setLessonModuleId] = useState(initialModules[0]?.id ?? "");
  const [lessonType, setLessonType] = useState<LessonItem["lesson_type"]>("article");
  const [videoUrl, setVideoUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const visibleModules = modules
    .filter((m) => !selectedCourseId || m.course_id === selectedCourseId)
    .sort((a, b) => a.sort_order - b.sort_order);

  const addModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !modTitle.trim()) return;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("modules")
        .insert({
          course_id: selectedCourseId,
          title: modTitle.trim(),
          description: modDesc.trim() || null,
          sort_order: visibleModules.length + 1,
          status: "published",
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to add module");
        return;
      }
      setModules((prev) => [...prev, data as ModuleItem]);
      setModTitle("");
      setModDesc("");
      toast.success("Module created");
    } finally {
      setBusy(false);
    }
  };

  const reorderModule = async (mod: ModuleItem, direction: -1 | 1) => {
    const idx = visibleModules.findIndex((m) => m.id === mod.id);
    const swap = visibleModules[idx + direction];
    if (!swap) return;
    const supabase = createSupabaseBrowserClient();
    await Promise.all([
      supabase.from("modules").update({ sort_order: swap.sort_order }).eq("id", mod.id),
      supabase.from("modules").update({ sort_order: mod.sort_order }).eq("id", swap.id),
    ]);
    setModules((prev) =>
      prev.map((m) =>
        m.id === mod.id
          ? { ...m, sort_order: swap.sort_order }
          : m.id === swap.id
            ? { ...m, sort_order: mod.sort_order }
            : m,
      ),
    );
    toast.success("Module order updated");
  };

  const addLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lessonModuleId || !lessonTitle.trim()) return;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const count = lessons.filter((l) => l.module_id === lessonModuleId).length;
      const { data, error } = await supabase
        .from("lessons")
        .insert({
          module_id: lessonModuleId,
          title: lessonTitle.trim(),
          lesson_type: lessonType,
          video_url: lessonType === "video" ? videoUrl.trim() || null : null,
          external_url: lessonType === "external" ? videoUrl.trim() || null : null,
          sort_order: count + 1,
          is_required: true,
          status: "published",
        })
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to add lesson");
        return;
      }
      setLessons((prev) => [...prev, data as LessonItem]);
      setLessonTitle("");
      setVideoUrl("");
      toast.success("Lesson published");
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (lessonId: string, file: File | undefined) => {
    if (!file) return;
    const supabase = createSupabaseBrowserClient();
    const path = `${lessonId}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { error: uploadErr } = await supabase.storage
      .from("learning-materials")
      .upload(path, file, { upsert: false });
    if (uploadErr) {
      toast.error(uploadErr.message);
      return;
    }
    const { error: dbErr } = await supabase.from("lesson_resources").insert({
      lesson_id: lessonId,
      title: file.name,
      resource_type: file.type.includes("pdf") ? "pdf" : file.type.includes("image") ? "image" : "other",
      storage_bucket: "learning-materials",
      storage_path: path,
      mime_type: file.type,
      file_size_bytes: file.size,
    });
    if (dbErr) {
      toast.error(dbErr.message);
      return;
    }
    toast.success(`Uploaded ${file.name} to Supabase Storage`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Label className="text-sm font-semibold">Course:</Label>
        <select
          className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-royal-100/80">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Add Module</CardTitle>
            <CardDescription>Create a new curriculum module inside the selected course.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={addModule} className="space-y-3">
              <Input value={modTitle} onChange={(e) => setModTitle(e.target.value)} placeholder="Module title" required />
              <Textarea value={modDesc} onChange={(e) => setModDesc(e.target.value)} placeholder="Description & objectives" />
              <Button type="submit" variant="royal" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Add Module
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-royal-100/80">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Add Lesson / Content</CardTitle>
            <CardDescription>Add videos, articles, PDFs, or external references.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={addLesson} className="space-y-3">
              <select
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                value={lessonModuleId}
                onChange={(e) => setLessonModuleId(e.target.value)}
              >
                {visibleModules.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
              <Input value={lessonTitle} onChange={(e) => setLessonTitle(e.target.value)} placeholder="Lesson title" required />
              <div className="grid grid-cols-2 gap-2">
                <select
                  className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  value={lessonType}
                  onChange={(e) => setLessonType(e.target.value as LessonItem["lesson_type"])}
                >
                  <option value="article">Article / Notes</option>
                  <option value="video">Video Link</option>
                  <option value="document">PDF / Document</option>
                  <option value="external">External Link</option>
                </select>
                <Input
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="Optional URL"
                />
              </div>
              <Button type="submit" variant="royal" disabled={busy}>Add Lesson</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        {visibleModules.map((mod, idx) => {
          const modLessons = lessons
            .filter((l) => l.module_id === mod.id)
            .sort((a, b) => a.sort_order - b.sort_order);

          return (
            <Card key={mod.id} className="border-royal-100/80">
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">Module {idx + 1}</Badge>
                    <CardTitle>{mod.title}</CardTitle>
                    <Badge variant={mod.status === "published" ? "success" : "warning"}>{mod.status}</Badge>
                  </div>
                  <CardDescription className="mt-1">{mod.description}</CardDescription>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => reorderModule(mod, -1)} disabled={idx === 0} aria-label="Move module up">
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => reorderModule(mod, 1)} disabled={idx === visibleModules.length - 1} aria-label="Move module down">
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {modLessons.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No lessons yet in this module.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {modLessons.map((lesson) => (
                      <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                        <div>
                          <span className="font-medium text-royal-950">{lesson.title}</span>
                          <Badge variant="outline" className="ml-2 text-[10px] uppercase">{lesson.lesson_type}</Badge>
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-input bg-royal-50 px-3 py-1.5 text-xs font-medium text-royal-800 hover:bg-royal-100">
                          <Upload className="h-3.5 w-3.5" />
                          Upload PDF/Material
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => void handleFileUpload(lesson.id, e.target.files?.[0])}
                          />
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
