"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  FileText,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { detectResourceType, fileTypeLabel, formatBytes } from "@/lib/content-helpers";
import { formatDateTime } from "@/lib/utils";
import type { ContentStatus, Course, LessonItem, ModuleItem } from "@/types/domain";

export interface LessonResourceRow {
  id: string;
  lesson_id: string;
  title: string;
  resource_type: string;
  storage_bucket: string | null;
  storage_path: string | null;
  external_url: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  created_at: string;
  signed_url: string | null;
}

export interface CourseMeetingRow {
  id: string;
  course_id: string | null;
  title: string;
  description: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_url: string;
  status: string;
}

type ContentCreateTab = "youtube" | "file" | "notes" | "recording" | "meeting";

const ACCEPTED_FILES =
  ".pdf,.ppt,.pptx,.doc,.docx,.txt,.md,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp,text/plain,text/markdown";

function toIstInputValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hr = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hr}:${get("minute")}`;
}

function istInputToIso(value: string): string {
  if (!value) return "";
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    return new Date(value).toISOString();
  }
  return new Date(`${value}:00+05:30`).toISOString();
}

export function ModulesManager({
  courses,
  initialModules,
  initialLessons,
  initialResources,
  initialMeetings,
  initialCourseId,
  hostId,
}: {
  courses: Course[];
  initialModules: ModuleItem[];
  initialLessons: LessonItem[];
  initialResources: LessonResourceRow[];
  initialMeetings: CourseMeetingRow[];
  initialCourseId?: string;
  hostId: string;
}) {
  const defaultCourse =
    (initialCourseId && courses.some((c) => c.id === initialCourseId) ? initialCourseId : courses[0]?.id) ?? "";
  const [selectedCourseId, setSelectedCourseId] = useState(defaultCourse);
  const [modules, setModules] = useState(initialModules);
  const [lessons, setLessons] = useState(initialLessons);
  const [resources, setResources] = useState(initialResources);
  const [meetings, setMeetings] = useState(initialMeetings);

  // Module create form
  const [modTitle, setModTitle] = useState("");
  const [modDesc, setModDesc] = useState("");
  const [modBusy, setModBusy] = useState(false);

  // Unified Content create form
  const [tab, setTab] = useState<ContentCreateTab>("youtube");
  const visibleModules = useMemo(
    () =>
      modules
        .filter((m) => !selectedCourseId || m.course_id === selectedCourseId)
        .sort((a, b) => a.sort_order - b.sort_order),
    [modules, selectedCourseId],
  );
  const [contentModuleId, setContentModuleId] = useState(
    initialModules.find((m) => m.course_id === defaultCourse)?.id ?? initialModules[0]?.id ?? "",
  );
  const [cTitle, setCTitle] = useState("");
  const [cDesc, setCDesc] = useState("");
  const [cUrl, setCUrl] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cFile, setCFile] = useState<File | null>(null);
  const [cStart, setCStart] = useState("");
  const [cEnd, setCEnd] = useState("");
  const [contentBusy, setContentBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Edit Module Modal
  const [editingMod, setEditingMod] = useState<ModuleItem | null>(null);
  const [emTitle, setEmTitle] = useState("");
  const [emDesc, setEmDesc] = useState("");
  const [emStatus, setEmStatus] = useState<ContentStatus>("published");

  // Edit Lesson Modal (YouTube / Notes / Recording / Document)
  const [editingLesson, setEditingLesson] = useState<LessonItem | null>(null);
  const [elModuleId, setElModuleId] = useState("");
  const [elTitle, setElTitle] = useState("");
  const [elDesc, setElDesc] = useState("");
  const [elUrl, setElUrl] = useState("");
  const [elNotes, setElNotes] = useState("");
  const [elStatus, setElStatus] = useState<ContentStatus>("published");

  // Edit / Replace Resource File Modal
  const [editingRes, setEditingRes] = useState<LessonResourceRow | null>(null);
  const [erTitle, setErTitle] = useState("");
  const [erFile, setErFile] = useState<File | null>(null);

  // Edit Meeting Modal
  const [editingMeeting, setEditingMeeting] = useState<CourseMeetingRow | null>(null);
  const [emeTitle, setEmeTitle] = useState("");
  const [emeDesc, setEmeDesc] = useState("");
  const [emeUrl, setEmeUrl] = useState("");
  const [emeStart, setEmeStart] = useState("");
  const [emeEnd, setEmeEnd] = useState("");
  const [emeStatus, setEmeStatus] = useState("scheduled");

  const effectiveModuleId =
    visibleModules.some((m) => m.id === contentModuleId)
      ? contentModuleId
      : visibleModules[0]?.id ?? "";

  const courseMeetings = useMemo(
    () =>
      meetings
        .filter((m) => !selectedCourseId || m.course_id === selectedCourseId)
        .sort((a, b) => new Date(b.scheduled_start).getTime() - new Date(a.scheduled_start).getTime()),
    [meetings, selectedCourseId],
  );

  const handleCourseChange = (nextCourseId: string) => {
    setSelectedCourseId(nextCourseId);
    const firstMod = modules
      .filter((m) => m.course_id === nextCourseId)
      .sort((a, b) => a.sort_order - b.sort_order)[0];
    setContentModuleId(firstMod?.id ?? "");
  };

  // ---------------- MODULE CRUD ----------------
  const addModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !modTitle.trim()) return;
    setModBusy(true);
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
      const created = data as ModuleItem;
      setModules((prev) => [...prev, created]);
      setContentModuleId(created.id);
      setModTitle("");
      setModDesc("");
      toast.success("Module created");
    } finally {
      setModBusy(false);
    }
  };

  const openEditMod = (mod: ModuleItem) => {
    setEditingMod(mod);
    setEmTitle(mod.title);
    setEmDesc(mod.description ?? "");
    setEmStatus(mod.status);
  };

  const saveEditMod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMod || !emTitle.trim()) return;
    setBusyId(editingMod.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("modules")
        .update({
          title: emTitle.trim(),
          description: emDesc.trim() || null,
          status: emStatus,
        })
        .eq("id", editingMod.id)
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to update module");
        return;
      }
      setModules((prev) => prev.map((m) => (m.id === editingMod.id ? (data as ModuleItem) : m)));
      setEditingMod(null);
      toast.success("Module updated");
    } finally {
      setBusyId(null);
    }
  };

  const deleteModule = async (mod: ModuleItem) => {
    const modLessons = lessons.filter((l) => l.module_id === mod.id);
    const msg =
      modLessons.length > 0
        ? `Delete module "${mod.title}" and all ${modLessons.length} lesson(s) inside it?`
        : `Delete module "${mod.title}"?`;
    if (!window.confirm(msg)) return;
    setBusyId(mod.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const lessonIds = new Set(modLessons.map((l) => l.id));
      const storagePaths = resources
        .filter((r) => lessonIds.has(r.lesson_id) && r.storage_bucket === "learning-materials" && r.storage_path)
        .map((r) => r.storage_path as string);
      if (storagePaths.length > 0) {
        await supabase.storage.from("learning-materials").remove(storagePaths);
      }
      const { error } = await supabase.from("modules").delete().eq("id", mod.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setModules((prev) => prev.filter((m) => m.id !== mod.id));
      setLessons((prev) => prev.filter((l) => l.module_id !== mod.id));
      setResources((prev) => prev.filter((r) => !lessonIds.has(r.lesson_id)));
      toast.success("Module deleted");
    } finally {
      setBusyId(null);
    }
  };

  const reorderModule = async (mod: ModuleItem, direction: -1 | 1) => {
    const idx = visibleModules.findIndex((m) => m.id === mod.id);
    const swap = visibleModules[idx + direction];
    if (!swap) return;
    const supabase = createSupabaseBrowserClient();
    const [r1, r2] = await Promise.all([
      supabase.from("modules").update({ sort_order: swap.sort_order }).eq("id", mod.id),
      supabase.from("modules").update({ sort_order: mod.sort_order }).eq("id", swap.id),
    ]);
    if (r1.error || r2.error) {
      toast.error(r1.error?.message || r2.error?.message || "Reorder failed");
      return;
    }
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

  // ---------------- UNIFIED CONTENT CREATE ----------------
  const handleAddContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim()) {
      toast.error("Title is required");
      return;
    }
    setContentBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();

      if (tab === "meeting") {
        if (!cUrl.trim() || !cStart || !cEnd) {
          toast.error("Meeting URL, start time, and end time are required");
          return;
        }
        const startIso = istInputToIso(cStart);
        const endIso = istInputToIso(cEnd);
        if (new Date(endIso) <= new Date(startIso)) {
          toast.error("End time must be after start time");
          return;
        }
        const { data, error } = await supabase
          .from("meetings")
          .insert({
            title: cTitle.trim(),
            description: cDesc.trim() || null,
            course_id: selectedCourseId || null,
            host_id: hostId,
            scheduled_start: startIso,
            scheduled_end: endIso,
            meeting_url: cUrl.trim(),
            status: "scheduled",
          })
          .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, status")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to create meeting link");
          return;
        }
        setMeetings((prev) => [data as CourseMeetingRow, ...prev]);
        setCTitle("");
        setCDesc("");
        setCUrl("");
        setCStart("");
        setCEnd("");
        toast.success("Live meeting link added");
        return;
      }

      if (!effectiveModuleId) {
        toast.error("Please create/select a module first");
        return;
      }
      const nextOrder = lessons.filter((l) => l.module_id === effectiveModuleId).length + 1;

      if (tab === "youtube") {
        if (!cUrl.trim()) {
          toast.error("YouTube URL is required");
          return;
        }
        const { data, error } = await supabase
          .from("lessons")
          .insert({
            module_id: effectiveModuleId,
            title: cTitle.trim(),
            description: cDesc.trim() || null,
            lesson_type: "video",
            video_url: cUrl.trim(),
            sort_order: nextOrder,
            is_required: true,
            status: "published",
          })
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to add YouTube video");
          return;
        }
        setLessons((prev) => [...prev, data as LessonItem]);
        setCTitle("");
        setCDesc("");
        setCUrl("");
        toast.success("YouTube video added");
        return;
      }

      if (tab === "notes") {
        if (!cNotes.trim() && !cDesc.trim()) {
          toast.error("Enter lesson notes or description");
          return;
        }
        const { data, error } = await supabase
          .from("lessons")
          .insert({
            module_id: effectiveModuleId,
            title: cTitle.trim(),
            description: cDesc.trim() || null,
            lesson_type: "article",
            content_markdown: cNotes.trim() || cDesc.trim(),
            sort_order: nextOrder,
            is_required: true,
            status: "published",
          })
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to add text notes");
          return;
        }
        setLessons((prev) => [...prev, data as LessonItem]);
        setCTitle("");
        setCDesc("");
        setCNotes("");
        toast.success("Text notes added");
        return;
      }

      if (tab === "recording") {
        if (!cUrl.trim()) {
          toast.error("Recorded session URL is required");
          return;
        }
        const { data, error } = await supabase
          .from("lessons")
          .insert({
            module_id: effectiveModuleId,
            title: cTitle.trim(),
            description: cDesc.trim() || null,
            lesson_type: "external",
            external_url: cUrl.trim(),
            sort_order: nextOrder,
            is_required: false,
            status: "published",
          })
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to add recorded session");
          return;
        }
        setLessons((prev) => [...prev, data as LessonItem]);
        setCTitle("");
        setCDesc("");
        setCUrl("");
        toast.success("Recorded session link added");
        return;
      }

      if (tab === "file") {
        if (!cFile) {
          toast.error("Please select a PDF, PPT/PPTX, DOC/DOCX, or image file");
          return;
        }
        const { data: lessonData, error: lErr } = await supabase
          .from("lessons")
          .insert({
            module_id: effectiveModuleId,
            title: cTitle.trim(),
            description: cDesc.trim() || null,
            lesson_type: "document",
            sort_order: nextOrder,
            is_required: true,
            status: "published",
          })
          .select("*")
          .single();
        if (lErr || !lessonData) {
          toast.error(lErr?.message || "Failed to create document lesson");
          return;
        }
        const createdLesson = lessonData as LessonItem;
        const ok = await uploadResourceFile(createdLesson.id, cFile, cTitle.trim());
        setLessons((prev) => [...prev, createdLesson]);
        if (ok) {
          setCTitle("");
          setCDesc("");
          setCFile(null);
        }
      }
    } finally {
      setContentBusy(false);
    }
  };

  // ---------------- LESSON CRUD ----------------
  const openEditLesson = (lesson: LessonItem) => {
    setEditingLesson(lesson);
    setElModuleId(lesson.module_id);
    setElTitle(lesson.title);
    setElDesc(lesson.description ?? "");
    setElUrl(
      lesson.lesson_type === "video"
        ? lesson.video_url ?? ""
        : lesson.lesson_type === "external"
          ? lesson.external_url ?? ""
          : "",
    );
    setElNotes(lesson.content_markdown ?? "");
    setElStatus(lesson.status);
  };

  const saveEditLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson || !elTitle.trim()) return;
    setBusyId(editingLesson.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const updates: Record<string, unknown> = {
        module_id: elModuleId,
        title: elTitle.trim(),
        description: elDesc.trim() || null,
        status: elStatus,
      };
      if (editingLesson.lesson_type === "video") {
        updates.video_url = elUrl.trim() || null;
      } else if (editingLesson.lesson_type === "external") {
        updates.external_url = elUrl.trim() || null;
      } else if (editingLesson.lesson_type === "article") {
        updates.content_markdown = elNotes.trim() || null;
      }

      const { data, error } = await supabase
        .from("lessons")
        .update(updates)
        .eq("id", editingLesson.id)
        .select("*")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to update content");
        return;
      }
      setLessons((prev) => prev.map((l) => (l.id === editingLesson.id ? (data as LessonItem) : l)));
      setEditingLesson(null);
      toast.success("Content updated");
    } finally {
      setBusyId(null);
    }
  };

  const toggleLessonStatus = async (lesson: LessonItem) => {
    setBusyId(lesson.id);
    try {
      const nextStatus: ContentStatus = lesson.status === "published" ? "draft" : "published";
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("lessons")
        .update({ status: nextStatus })
        .eq("id", lesson.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setLessons((prev) =>
        prev.map((l) => (l.id === lesson.id ? { ...l, status: nextStatus } : l)),
      );
      toast.success(`Item ${nextStatus}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteLesson = async (lesson: LessonItem) => {
    if (!window.confirm(`Delete "${lesson.title}" and any attached files?`)) return;
    setBusyId(lesson.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const attached = resources.filter((r) => r.lesson_id === lesson.id);
      const storagePaths = attached
        .filter((r) => r.storage_bucket === "learning-materials" && r.storage_path)
        .map((r) => r.storage_path as string);
      if (storagePaths.length > 0) {
        const { error: stErr } = await supabase.storage
          .from("learning-materials")
          .remove(storagePaths);
        if (stErr) {
          toast.error(`Storage cleanup warning: ${stErr.message}`);
        }
      }
      const { error } = await supabase.from("lessons").delete().eq("id", lesson.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setLessons((prev) => prev.filter((l) => l.id !== lesson.id));
      setResources((prev) => prev.filter((r) => r.lesson_id !== lesson.id));
      toast.success("Content deleted");
    } finally {
      setBusyId(null);
    }
  };

  // ---------------- FILE RESOURCE CRUD ----------------
  const uploadResourceFile = async (
    lessonId: string,
    file: File,
    customTitle?: string,
  ): Promise<boolean> => {
    const supabase = createSupabaseBrowserClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${lessonId}/${Date.now()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from("learning-materials")
      .upload(path, file, { upsert: false, contentType: file.type || undefined });
    if (uploadErr) {
      toast.error(uploadErr.message);
      return false;
    }

    const { data: inserted, error: dbErr } = await supabase
      .from("lesson_resources")
      .insert({
        lesson_id: lessonId,
        title: (customTitle?.trim() || file.name),
        resource_type: detectResourceType(file.name, file.type || ""),
        storage_bucket: "learning-materials",
        storage_path: path,
        mime_type: file.type || null,
        file_size_bytes: file.size,
      })
      .select("id, lesson_id, title, resource_type, storage_bucket, storage_path, external_url, mime_type, file_size_bytes, created_at")
      .single();

    if (dbErr || !inserted) {
      await supabase.storage.from("learning-materials").remove([path]);
      toast.error(dbErr?.message || "Failed to save file metadata");
      return false;
    }

    const { data: signed } = await supabase.storage
      .from("learning-materials")
      .createSignedUrl(path, 3600);

    setResources((prev) => [
      { ...(inserted as Omit<LessonResourceRow, "signed_url">), signed_url: signed?.signedUrl ?? null },
      ...prev,
    ]);
    toast.success(`Uploaded ${file.name}`);
    return true;
  };

  const handleQuickAttach = async (lessonId: string, file: File | undefined) => {
    if (!file) return;
    setBusyId(lessonId);
    try {
      await uploadResourceFile(lessonId, file);
    } finally {
      setBusyId(null);
    }
  };

  const openEditResource = (res: LessonResourceRow) => {
    setEditingRes(res);
    setErTitle(res.title);
    setErFile(null);
  };

  const saveEditResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRes || !erTitle.trim()) return;
    setBusyId(editingRes.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const updates: Record<string, unknown> = { title: erTitle.trim() };
      let nextSignedUrl = editingRes.signed_url;
      let oldPathToDelete: string | null = null;

      if (erFile) {
        const safeName = erFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const newPath = `${editingRes.lesson_id}/${Date.now()}-${safeName}`;
        const { error: upErr } = await supabase.storage
          .from("learning-materials")
          .upload(newPath, erFile, { upsert: false, contentType: erFile.type || undefined });
        if (upErr) {
          toast.error(upErr.message);
          return;
        }
        updates.storage_bucket = "learning-materials";
        updates.storage_path = newPath;
        updates.resource_type = detectResourceType(erFile.name, erFile.type || "");
        updates.mime_type = erFile.type || null;
        updates.file_size_bytes = erFile.size;
        if (editingRes.storage_bucket === "learning-materials" && editingRes.storage_path) {
          oldPathToDelete = editingRes.storage_path;
        }
        const { data: signed } = await supabase.storage
          .from("learning-materials")
          .createSignedUrl(newPath, 3600);
        nextSignedUrl = signed?.signedUrl ?? null;
      }

      const { data, error } = await supabase
        .from("lesson_resources")
        .update(updates)
        .eq("id", editingRes.id)
        .select("id, lesson_id, title, resource_type, storage_bucket, storage_path, external_url, mime_type, file_size_bytes, created_at")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to update file");
        return;
      }
      if (oldPathToDelete) {
        await supabase.storage.from("learning-materials").remove([oldPathToDelete]);
      }
      setResources((prev) =>
        prev.map((r) =>
          r.id === editingRes.id
            ? { ...(data as Omit<LessonResourceRow, "signed_url">), signed_url: nextSignedUrl }
            : r,
        ),
      );
      setEditingRes(null);
      toast.success("File updated");
    } finally {
      setBusyId(null);
    }
  };

  const deleteResource = async (res: LessonResourceRow) => {
    if (!window.confirm(`Delete file "${res.title}"?`)) return;
    setBusyId(res.id);
    try {
      const supabase = createSupabaseBrowserClient();
      if (res.storage_bucket === "learning-materials" && res.storage_path) {
        await supabase.storage.from("learning-materials").remove([res.storage_path]);
      }
      const { error } = await supabase.from("lesson_resources").delete().eq("id", res.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setResources((prev) => prev.filter((r) => r.id !== res.id));
      toast.success("File deleted");
    } finally {
      setBusyId(null);
    }
  };

  // ---------------- MEETING CRUD ----------------
  const openEditMeeting = (m: CourseMeetingRow) => {
    setEditingMeeting(m);
    setEmeTitle(m.title);
    setEmeDesc(m.description ?? "");
    setEmeUrl(m.meeting_url);
    setEmeStart(toIstInputValue(m.scheduled_start));
    setEmeEnd(toIstInputValue(m.scheduled_end));
    setEmeStatus(m.status);
  };

  const saveEditMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeeting || !emeTitle.trim() || !emeUrl.trim() || !emeStart || !emeEnd) return;
    const startIso = istInputToIso(emeStart);
    const endIso = istInputToIso(emeEnd);
    if (new Date(endIso) <= new Date(startIso)) {
      toast.error("End time must be after start time");
      return;
    }
    setBusyId(editingMeeting.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("meetings")
        .update({
          title: emeTitle.trim(),
          description: emeDesc.trim() || null,
          meeting_url: emeUrl.trim(),
          scheduled_start: startIso,
          scheduled_end: endIso,
          status: emeStatus,
        })
        .eq("id", editingMeeting.id)
        .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, status")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Failed to update meeting");
        return;
      }
      setMeetings((prev) => prev.map((m) => (m.id === editingMeeting.id ? (data as CourseMeetingRow) : m)));
      setEditingMeeting(null);
      toast.success("Meeting updated");
    } finally {
      setBusyId(null);
    }
  };

  const deleteMeeting = async (m: CourseMeetingRow) => {
    if (!window.confirm(`Delete meeting "${m.title}"?`)) return;
    setBusyId(m.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("meetings").delete().eq("id", m.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setMeetings((prev) => prev.filter((row) => row.id !== m.id));
      toast.success("Meeting deleted");
    } finally {
      setBusyId(null);
    }
  };

  const typeLabel = (type: LessonItem["lesson_type"]) => {
    if (type === "video") return "YouTube Video";
    if (type === "document") return "PDF / Doc";
    if (type === "external") return "Recording";
    return "Text Notes";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Label className="text-sm font-semibold">Course:</Label>
        <select
          className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          value={selectedCourseId}
          onChange={(e) => handleCourseChange(e.target.value)}
        >
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      {/* Create Module + Add Content */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-border lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-4 w-4 text-primary" /> Add Module
            </CardTitle>
            <CardDescription>Create a curriculum module inside this course.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={addModule} className="space-y-3">
              <Input
                value={modTitle}
                onChange={(e) => setModTitle(e.target.value)}
                placeholder="Module title"
                required
              />
              <Textarea
                rows={3}
                value={modDesc}
                onChange={(e) => setModDesc(e.target.value)}
                placeholder="Description & learning objectives"
              />
              <Button type="submit" variant="royal" className="w-full" disabled={modBusy}>
                {modBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Add Module
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-border lg:col-span-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Plus className="h-4 w-4 text-primary" /> Add Course Content
            </CardTitle>
            <CardDescription>
              Add YouTube links, upload PDF/PPT/DOC files, write notes, or attach meeting &amp; recording links.
            </CardDescription>
            <div className="flex flex-wrap gap-1.5 pt-2">
              {([
                ["youtube", "YouTube Video"],
                ["file", "PDF / PPT / DOC"],
                ["notes", "Text Notes"],
                ["recording", "Recorded Link"],
                ["meeting", "Live Meeting"],
              ] as Array<[ContentCreateTab, string]>).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setTab(k);
                    setCUrl("");
                    setCFile(null);
                  }}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    tab === k
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-muted-foreground hover:bg-elevated hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddContent} className="space-y-3">
              {tab !== "meeting" && (
                <div>
                  <Label className="text-xs">Module *</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-foreground"
                    value={effectiveModuleId}
                    onChange={(e) => setContentModuleId(e.target.value)}
                    required
                  >
                    {visibleModules.length === 0 && <option value="">Create a module first</option>}
                    {visibleModules.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input
                    required
                    value={cTitle}
                    onChange={(e) => setCTitle(e.target.value)}
                    placeholder={
                      tab === "youtube"
                        ? "e.g. Python Loops Explained"
                        : tab === "file"
                          ? "e.g. Module 1 Slides"
                          : tab === "notes"
                            ? "e.g. Key Concepts Summary"
                            : tab === "recording"
                              ? "e.g. Day 1 Class Recording"
                              : "e.g. Live Doubt Clearing"
                    }
                  />
                </div>
                {(tab === "youtube" || tab === "recording" || tab === "meeting") && (
                  <div>
                    <Label className="text-xs">
                      {tab === "youtube" ? "YouTube URL *" : tab === "recording" ? "Recording URL *" : "Meeting URL (Meet/Zoom/Teams) *"}
                    </Label>
                    <Input
                      required
                      type="url"
                      value={cUrl}
                      onChange={(e) => setCUrl(e.target.value)}
                      placeholder={
                        tab === "youtube"
                          ? "https://youtube.com/watch?v=..."
                          : "https://meet.google.com/..."
                      }
                    />
                  </div>
                )}
                {tab === "file" && (
                  <div>
                    <Label className="text-xs">File (PDF / PPT / DOC / Image) *</Label>
                    <Input
                      type="file"
                      accept={ACCEPTED_FILES}
                      onChange={(e) => setCFile(e.target.files?.[0] ?? null)}
                      className="text-xs"
                    />
                  </div>
                )}
              </div>

              {tab === "meeting" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Start Date &amp; Time (IST) *</Label>
                    <Input type="datetime-local" required value={cStart} onChange={(e) => setCStart(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">End Date &amp; Time (IST) *</Label>
                    <Input type="datetime-local" required value={cEnd} onChange={(e) => setCEnd(e.target.value)} />
                  </div>
                </div>
              )}

              <div>
                <Label className="text-xs">Description (optional)</Label>
                <Input
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  placeholder="Short summary for students"
                />
              </div>

              {tab === "notes" && (
                <div>
                  <Label className="text-xs">Learning Notes / Text Content *</Label>
                  <Textarea
                    rows={4}
                    value={cNotes}
                    onChange={(e) => setCNotes(e.target.value)}
                    placeholder="Write detailed study notes, explanations, or steps..."
                  />
                </div>
              )}

              <Button type="submit" variant="royal" disabled={contentBusy}>
                {contentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {tab === "youtube"
                  ? "Add YouTube Video"
                  : tab === "file"
                    ? "Upload & Add File"
                    : tab === "notes"
                      ? "Save Text Notes"
                      : tab === "recording"
                        ? "Add Recording Link"
                        : "Add Live Meeting"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Modules & Content List */}
      <div className="space-y-4">
        {visibleModules.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            No modules yet for this course. Create one above to start adding content.
          </Card>
        ) : (
          visibleModules.map((mod, idx) => {
            const modLessons = lessons
              .filter((l) => l.module_id === mod.id)
              .sort((a, b) => a.sort_order - b.sort_order);

            return (
              <Card key={mod.id} className="border-border">
                <CardHeader className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">Module {idx + 1}</Badge>
                      <CardTitle className="text-base">{mod.title}</CardTitle>
                      <Badge variant={mod.status === "published" ? "success" : "warning"}>
                        {mod.status}
                      </Badge>
                    </div>
                    {mod.description && (
                      <CardDescription className="mt-1">{mod.description}</CardDescription>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => void reorderModule(mod, -1)}
                      disabled={idx === 0}
                      title="Move module up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => void reorderModule(mod, 1)}
                      disabled={idx === visibleModules.length - 1}
                      title="Move module down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Edit module"
                      onClick={() => openEditMod(mod)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Delete module"
                      disabled={busyId === mod.id}
                      onClick={() => void deleteModule(mod)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {modLessons.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No content added to this module yet.</p>
                  ) : (
                    <div className="divide-y divide-border rounded-xl border border-border">
                      {modLessons.map((lesson) => {
                        const lessonFiles = resources.filter((r) => r.lesson_id === lesson.id);
                        const linkUrl =
                          lesson.lesson_type === "video"
                            ? lesson.video_url
                            : lesson.lesson_type === "external"
                              ? lesson.external_url
                              : null;

                        return (
                          <div key={lesson.id} className="space-y-2.5 p-4 text-sm">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  {lesson.lesson_type === "video" ? (
                                    <PlayCircle className="h-4 w-4 shrink-0 text-primary" />
                                  ) : lesson.lesson_type === "external" ? (
                                    <Video className="h-4 w-4 shrink-0 text-primary" />
                                  ) : (
                                    <FileText className="h-4 w-4 shrink-0 text-primary" />
                                  )}
                                  <span className="font-semibold text-foreground">{lesson.title}</span>
                                  <Badge variant="outline" className="text-[10px]">
                                    {typeLabel(lesson.lesson_type)}
                                  </Badge>
                                  <Badge
                                    variant={lesson.status === "published" ? "success" : "warning"}
                                    className="text-[10px]"
                                  >
                                    {lesson.status}
                                  </Badge>
                                </div>
                                {lesson.description && (
                                  <p className="text-xs text-muted-foreground">{lesson.description}</p>
                                )}
                                {linkUrl && (
                                  <a
                                    href={linkUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 break-all text-xs text-primary hover:underline"
                                  >
                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                    {linkUrl}
                                  </a>
                                )}
                                {lesson.lesson_type === "article" && lesson.content_markdown && (
                                  <p className="line-clamp-2 rounded-md bg-elevated/40 p-2 text-xs text-foreground/85">
                                    {lesson.content_markdown}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 flex-wrap items-center gap-1">
                                <label
                                  title="Attach PDF/PPT/DOC file"
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-input bg-surface px-2 py-1 text-[11px] font-medium text-foreground hover:bg-elevated"
                                >
                                  <Upload className="h-3 w-3" />
                                  Attach
                                  <input
                                    type="file"
                                    accept={ACCEPTED_FILES}
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = "";
                                      void handleQuickAttach(lesson.id, f);
                                    }}
                                  />
                                </label>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Edit content"
                                  onClick={() => openEditLesson(lesson)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title={lesson.status === "published" ? "Unpublish" : "Publish"}
                                  disabled={busyId === lesson.id}
                                  onClick={() => void toggleLessonStatus(lesson)}
                                >
                                  {lesson.status === "published" ? (
                                    <EyeOff className="h-3.5 w-3.5 text-warning" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Delete content"
                                  disabled={busyId === lesson.id}
                                  onClick={() => void deleteLesson(lesson)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                                </Button>
                              </div>
                            </div>

                            {lessonFiles.length > 0 && (
                              <div className="space-y-1.5 pl-6">
                                {lessonFiles.map((res) => (
                                  <div
                                    key={res.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-elevated/35 px-3 py-2 text-xs"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <Badge variant="secondary" className="text-[10px]">
                                        {fileTypeLabel(res.storage_path ?? res.title, res.resource_type)}
                                      </Badge>
                                      <span className="truncate font-medium text-foreground">{res.title}</span>
                                      {res.file_size_bytes ? (
                                        <span className="text-muted-foreground">
                                          ({formatBytes(res.file_size_bytes)})
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1">
                                      {res.signed_url && (
                                        <a
                                          href={res.signed_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="rounded px-2 py-1 text-[11px] font-medium text-primary hover:bg-elevated"
                                        >
                                          Open
                                        </a>
                                      )}
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        title="Edit / Replace file"
                                        onClick={() => openEditResource(res)}
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7"
                                        title="Delete file"
                                        disabled={busyId === res.id}
                                        onClick={() => void deleteResource(res)}
                                      >
                                        <Trash2 className="h-3 w-3 text-destructive" />
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Course Live Meetings */}
      <Card className="border-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-primary" /> Course Live Meeting Links ({courseMeetings.length})
          </CardTitle>
          <CardDescription>
            Google Meet, Zoom, and Microsoft Teams live links associated with this course.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {courseMeetings.length === 0 ? (
            <p className="p-5 text-xs text-muted-foreground">
              No live meetings linked to this course yet. Use the &ldquo;Live Meeting&rdquo; tab above to add one.
            </p>
          ) : (
            courseMeetings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">{m.title}</span>
                    <Badge variant={m.status === "live" ? "success" : m.status === "cancelled" ? "destructive" : "outline"} className="capitalize">
                      {m.status}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(m.scheduled_start)} &rarr; {formatDateTime(m.scheduled_end)}
                  </div>
                  {m.description && <p className="text-xs text-muted-foreground">{m.description}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" size="sm" variant="outline" asChild>
                    <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                      Join <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                  <Button type="button" size="icon" variant="ghost" title="Edit meeting" onClick={() => openEditMeeting(m)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Delete meeting"
                    disabled={busyId === m.id}
                    onClick={() => void deleteMeeting(m)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* EDIT MODULE MODAL */}
      {editingMod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Module</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditingMod(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEditMod} className="space-y-3">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={emTitle} onChange={(e) => setEmTitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Textarea rows={3} value={emDesc} onChange={(e) => setEmDesc(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Status</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={emStatus}
                    onChange={(e) => setEmStatus(e.target.value as ContentStatus)}
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingMod(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === editingMod.id}>Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* EDIT LESSON MODAL */}
      {editingLesson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-lg overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit {typeLabel(editingLesson.lesson_type)}</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditingLesson(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEditLesson} className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Module</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={elModuleId}
                      onChange={(e) => setElModuleId(e.target.value)}
                    >
                      {visibleModules.map((m) => (
                        <option key={m.id} value={m.id}>{m.title}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Status</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={elStatus}
                      onChange={(e) => setElStatus(e.target.value as ContentStatus)}
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={elTitle} onChange={(e) => setElTitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Input value={elDesc} onChange={(e) => setElDesc(e.target.value)} />
                </div>
                {(editingLesson.lesson_type === "video" || editingLesson.lesson_type === "external") && (
                  <div>
                    <Label className="text-xs">
                      {editingLesson.lesson_type === "video" ? "YouTube URL" : "Recording / External URL"}
                    </Label>
                    <Input type="url" value={elUrl} onChange={(e) => setElUrl(e.target.value)} />
                  </div>
                )}
                {editingLesson.lesson_type === "article" && (
                  <div>
                    <Label className="text-xs">Text Notes / Learning Content</Label>
                    <Textarea rows={6} value={elNotes} onChange={(e) => setElNotes(e.target.value)} />
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingLesson(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === editingLesson.id}>Save Changes</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* EDIT / REPLACE FILE MODAL */}
      {editingRes && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit / Replace File</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditingRes(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEditResource} className="space-y-3">
                <div>
                  <Label className="text-xs">File Title *</Label>
                  <Input required value={erTitle} onChange={(e) => setErTitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Replace File (optional)</Label>
                  <Input
                    type="file"
                    accept={ACCEPTED_FILES}
                    onChange={(e) => setErFile(e.target.files?.[0] ?? null)}
                    className="text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingRes(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === editingRes.id}>Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* EDIT MEETING MODAL */}
      {editingMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Live Meeting</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditingMeeting(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEditMeeting} className="space-y-3">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={emeTitle} onChange={(e) => setEmeTitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Input value={emeDesc} onChange={(e) => setEmeDesc(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Meeting URL *</Label>
                  <Input required type="url" value={emeUrl} onChange={(e) => setEmeUrl(e.target.value)} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Start (IST) *</Label>
                    <Input required type="datetime-local" value={emeStart} onChange={(e) => setEmeStart(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">End (IST) *</Label>
                    <Input required type="datetime-local" value={emeEnd} onChange={(e) => setEmeEnd(e.target.value)} />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Status</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={emeStatus}
                    onChange={(e) => setEmeStatus(e.target.value)}
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="live">Live</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingMeeting(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === editingMeeting.id}>Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
