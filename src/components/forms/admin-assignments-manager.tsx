"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import type { ContentStatus } from "@/types/domain";

export interface AdminAssignmentSubmission {
  id: string;
  student_id: string;
  student_name: string;
  submission_type: string;
  text_content: string | null;
  file_name: string | null;
  file_storage_path?: string | null;
  file_url?: string | null;
  is_late: boolean;
  status: string;
  submitted_at: string;
}

function isImageFile(name: string | null): boolean {
  if (!name) return false;
  return /\.(png|jpe?g|webp|gif)$/i.test(name);
}

function isPdfFile(name: string | null): boolean {
  if (!name) return false;
  return /\.pdf$/i.test(name);
}

export interface AdminAssignmentRow {
  id: string;
  course_id: string;
  batch_id: string | null;
  title: string;
  instructions: string;
  due_date: string;
  max_marks: number;
  allow_text: boolean;
  allow_file: boolean;
  allow_coding: boolean;
  status: ContentStatus;
  course_title: string;
  submissions: AdminAssignmentSubmission[];
}

export function AdminAssignmentsManager({
  initialAssignments,
  courses,
  batches,
}: {
  initialAssignments: AdminAssignmentRow[];
  courses: Array<{ id: string; title: string }>;
  batches: Array<{ id: string; name: string; course_id: string }>;
}) {
  const [assignments, setAssignments] = useState(initialAssignments);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingSubsFor, setViewingSubsFor] = useState<AdminAssignmentRow | null>(null);
  const [previewPdfId, setPreviewPdfId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [batchId, setBatchId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [maxMarks, setMaxMarks] = useState("50");
  const [allowText, setAllowText] = useState(true);
  const [allowFile, setAllowFile] = useState(true);
  const [allowCoding, setAllowCoding] = useState(false);
  const [status, setStatus] = useState<ContentStatus>("published");

  const openCreate = () => {
    setEditingId(null);
    setTitle("");
    setCourseId(courses[0]?.id ?? "");
    setBatchId("");
    setInstructions("");
    setDueDate(new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16));
    setMaxMarks("50");
    setAllowText(true);
    setAllowFile(true);
    setAllowCoding(false);
    setStatus("published");
    setModalOpen(true);
  };

  const openEdit = (a: AdminAssignmentRow) => {
    setEditingId(a.id);
    setTitle(a.title);
    setCourseId(a.course_id);
    setBatchId(a.batch_id ?? "");
    setInstructions(a.instructions);
    setDueDate(a.due_date ? new Date(a.due_date).toISOString().slice(0, 16) : "");
    setMaxMarks(String(a.max_marks));
    setAllowText(a.allow_text);
    setAllowFile(a.allow_file);
    setAllowCoding(a.allow_coding);
    setStatus(a.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !courseId || !dueDate) {
      toast.error("Title, course, and deadline are required");
      return;
    }
    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const payload = {
        course_id: courseId,
        batch_id: batchId || null,
        title: title.trim(),
        instructions: instructions.trim(),
        due_date: new Date(dueDate).toISOString(),
        max_marks: Math.max(1, Number(maxMarks) || 50),
        allow_text: allowText,
        allow_file: allowFile,
        allow_coding: allowCoding,
        status,
      };
      const courseTitle = courses.find((c) => c.id === courseId)?.title ?? "Course";

      if (editingId) {
        const { data, error } = await supabase
          .from("assignments")
          .update(payload)
          .eq("id", editingId)
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to update assignment");
          return;
        }
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === editingId
              ? { ...a, ...payload, course_title: courseTitle }
              : a,
          ),
        );
        setModalOpen(false);
        toast.success("Assignment updated");
      } else {
        const { data, error } = await supabase
          .from("assignments")
          .insert(payload)
          .select("*")
          .single();
        if (error || !data) {
          toast.error(error?.message || "Failed to create assignment");
          return;
        }
        setAssignments((prev) => [
          {
            id: data.id,
            ...payload,
            course_title: courseTitle,
            submissions: [],
          },
          ...prev,
        ]);
        setModalOpen(false);
        toast.success("Assignment created");
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async (a: AdminAssignmentRow) => {
    setBusyId(a.id);
    try {
      const nextStatus: ContentStatus = a.status === "published" ? "draft" : "published";
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase
        .from("assignments")
        .update({ status: nextStatus })
        .eq("id", a.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setAssignments((prev) =>
        prev.map((row) => (row.id === a.id ? { ...row, status: nextStatus } : row)),
      );
      toast.success(`Assignment ${nextStatus === "published" ? "published" : "unpublished"}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (a: AdminAssignmentRow) => {
    if (!window.confirm(`Delete assignment "${a.title}"?`)) return;
    setBusyId(a.id);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.from("assignments").delete().eq("id", a.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setAssignments((prev) => prev.filter((row) => row.id !== a.id));
      toast.success("Assignment deleted");
    } finally {
      setBusyId(null);
    }
  };

  const filteredBatches = batches.filter((b) => !courseId || b.course_id === courseId);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="royal" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Create Assignment
        </Button>
      </div>

      {assignments.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No assignments created yet.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {assignments.map((a) => (
            <Card key={a.id} className="border-royal-100/80">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{a.title}</CardTitle>
                    <CardDescription>{a.course_title}</CardDescription>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Badge variant={a.status === "published" ? "success" : "warning"}>
                      {a.status}
                    </Badge>
                    <Button type="button" variant="ghost" size="icon" title="Edit" onClick={() => openEdit(a)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title={a.status === "published" ? "Unpublish" : "Publish"}
                      disabled={busyId === a.id}
                      onClick={() => void togglePublish(a)}
                    >
                      {a.status === "published" ? (
                        <EyeOff className="h-3.5 w-3.5 text-warning" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Delete"
                      disabled={busyId === a.id}
                      onClick={() => void handleDelete(a)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-muted-foreground">
                <p className="line-clamp-2 text-sm text-foreground/80">{a.instructions}</p>
                <div>Due: {formatDateTime(a.due_date)} · Max marks: {a.max_marks}</div>
                <div className="flex items-center justify-between pt-1">
                  <span>
                    Total submissions:{" "}
                    <strong className="text-foreground">{a.submissions.length}</strong>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setViewingSubsFor(a)}
                  >
                    <Eye className="h-3.5 w-3.5" /> View Submissions
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{editingId ? "Edit Assignment" : "Create Assignment"}</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSave} className="space-y-3">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Course *</Label>
                    <select
                      required
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={courseId}
                      onChange={(e) => {
                        setCourseId(e.target.value);
                        setBatchId("");
                      }}
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.title}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Batch (optional)</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={batchId}
                      onChange={(e) => setBatchId(e.target.value)}
                    >
                      <option value="">All batches in course</option>
                      {filteredBatches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Instructions *</Label>
                  <Textarea
                    required
                    rows={4}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <Label className="text-xs">Deadline *</Label>
                    <Input
                      required
                      type="datetime-local"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Max Marks</Label>
                    <Input
                      type="number"
                      min={1}
                      value={maxMarks}
                      onChange={(e) => setMaxMarks(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowText} onChange={(e) => setAllowText(e.target.checked)} />
                    Text answer
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowFile} onChange={(e) => setAllowFile(e.target.checked)} />
                    File upload
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowCoding} onChange={(e) => setAllowCoding(e.target.checked)} />
                    Coding
                  </label>
                </div>
                <div>
                  <Label className="text-xs">Status</Label>
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ContentStatus)}
                  >
                    <option value="published">Published (visible to enrolled students)</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editingId ? "Save Changes" : "Create Assignment"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {viewingSubsFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[85vh] w-full max-w-2xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div>
                <CardTitle>Submissions: {viewingSubsFor.title}</CardTitle>
                <CardDescription>{viewingSubsFor.submissions.length} total submission(s)</CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setViewingSubsFor(null);
                  setPreviewPdfId(null);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border p-4">
              {viewingSubsFor.submissions.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No student submissions yet.
                </p>
              ) : (
                viewingSubsFor.submissions.map((sub) => (
                  <div key={sub.id} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-foreground">{sub.student_name}</span>
                      <div className="flex items-center gap-1.5">
                        {sub.is_late && <Badge variant="warning">Late</Badge>}
                        <Badge variant={sub.status === "approved" ? "success" : "info"}>
                          {sub.status}
                        </Badge>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {sub.submission_type.toUpperCase()} · {formatDateTime(sub.submitted_at)}
                    </div>
                    {sub.file_name && (
                      <div className="space-y-2 rounded-lg border border-border bg-elevated/40 p-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
                            <FileText className="h-4 w-4 shrink-0 text-primary" />
                            <span className="truncate">{sub.file_name}</span>
                          </div>
                          {sub.file_url ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              {isPdfFile(sub.file_name) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={() =>
                                    setPreviewPdfId((prev) => (prev === sub.id ? null : sub.id))
                                  }
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  {previewPdfId === sub.id ? "Hide Preview" : "Preview"}
                                </Button>
                              )}
                              <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" asChild>
                                <a href={sub.file_url} target="_blank" rel="noopener noreferrer">
                                  <ExternalLink className="h-3.5 w-3.5" /> Open
                                </a>
                              </Button>
                              <Button type="button" variant="royal" size="sm" className="h-7 px-2 text-xs" asChild>
                                <a href={sub.file_url} target="_blank" rel="noopener noreferrer" download={sub.file_name}>
                                  <Download className="h-3.5 w-3.5" /> Download
                                </a>
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              File link unavailable
                            </span>
                          )}
                        </div>
                        {sub.file_url && isImageFile(sub.file_name) && (
                          <a href={sub.file_url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border border-border bg-black/20">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={sub.file_url}
                              alt={sub.file_name}
                              className="max-h-72 w-full object-contain"
                            />
                          </a>
                        )}
                        {sub.file_url && isPdfFile(sub.file_name) && previewPdfId === sub.id && (
                          <iframe
                            src={sub.file_url}
                            title={sub.file_name}
                            className="h-80 w-full rounded-md border border-border bg-white"
                          />
                        )}
                      </div>
                    )}
                    {sub.text_content && (
                      <p className="rounded-md bg-elevated/50 p-2.5 text-xs text-foreground">
                        {sub.text_content}
                      </p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
