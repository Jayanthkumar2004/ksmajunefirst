"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  LockOpen,
  Paperclip,
  Pencil,
  Plus,
  Power,
  Trash2,
  Upload,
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

export interface AdminAssignmentResource {
  id: string;
  title: string;
  storage_path: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  signed_url: string | null;
}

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
  marks_awarded?: number | null;
  feedback?: string | null;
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
  allow_resubmission?: boolean;
  allow_late?: boolean;
  status: ContentStatus;
  is_enabled?: boolean;
  password_enabled?: boolean;
  course_title: string;
  resources: AdminAssignmentResource[];
  submissions: AdminAssignmentSubmission[];
}

export function AdminAssignmentsManager({
  initialAssignments,
  courses,
  batches,
  migrationRequired = false,
  canPermanentDelete = false,
}: {
  initialAssignments: AdminAssignmentRow[];
  courses: Array<{ id: string; title: string }>;
  batches: Array<{ id: string; name: string; course_id: string }>;
  migrationRequired?: boolean;
  canPermanentDelete?: boolean;
}) {
  const [assignments, setAssignments] = useState(initialAssignments);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [viewingSubsFor, setViewingSubsFor] = useState<AdminAssignmentRow | null>(null);
  const [previewPdfId, setPreviewPdfId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Assignment Form Fields
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [batchId, setBatchId] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [maxMarks, setMaxMarks] = useState("50");
  const [allowText, setAllowText] = useState(true);
  const [allowFile, setAllowFile] = useState(true);
  const [allowCoding, setAllowCoding] = useState(false);
  const [allowResubmission, setAllowResubmission] = useState(true);
  const [allowLate, setAllowLate] = useState(false);
  const [status, setStatus] = useState<ContentStatus>("published");
  const [isEnabled, setIsEnabled] = useState(true);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [accessPassword, setAccessPassword] = useState("");
  const [hasExistingPassword, setHasExistingPassword] = useState(false);

  // Grading inline state
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { marks: string; feedback: string; status: "approved" | "returned" | "rejected" }>
  >({});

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
    setAllowResubmission(true);
    setAllowLate(false);
    setStatus("published");
    setIsEnabled(true);
    setPasswordEnabled(false);
    setAccessPassword("");
    setHasExistingPassword(false);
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
    setAllowResubmission(a.allow_resubmission !== false);
    setAllowLate(Boolean(a.allow_late));
    setStatus(a.status);
    setIsEnabled(a.is_enabled !== false);
    setPasswordEnabled(Boolean(a.password_enabled));
    setHasExistingPassword(Boolean(a.password_enabled));
    setAccessPassword("");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !courseId || !dueDate) {
      toast.error("Title, course, and deadline are required");
      return;
    }
    if (passwordEnabled && !hasExistingPassword && accessPassword.trim().length < 4) {
      toast.error("Set an assignment password (at least 4 characters).");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        action: "update",
        course_id: courseId,
        batch_id: batchId || null,
        title: title.trim(),
        instructions: instructions.trim(),
        due_date: new Date(dueDate).toISOString(),
        max_marks: Math.max(1, Number(maxMarks) || 50),
        allow_text: allowText,
        allow_file: allowFile,
        allow_coding: allowCoding,
        allow_resubmission: allowResubmission,
        allow_late: allowLate,
        status,
        is_enabled: isEnabled,
        password_enabled: passwordEnabled,
        ...(accessPassword.trim() ? { access_password: accessPassword.trim() } : {}),
      };
      const courseTitle = courses.find((c) => c.id === courseId)?.title ?? "Course";

      const res = await fetch(
        editingId ? `/api/admin/assignments/${editingId}` : "/api/admin/assignments",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save assignment");
        return;
      }

      if (data.migrationWarning) {
        toast.warning(data.migrationWarning);
      }

      const saved = data.assignment as Partial<AdminAssignmentRow>;
      if (editingId) {
        setAssignments((prev) =>
          prev.map((a) =>
            a.id === editingId
              ? {
                  ...a,
                  course_id: courseId,
                  batch_id: batchId || null,
                  title: title.trim(),
                  instructions: instructions.trim(),
                  due_date: payload.due_date,
                  max_marks: payload.max_marks,
                  allow_text: allowText,
                  allow_file: allowFile,
                  allow_coding: allowCoding,
                  allow_resubmission: allowResubmission,
                  allow_late: allowLate,
                  status,
                  is_enabled: saved.is_enabled !== false,
                  password_enabled: Boolean(saved.password_enabled),
                  course_title: courseTitle,
                }
              : a,
          ),
        );
        toast.success("Assignment updated & audit logged");
      } else {
        setAssignments((prev) => [
          {
            id: saved.id as string,
            course_id: courseId,
            batch_id: batchId || null,
            title: title.trim(),
            instructions: instructions.trim(),
            due_date: payload.due_date,
            max_marks: payload.max_marks,
            allow_text: allowText,
            allow_file: allowFile,
            allow_coding: allowCoding,
            allow_resubmission: allowResubmission,
            allow_late: allowLate,
            status,
            is_enabled: saved.is_enabled !== false,
            password_enabled: Boolean(saved.password_enabled),
            course_title: courseTitle,
            resources: [],
            submissions: [],
          },
          ...prev,
        ]);
        toast.success("Assignment created & audit logged");
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const quickPatch = async (a: AdminAssignmentRow, patch: Record<string, unknown>, msg: string) => {
    setBusyId(a.id);
    try {
      const res = await fetch(`/api/admin/assignments/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update", ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Update failed");
        return;
      }
      setAssignments((prev) =>
        prev.map((row) => (row.id === a.id ? { ...row, ...patch } : row)),
      );
      toast.success(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleUploadAttachment = async (assignmentId: string, file: File) => {
    setUploadingFile(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `assignments/${assignmentId}/${Date.now()}-${safeName}`;
      const { error: upErr } = await supabase.storage
        .from("assignment-files")
        .upload(storagePath, file, { upsert: false });
      if (upErr) {
        toast.error(upErr.message);
        return;
      }
      const res = await fetch(`/api/admin/assignments/${assignmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_resource",
          resource_title: file.name,
          storage_path: storagePath,
          mime_type: file.type || null,
          file_size_bytes: file.size,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save attachment record");
        return;
      }
      setAssignments((prev) =>
        prev.map((a) =>
          a.id === assignmentId
            ? { ...a, resources: [...a.resources, data.resource as AdminAssignmentResource] }
            : a,
        ),
      );
      toast.success("Attachment uploaded");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleDeleteAttachment = async (assignmentId: string, resourceId: string) => {
    if (!window.confirm("Remove this reference attachment?")) return;
    setBusyId(resourceId);
    try {
      const res = await fetch(`/api/admin/assignments/${assignmentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_resource", resource_id: resourceId }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not remove attachment");
        return;
      }
      setAssignments((prev) =>
        prev.map((a) =>
          a.id === assignmentId
            ? { ...a, resources: a.resources.filter((r) => r.id !== resourceId) }
            : a,
        ),
      );
      toast.success("Attachment removed");
    } finally {
      setBusyId(null);
    }
  };

  const handleGradeSubmission = async (assignment: AdminAssignmentRow, sub: AdminAssignmentSubmission) => {
    const draft = gradeDrafts[sub.id] ?? {
      marks: String(sub.marks_awarded ?? ""),
      feedback: sub.feedback ?? "",
      status: (sub.status === "returned" || sub.status === "rejected" ? sub.status : "approved") as
        | "approved"
        | "returned"
        | "rejected",
    };
    const marksNum = Number(draft.marks);
    if (Number.isNaN(marksNum) || marksNum < 0 || marksNum > assignment.max_marks) {
      toast.error(`Marks must be between 0 and ${assignment.max_marks}`);
      return;
    }
    setBusyId(sub.id);
    try {
      const res = await fetch(`/api/admin/assignments/${assignment.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "grade_submission",
          submission_id: sub.id,
          marks_awarded: marksNum,
          feedback: draft.feedback,
          grade_status: draft.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Grading failed");
        return;
      }
      const patchSub = (s: AdminAssignmentSubmission) =>
        s.id === sub.id
          ? { ...s, status: draft.status, marks_awarded: marksNum, feedback: draft.feedback }
          : s;
      setAssignments((prev) =>
        prev.map((a) =>
          a.id === assignment.id ? { ...a, submissions: a.submissions.map(patchSub) } : a,
        ),
      );
      setViewingSubsFor((prev) =>
        prev && prev.id === assignment.id
          ? { ...prev, submissions: prev.submissions.map(patchSub) }
          : prev,
      );
      toast.success("Submission graded & published");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (a: AdminAssignmentRow, permanent = false) => {
    const msg = permanent
      ? `PERMANENTLY DELETE assignment "${a.title}" and ALL ${a.submissions.length} student submission(s)?`
      : `Remove assignment "${a.title}"? (Soft delete archives it safely and preserves historical submissions.)`;
    if (!window.confirm(msg)) return;
    setBusyId(a.id);
    try {
      const res = await fetch(
        `/api/admin/assignments/${a.id}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Delete failed");
        return;
      }
      if (data.mode === "archived_preserved") {
        setAssignments((prev) =>
          prev.map((row) => (row.id === a.id ? { ...row, status: "archived" } : row)),
        );
        toast.success("Assignment archived (submissions preserved)");
      } else {
        setAssignments((prev) => prev.filter((row) => row.id !== a.id));
        toast.success(permanent ? "Assignment permanently deleted" : "Assignment deleted safely");
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredBatches = batches.filter((b) => !courseId || b.course_id === courseId);
  const editingAssignment = editingId ? assignments.find((a) => a.id === editingId) : null;

  return (
    <div className="space-y-4">
      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div>
            <span className="font-semibold">Run migration 0011:</span> Execute{" "}
            <code className="rounded bg-background/70 px-1 py-0.5">supabase/migrations/0011_coding_phases_and_assignment_security.sql</code>{" "}
            in Supabase SQL Editor to activate assignment password protection and enable/disable toggles.
          </div>
        </div>
      )}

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
            <Card key={a.id} className={a.is_enabled === false ? "opacity-75" : ""}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="break-words text-base">{a.title}</CardTitle>
                    <CardDescription>{a.course_title}</CardDescription>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Badge variant={a.status === "published" ? "success" : "warning"}>
                        {a.status}
                      </Badge>
                      {a.is_enabled === false && <Badge variant="destructive">Disabled</Badge>}
                      {a.password_enabled ? (
                        <Badge variant="secondary" className="gap-1">
                          <Lock className="h-3 w-3" /> Password Protected
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="gap-1 text-muted-foreground">
                          <LockOpen className="h-3 w-3" /> Open
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7" title="Edit assignment" onClick={() => openEdit(a)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title={a.is_enabled === false ? "Enable assignment" : "Disable assignment"}
                      disabled={busyId === a.id}
                      onClick={() =>
                        void quickPatch(
                          a,
                          { is_enabled: a.is_enabled === false },
                          a.is_enabled === false ? "Assignment enabled" : "Assignment disabled",
                        )
                      }
                    >
                      <Power className={`h-3.5 w-3.5 ${a.is_enabled === false ? "text-muted-foreground" : "text-emerald-500"}`} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title={a.status === "published" ? "Unpublish" : "Publish"}
                      disabled={busyId === a.id}
                      onClick={() =>
                        void quickPatch(
                          a,
                          { status: a.status === "published" ? "draft" : "published" },
                          a.status === "published" ? "Assignment unpublished" : "Assignment published",
                        )
                      }
                    >
                      {a.status === "published" ? (
                        <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      title="Delete (safe soft delete)"
                      disabled={busyId === a.id}
                      onClick={() => void handleDelete(a, false)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs text-muted-foreground">
                <p className="line-clamp-2 text-sm text-foreground/80">{a.instructions}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>Due: {formatDateTime(a.due_date)} &middot; Max marks: {a.max_marks}</span>
                  {a.resources.length > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="h-3 w-3" /> {a.resources.length} file(s)
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-3">
                    <span>
                      Submissions: <strong className="text-foreground">{a.submissions.length}</strong>
                    </span>
                    {canPermanentDelete && (
                      <button
                        type="button"
                        className="text-[10px] font-medium text-destructive hover:underline"
                        onClick={() => void handleDelete(a, true)}
                      >
                        Purge
                      </button>
                    )}
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => setViewingSubsFor(a)}>
                    <Eye className="h-3.5 w-3.5" /> View Submissions
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[92vh] w-full max-w-xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{editingId ? "Edit Assignment" : "Create Assignment"}</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSave} className="space-y-3.5">
                <div>
                  <Label className="text-xs">Title *</Label>
                  <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                  <Label className="text-xs">Description / Instructions *</Label>
                  <Textarea required rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Deadline *</Label>
                    <Input required type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Max Marks</Label>
                    <Input type="number" min={1} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowText} onChange={(e) => setAllowText(e.target.checked)} /> Text
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowFile} onChange={(e) => setAllowFile(e.target.checked)} /> File upload
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowCoding} onChange={(e) => setAllowCoding(e.target.checked)} /> Coding
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowResubmission} onChange={(e) => setAllowResubmission(e.target.checked)} /> Resubmissions
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={allowLate} onChange={(e) => setAllowLate(e.target.checked)} /> Allow late
                  </label>
                </div>

                {/* Status & Enable Toggle */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Publication Status</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ContentStatus)}
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-2">
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <input type="checkbox" checked={isEnabled} onChange={(e) => setIsEnabled(e.target.checked)} />
                      Enabled (active for students)
                    </label>
                  </div>
                </div>

                {/* Password Protection (salted scrypt hash on server) */}
                <div className="space-y-2 rounded-lg border border-border bg-elevated/30 p-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={passwordEnabled}
                      onChange={(e) => setPasswordEnabled(e.target.checked)}
                    />
                    <Lock className="h-3.5 w-3.5 text-primary" />
                    Enable Password Protection
                  </label>
                  {passwordEnabled && (
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">
                        {hasExistingPassword
                          ? "Leave blank to keep existing password, or enter a new password to change it:"
                          : "Set assignment access password (min 4 characters):"}
                      </Label>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        placeholder={hasExistingPassword ? "Enter new password to change..." : "Enter access password..."}
                        value={accessPassword}
                        onChange={(e) => setAccessPassword(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* Reference Attachments (available when editing an existing assignment) */}
                {editingAssignment && (
                  <div className="space-y-2 rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Reference Attachments ({editingAssignment.resources.length})
                      </span>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-surface px-2.5 py-1 text-xs font-medium hover:bg-elevated">
                        {uploadingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                        Upload File
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingFile}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadAttachment(editingAssignment.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                    {editingAssignment.resources.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">No reference attachments uploaded.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {editingAssignment.resources.map((r) => (
                          <div key={r.id} className="flex items-center justify-between gap-2 rounded border border-border bg-elevated/30 px-2.5 py-1.5 text-xs">
                            <span className="truncate font-medium text-foreground">{r.title}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              {r.signed_url && (
                                <a href={r.signed_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                  Open
                                </a>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6"
                                disabled={busyId === r.id}
                                onClick={() => void handleDeleteAttachment(editingAssignment.id, r.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-destructive" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 border-t border-border pt-3">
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

      {/* VIEW & GRADE SUBMISSIONS MODAL */}
      {viewingSubsFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[88vh] w-full max-w-3xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div>
                <CardTitle>Submissions: {viewingSubsFor.title}</CardTitle>
                <CardDescription>{viewingSubsFor.submissions.length} total submission(s) &middot; Max marks: {viewingSubsFor.max_marks}</CardDescription>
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
                viewingSubsFor.submissions.map((sub) => {
                  const draft = gradeDrafts[sub.id] ?? {
                    marks: sub.marks_awarded != null ? String(sub.marks_awarded) : "",
                    feedback: sub.feedback ?? "",
                    status: (sub.status === "returned" || sub.status === "rejected" ? sub.status : "approved") as
                      | "approved"
                      | "returned"
                      | "rejected",
                  };
                  return (
                    <div key={sub.id} className="space-y-3 py-4 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{sub.student_name}</span>
                        <div className="flex items-center gap-1.5">
                          {sub.marks_awarded != null && (
                            <Badge variant="outline" className="tabular-nums">
                              {sub.marks_awarded}/{viewingSubsFor.max_marks}
                            </Badge>
                          )}
                          {sub.is_late && <Badge variant="warning">Late</Badge>}
                          <Badge variant={sub.status === "approved" ? "success" : sub.status === "rejected" ? "destructive" : "info"}>
                            {sub.status}
                          </Badge>
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {sub.submission_type.toUpperCase()} &middot; {formatDateTime(sub.submitted_at)}
                      </div>
                      {sub.file_name && (
                        <div className="space-y-2 rounded-lg border border-border bg-elevated/40 p-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
                              <FileText className="h-4 w-4 shrink-0 text-primary" />
                              <span className="truncate">{sub.file_name}</span>
                            </div>
                            {sub.file_url ? (
                              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                {isPdfFile(sub.file_name) && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => setPreviewPdfId((prev) => (prev === sub.id ? null : sub.id))}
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
                              <span className="text-[11px] text-muted-foreground">File link unavailable</span>
                            )}
                          </div>
                          {sub.file_url && isImageFile(sub.file_name) && (
                            <a href={sub.file_url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border border-border bg-black/20">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={sub.file_url} alt={sub.file_name} className="max-h-72 w-full object-contain" />
                            </a>
                          )}
                          {sub.file_url && isPdfFile(sub.file_name) && previewPdfId === sub.id && (
                            <iframe src={sub.file_url} title={sub.file_name} className="h-80 w-full rounded-md border border-border bg-white" />
                          )}
                        </div>
                      )}
                      {sub.text_content && (
                        <p className="rounded-md bg-elevated/50 p-2.5 text-xs text-foreground">
                          {sub.text_content}
                        </p>
                      )}
                      <div className="grid gap-2 rounded-lg border border-border bg-elevated/20 p-2.5 sm:grid-cols-12 sm:items-end">
                        <div className="sm:col-span-2">
                          <Label className="text-[10px]">Marks</Label>
                          <Input
                            type="number"
                            min={0}
                            max={viewingSubsFor.max_marks}
                            className="h-8 text-xs"
                            value={draft.marks}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [sub.id]: { ...draft, marks: e.target.value },
                              }))
                            }
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <Label className="text-[10px]">Feedback</Label>
                          <Input
                            className="h-8 text-xs"
                            placeholder="Comments for student..."
                            value={draft.feedback}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [sub.id]: { ...draft, feedback: e.target.value },
                              }))
                            }
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <Label className="text-[10px]">Status</Label>
                          <select
                            className="h-8 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                            value={draft.status}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [sub.id]: {
                                  ...draft,
                                  status: e.target.value as "approved" | "returned" | "rejected",
                                },
                              }))
                            }
                          >
                            <option value="approved">Approved</option>
                            <option value="returned">Returned</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="royal"
                            className="h-8 w-full text-xs"
                            disabled={busyId === sub.id}
                            onClick={() => void handleGradeSubmission(viewingSubsFor, sub)}
                          >
                            Save
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
