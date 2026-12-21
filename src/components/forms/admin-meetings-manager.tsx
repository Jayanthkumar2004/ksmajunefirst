"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  ExternalLink,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import type { Course } from "@/types/domain";

export interface MeetingRow {
  id: string;
  course_id?: string | null;
  title: string;
  description: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_url: string;
  materials_url?: string | null;
  status: string;
}

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB (matches course-thumbnails bucket limit)
const STORAGE_BUCKET = "course-thumbnails";

function extractStoragePathFromPublicUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const path = url.slice(idx + marker.length).split("?")[0];
  return path && path.startsWith("meetings/") ? decodeURIComponent(path) : null;
}

/**
 * Convert a UTC/ISO timestamp into a `YYYY-MM-DDTHH:mm` string in Asia/Kolkata (IST)
 * so <input type="datetime-local"> displays the exact IST wall-clock time.
 */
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

/**
 * Parse a `YYYY-MM-DDTHH:mm` string entered in IST (`+05:30`) into an unambiguous UTC ISO string.
 */
function istInputToIso(value: string): string {
  if (!value) return "";
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    return new Date(value).toISOString();
  }
  return new Date(`${value}:00+05:30`).toISOString();
}

export function AdminMeetingsManager({
  courses,
  initialMeetings,
  hostId,
}: {
  courses: Course[];
  initialMeetings: MeetingRow[];
  hostId: string;
}) {
  const [meetings, setMeetings] = useState(initialMeetings);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [url, setUrl] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit modal state
  const [editing, setEditing] = useState<MeetingRow | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eDesc, setEDesc] = useState("");
  const [eCourseId, setECourseId] = useState("");
  const [eStart, setEStart] = useState("");
  const [eEnd, setEEnd] = useState("");
  const [eUrl, setEUrl] = useState("");
  const [eStatus, setEStatus] = useState("scheduled");
  const [eCurrentImageUrl, setECurrentImageUrl] = useState<string | null>(null);
  const [eNewImageFile, setENewImageFile] = useState<File | null>(null);
  const [eRemoveImage, setERemoveImage] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const validateImage = (file: File): boolean => {
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Please select a JPG, PNG, or WebP image.");
      return false;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Image must be 5 MB or smaller.");
      return false;
    }
    return true;
  };

  const uploadMeetingImage = async (file: File): Promise<string | null> => {
    const supabase = createSupabaseBrowserClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `meetings/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(path, file, { upsert: false, contentType: file.type });
    if (error) {
      toast.error(`Image upload failed: ${error.message}`);
      return null;
    }
    const { data: pub } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(path);
    return pub.publicUrl;
  };

  const schedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !start || !end || !url.trim()) return;
    const startIso = istInputToIso(start);
    const endIso = istInputToIso(end);
    if (new Date(endIso) <= new Date(startIso)) {
      toast.error("End time must be after start time");
      return;
    }
    setBusy(true);
    try {
      let imageUrl: string | null = null;
      if (imageFile) {
        if (!validateImage(imageFile)) return;
        imageUrl = await uploadMeetingImage(imageFile);
        if (!imageUrl) return;
      }

      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("meetings")
        .insert({
          title: title.trim(),
          description: description.trim() || null,
          course_id: courseId || null,
          host_id: hostId,
          scheduled_start: startIso,
          scheduled_end: endIso,
          meeting_url: url.trim(),
          materials_url: imageUrl,
          status: "scheduled",
        })
        .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, materials_url, status")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Could not schedule meeting");
        return;
      }
      setMeetings((prev) => [data as MeetingRow, ...prev]);
      setTitle("");
      setDescription("");
      setStart("");
      setEnd("");
      setUrl("");
      setImageFile(null);
      toast.success("Meeting scheduled");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (m: MeetingRow) => {
    setEditing(m);
    setETitle(m.title);
    setEDesc(m.description ?? "");
    setECourseId(m.course_id ?? "");
    setEStart(toIstInputValue(m.scheduled_start));
    setEEnd(toIstInputValue(m.scheduled_end));
    setEUrl(m.meeting_url);
    setEStatus(m.status);
    setECurrentImageUrl(m.materials_url ?? null);
    setENewImageFile(null);
    setERemoveImage(false);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !eTitle.trim() || !eStart || !eEnd || !eUrl.trim()) return;
    const startIso = istInputToIso(eStart);
    const endIso = istInputToIso(eEnd);
    if (new Date(endIso) <= new Date(startIso)) {
      toast.error("End time must be after start time");
      return;
    }
    setSavingEdit(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let nextImageUrl: string | null = eRemoveImage ? null : eCurrentImageUrl;
      const oldPath = extractStoragePathFromPublicUrl(editing.materials_url);

      if (eNewImageFile) {
        if (!validateImage(eNewImageFile)) return;
        const uploaded = await uploadMeetingImage(eNewImageFile);
        if (!uploaded) return;
        nextImageUrl = uploaded;
      }

      const { data, error } = await supabase
        .from("meetings")
        .update({
          title: eTitle.trim(),
          description: eDesc.trim() || null,
          course_id: eCourseId || null,
          scheduled_start: startIso,
          scheduled_end: endIso,
          meeting_url: eUrl.trim(),
          materials_url: nextImageUrl,
          status: eStatus,
        })
        .eq("id", editing.id)
        .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, materials_url, status")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Could not update meeting");
        return;
      }

      if (oldPath && (eNewImageFile || eRemoveImage)) {
        await supabase.storage.from(STORAGE_BUCKET).remove([oldPath]);
      }

      setMeetings((prev) => prev.map((m) => (m.id === editing.id ? (data as MeetingRow) : m)));
      setEditing(null);
      toast.success("Meeting updated");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (m: MeetingRow) => {
    if (!window.confirm(`Delete meeting "${m.title}"?`)) return;
    setDeletingId(m.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const oldPath = extractStoragePathFromPublicUrl(m.materials_url);
      const { error } = await supabase.from("meetings").delete().eq("id", m.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      if (oldPath) {
        await supabase.storage.from(STORAGE_BUCKET).remove([oldPath]);
      }
      setMeetings((prev) => prev.filter((row) => row.id !== m.id));
      toast.success("Meeting deleted");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-border lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary" /> Schedule Meeting
          </CardTitle>
          <CardDescription>
            Attendance is verified explicitly by hosts, not merely by opening links.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={schedule} className="space-y-3">
            <Input placeholder="Session title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <Textarea placeholder="Agenda / notes" value={description} onChange={(e) => setDescription(e.target.value)} />
            <select
              className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
            >
              <option value="">All learners</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} required />
              <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} required />
            </div>
            <Input type="url" placeholder="https://meet.google.com/..." value={url} onChange={(e) => setUrl(e.target.value)} required />

            <div className="space-y-1.5">
              <Label className="text-xs">Session Image / Diagram (Optional, JPG/PNG/WebP up to 5 MB)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-surface px-3 py-2 text-xs font-medium text-foreground hover:bg-elevated">
                  <ImagePlus className="h-4 w-4 text-primary" />
                  <span>{imageFile ? imageFile.name : "Upload Meeting Image"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      if (f && validateImage(f)) setImageFile(f);
                    }}
                  />
                </label>
                {imageFile && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setImageFile(null)}>
                    <X className="h-3.5 w-3.5" /> Remove
                  </Button>
                )}
              </div>
            </div>

            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Schedule Live Session
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-7">
        {meetings.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            No live meetings scheduled yet.
          </Card>
        ) : (
          meetings.map((m) => (
            <Card key={m.id} className="overflow-hidden border-border">
              {m.materials_url && (
                <a
                  href={m.materials_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block border-b border-border bg-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={m.materials_url}
                    alt={m.title}
                    className="max-h-56 w-full object-contain"
                  />
                </a>
              )}
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Calendar className="h-4 w-4 shrink-0 text-primary" />
                    <span className="font-heading font-semibold text-foreground">{m.title}</span>
                    <Badge variant={m.status === "cancelled" ? "destructive" : "success"} className="capitalize">
                      {m.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(m.scheduled_start)} &rarr; {formatDateTime(m.scheduled_end)}
                  </p>
                  {m.description && (
                    <p className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">
                      {m.description}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button type="button" variant="ghost" size="icon" title="Edit meeting" onClick={() => openEdit(m)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="Delete meeting"
                    disabled={deletingId === m.id}
                    onClick={() => void handleDelete(m)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                      Join <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-lg overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Live Meeting</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditing(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={saveEdit} className="space-y-3">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={eTitle} onChange={(e) => setETitle(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Agenda / notes</Label>
                  <Textarea value={eDesc} onChange={(e) => setEDesc(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Course</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={eCourseId}
                      onChange={(e) => setECourseId(e.target.value)}
                    >
                      <option value="">All learners</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Status</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={eStatus}
                      onChange={(e) => setEStatus(e.target.value)}
                    >
                      <option value="scheduled">Scheduled</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Start (IST)</Label>
                    <Input type="datetime-local" required value={eStart} onChange={(e) => setEStart(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">End (IST)</Label>
                    <Input type="datetime-local" required value={eEnd} onChange={(e) => setEEnd(e.target.value)} />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Meeting URL *</Label>
                  <Input type="url" required value={eUrl} onChange={(e) => setEUrl(e.target.value)} />
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-elevated/35 p-3">
                  <Label className="text-xs">Session Image / Diagram</Label>
                  {eCurrentImageUrl && !eRemoveImage && !eNewImageFile && (
                    <div className="overflow-hidden rounded-md border border-border bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={eCurrentImageUrl} alt="Current meeting banner" className="max-h-40 w-full object-contain" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-elevated">
                      <ImagePlus className="h-3.5 w-3.5 text-primary" />
                      <span>
                        {eNewImageFile
                          ? eNewImageFile.name
                          : eCurrentImageUrl && !eRemoveImage
                            ? "Replace Image"
                            : "Upload Image"}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          e.target.value = "";
                          if (f && validateImage(f)) {
                            setENewImageFile(f);
                            setERemoveImage(false);
                          }
                        }}
                      />
                    </label>
                    {(eCurrentImageUrl && !eRemoveImage) || eNewImageFile ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          setENewImageFile(null);
                          setERemoveImage(true);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove Image
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={savingEdit}>
                    {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Changes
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
