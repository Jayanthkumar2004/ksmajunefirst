"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Ban,
  Download,
  Eye,
  Flame,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/user-avatar";
import { buildCsv, formatDate, formatDateTime } from "@/lib/utils";

export interface StudentRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url?: string | null;
  bio: string | null;
  learning_goals: string | null;
  is_active: boolean;
  status: string;
  suspension_reason: string | null;
  banned_until: string | null;
  community_banned: boolean;
  created_at: string;
  courses: string[];
}

interface OptionItem {
  id: string;
  label: string;
}

export function StudentsManager({
  initialStudents,
  courses,
  batches,
  mentors,
  canManage,
  isSuperAdmin,
}: {
  initialStudents: StudentRow[];
  courses: OptionItem[];
  batches: OptionItem[];
  mentors: OptionItem[];
  canManage: boolean;
  isSuperAdmin: boolean;
}) {
  const [students, setStudents] = useState(initialStudents);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [cName, setCName] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cPassword, setCPassword] = useState("");
  const [cCourseId, setCCourseId] = useState("");
  const [cBatchId, setCBatchId] = useState("");
  const [cMentorId, setCMentorId] = useState("");

  // Edit modal
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [eName, setEName] = useState("");
  const [ePhone, setEPhone] = useState("");
  const [eBio, setEBio] = useState("");
  const [eCourseId, setECourseId] = useState("");
  const [eBatchId, setEBatchId] = useState("");
  const [eMentorId, setEMentorId] = useState("");
  const [eCommBan, setECommBan] = useState(false);

  // Ban modal
  const [banning, setBanning] = useState<StudentRow | null>(null);
  const [banType, setBanType] = useState<"temporary" | "permanent">("temporary");
  const [banReason, setBanReason] = useState("");
  const [banUntil, setBanUntil] = useState("");

  // Profile / Coding Progress & Streak modal
  const [viewingStudent, setViewingStudent] = useState<StudentRow | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [studentMetrics, setStudentMetrics] = useState<{
    coding: {
      solvedCount: number;
      unsolvedCount: number;
      totalPublishedProblems: number;
      completionPercent: number;
      submissions: Array<{
        id: string;
        language: string;
        verdict: string;
        passed_tests: number;
        total_tests: number;
        score_awarded: number;
        submitted_at: string;
        coding_problems: { title: string } | null;
      }>;
    };
    streak: {
      currentStreak: number;
      longestStreak: number;
      activeToday: boolean;
    };
    activity: Array<{ type: string; timestamp: string; day: string }>;
  } | null>(null);

  const openProfileView = async (s: StudentRow) => {
    setViewingStudent(s);
    setStudentMetrics(null);
    setProfileLoading(true);
    try {
      const res = await fetch(`/api/admin/coding/progress?studentId=${s.id}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not load student progress");
        return;
      }
      setStudentMetrics(data);
    } finally {
      setProfileLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      const matchesStatus = statusFilter === "all" || s.status === statusFilter;
      const matchesQuery =
        !q ||
        s.full_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.courses.some((c) => c.toLowerCase().includes(q));
      return matchesStatus && matchesQuery;
    });
  }, [students, query, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("create");
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: cName,
          email: cEmail,
          phone: cPhone,
          password: cPassword,
          role: "student",
          courseId: cCourseId,
          batchId: cBatchId,
          mentorId: cMentorId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create student");
        return;
      }
      const courseLabel = courses.find((c) => c.id === cCourseId)?.label;
      setStudents((prev) => [
        {
          id: data.id,
          full_name: cName,
          email: cEmail,
          phone: cPhone || null,
          bio: null,
          learning_goals: null,
          is_active: true,
          status: "active",
          suspension_reason: null,
          banned_until: null,
          community_banned: false,
          created_at: new Date().toISOString(),
          courses: courseLabel ? [courseLabel] : [],
        },
        ...prev,
      ]);
      setShowCreate(false);
      setCName("");
      setCEmail("");
      setCPhone("");
      setCPassword("");
      setCCourseId("");
      setCBatchId("");
      setCMentorId("");
      toast.success("Student account created & logged in audit trail");
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (s: StudentRow) => {
    setEditing(s);
    setEName(s.full_name);
    setEPhone(s.phone ?? "");
    setEBio(s.bio ?? "");
    setECommBan(Boolean(s.community_banned));
    setECourseId("");
    setEBatchId("");
    setEMentorId("");
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusyId(editing.id);
    try {
      const res = await fetch(`/api/admin/users/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          fullName: eName,
          phone: ePhone,
          bio: eBio,
          communityBanned: eCommBan,
          courseId: eCourseId,
          batchId: eBatchId,
          mentorId: eMentorId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Update failed");
        return;
      }
      const addedCourse = courses.find((c) => c.id === eCourseId)?.label;
      setStudents((prev) =>
        prev.map((s) =>
          s.id === editing.id
            ? {
                ...s,
                full_name: eName,
                phone: ePhone || null,
                bio: eBio || null,
                community_banned: eCommBan,
                courses: addedCourse && !s.courses.includes(addedCourse) ? [...s.courses, addedCourse] : s.courses,
              }
            : s,
        ),
      );
      setEditing(null);
      toast.success("Student updated successfully");
    } finally {
      setBusyId(null);
    }
  };

  const handleBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banning) return;
    setBusyId(banning.id);
    try {
      const res = await fetch(`/api/admin/users/${banning.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ban",
          suspensionType: banType,
          reason: banReason,
          expiresAt: banType === "temporary" && banUntil ? banUntil : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to ban/suspend user");
        return;
      }
      setStudents((prev) =>
        prev.map((s) =>
          s.id === banning.id
            ? {
                ...s,
                is_active: false,
                status: data.status,
                suspension_reason: banReason,
                banned_until: banType === "temporary" && banUntil ? banUntil : null,
              }
            : s,
        ),
      );
      setBanning(null);
      setBanReason("");
      setBanUntil("");
      toast.success(`Student ${data.status} and recorded in audit log`);
    } finally {
      setBusyId(null);
    }
  };

  const handleUnban = async (s: StudentRow) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/users/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unban", reason: "Suspension lifted by admin" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unban failed");
        return;
      }
      setStudents((prev) =>
        prev.map((row) =>
          row.id === s.id
            ? { ...row, is_active: true, status: "active", suspension_reason: null, banned_until: null }
            : row,
        ),
      );
      toast.success("Student unbanned and restored");
    } finally {
      setBusyId(null);
    }
  };

  const handleResetPassword = async (s: StudentRow) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/users/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_password_link", sendEmail: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not send password reset link");
        return;
      }
      if (data.recoveryLink && navigator.clipboard) {
        await navigator.clipboard.writeText(data.recoveryLink).catch(() => null);
      }
      if (data.emailSent) {
        toast.success("Password reset email sent (link also copied to clipboard)");
      } else if (data.recoveryLink) {
        toast.success("Recovery link copied to clipboard (email SMTP unavailable)");
      } else {
        toast.success("Recovery link generated (audit logged)");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (s: StudentRow, permanent: boolean) => {
    const promptMsg = permanent
      ? `PERMANENTLY DELETE ${s.full_name} (${s.email})? This removes their Auth account and cannot be undone.`
      : `Soft-delete ${s.full_name}? Account will be locked while preserving audit & academic records.`;
    if (!window.confirm(promptMsg)) return;
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/users/${s.id}${permanent ? "?permanent=true" : ""}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Delete failed");
        return;
      }
      if (permanent) {
        setStudents((prev) => prev.filter((row) => row.id !== s.id));
        toast.success("Student permanently deleted");
      } else {
        setStudents((prev) =>
          prev.map((row) => (row.id === s.id ? { ...row, is_active: false, status: "deleted" } : row)),
        );
        toast.success("Student soft-deleted (records preserved)");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (s: StudentRow) => {
    setBusyId(s.id);
    try {
      const res = await fetch(`/api/admin/users/${s.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_active", isActive: !s.is_active }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed");
        return;
      }
      setStudents((prev) =>
        prev.map((row) =>
          row.id === s.id ? { ...row, is_active: !s.is_active, status: data.status } : row,
        ),
      );
      toast.success(`Student marked ${data.status}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsv(
      ["ID", "Name", "Email", "Phone", "Status", "Courses", "Suspension Reason", "Joined"],
      filtered.map((s) => [
        s.id,
        s.full_name,
        s.email,
        s.phone ?? "",
        s.status,
        s.courses.join("; "),
        s.suspension_reason ?? "",
        formatDate(s.created_at),
      ]),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ks-ma-june-first-students-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "active":
        return <Badge variant="success">Active</Badge>;
      case "suspended":
        return <Badge variant="warning">Suspended</Badge>;
      case "banned":
      case "deleted":
        return <Badge variant="destructive" className="capitalize">{status}</Badge>;
      default:
        return <Badge variant="outline" className="capitalize">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-royal-100/80">
        <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle>Students Directory ({filtered.length})</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search name, email, ID..."
                className="w-56 pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
              <option value="banned">Banned</option>
              <option value="deleted">Soft-Deleted</option>
            </select>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="h-4 w-4" /> CSV
            </Button>
            {canManage && (
              <Button variant="royal" size="sm" onClick={() => setShowCreate(true)}>
                <Plus className="h-4 w-4" /> Add Student
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-3 pr-4">Student</th>
                <th className="py-3 pr-4">Email</th>
                <th className="py-3 pr-4">Courses</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 pr-4">Joined</th>
                <th className="py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-foreground">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-royal-50/40">
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar src={s.avatar_url} name={s.full_name} size="sm" />
                        <div>
                          <div className="font-medium text-royal-950">{s.full_name}</div>
                          {s.suspension_reason && (
                            <div className="text-[11px] text-red-600">Reason: {s.suspension_reason}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">{s.email}</td>
                    <td className="py-3 pr-4">
                      {s.courses.length === 0 ? (
                        <span className="text-xs text-muted-foreground">Unenrolled</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {s.courses.map((c) => (
                            <Badge key={c} variant="secondary">{c}</Badge>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4">{statusBadge(s.status)}</td>
                    <td className="py-3 pr-4 text-xs text-muted-foreground">{formatDate(s.created_at)}</td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="View profile, coding progress & streaks"
                          onClick={() => void openProfileView(s)}
                        >
                          <Eye className="h-3.5 w-3.5 text-primary" />
                        </Button>
                        {canManage && (
                          <>
                            <Button variant="ghost" size="icon" title="Edit student" onClick={() => openEdit(s)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Send password reset link"
                              disabled={busyId === s.id}
                              onClick={() => void handleResetPassword(s)}
                            >
                              <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                            </Button>
                            {s.status === "banned" || s.status === "suspended" ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Unban / restore"
                                disabled={busyId === s.id}
                                onClick={() => void handleUnban(s)}
                              >
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Ban or suspend"
                                disabled={busyId === s.id}
                                onClick={() => setBanning(s)}
                              >
                                <Ban className="h-3.5 w-3.5 text-amber-600" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              title={s.is_active ? "Deactivate" : "Reactivate"}
                              disabled={busyId === s.id}
                              onClick={() => void handleToggleActive(s)}
                            >
                              {s.is_active ? (
                                <UserX className="h-3.5 w-3.5 text-slate-600" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Soft delete"
                              disabled={busyId === s.id}
                              onClick={() => void handleDelete(s, false)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-red-500" />
                            </Button>
                            {isSuperAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[10px] text-destructive hover:bg-destructive/10"
                                disabled={busyId === s.id}
                                onClick={() => void handleDelete(s, true)}
                              >
                                Purge
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* CREATE STUDENT MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Add New Student</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Full Name *</Label>
                    <Input required value={cName} onChange={(e) => setCName(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Phone</Label>
                    <Input value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Email *</Label>
                    <Input type="email" required value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Temp Password (min 8) *</Label>
                    <Input type="password" minLength={8} required value={cPassword} onChange={(e) => setCPassword(e.target.value)} />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={cCourseId} onChange={(e) => setCCourseId(e.target.value)}>
                    <option value="">Assign course...</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={cBatchId} onChange={(e) => setCBatchId(e.target.value)}>
                    <option value="">Assign batch...</option>
                    {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                  </select>
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={cMentorId} onChange={(e) => setCMentorId(e.target.value)}>
                    <option value="">Assign mentor...</option>
                    {mentors.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === "create"}>
                    {busyId === "create" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Create Student
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* EDIT STUDENT MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Edit Student: {editing.full_name}</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setEditing(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleEdit} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Full Name</Label>
                    <Input required value={eName} onChange={(e) => setEName(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Phone</Label>
                    <Input value={ePhone} onChange={(e) => setEPhone(e.target.value)} />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Bio / Notes</Label>
                  <Textarea value={eBio} onChange={(e) => setEBio(e.target.value)} />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={eCourseId} onChange={(e) => setECourseId(e.target.value)}>
                    <option value="">Enroll course...</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={eBatchId} onChange={(e) => setEBatchId(e.target.value)}>
                    <option value="">Change batch...</option>
                    {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                  </select>
                  <select className="h-10 rounded-lg border border-input bg-background px-2 text-xs" value={eMentorId} onChange={(e) => setEMentorId(e.target.value)}>
                    <option value="">Assign mentor...</option>
                    {mentors.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={eCommBan} onChange={(e) => setECommBan(e.target.checked)} />
                  Suspend from community posting
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={busyId === editing.id}>Save Changes</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* VIEW STUDENT PROFILE, CODING PROGRESS & STREAKS MODAL */}
      {viewingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-2xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                <UserAvatar src={viewingStudent.avatar_url} name={viewingStudent.full_name} size="md" />
                <div>
                  <CardTitle>{viewingStudent.full_name}</CardTitle>
                  <CardDescription>{viewingStudent.email}</CardDescription>
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setViewingStudent(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Status</div>
                  <div className="mt-1">{statusBadge(viewingStudent.status)}</div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Phone</div>
                  <div className="mt-1 font-medium text-foreground">{viewingStudent.phone || "Not provided"}</div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-muted-foreground">Joined</div>
                  <div className="mt-1 font-medium text-foreground">{formatDate(viewingStudent.created_at)}</div>
                </div>
              </div>

              {viewingStudent.bio && (
                <div className="rounded-lg border border-border bg-elevated/30 p-3">
                  <div className="font-semibold text-foreground">Bio / Notes</div>
                  <p className="mt-1 text-muted-foreground">{viewingStudent.bio}</p>
                </div>
              )}

              {profileLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : studentMetrics ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-border p-3">
                      <div className="text-muted-foreground">Coding Solved</div>
                      <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        {studentMetrics.coding.solvedCount}/{studentMetrics.coding.totalPublishedProblems}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <div className="text-muted-foreground">Completion</div>
                      <div className="mt-0.5 text-lg font-bold">{studentMetrics.coding.completionPercent}%</div>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <div className="text-muted-foreground">Daily Streak</div>
                      <div className="mt-0.5 flex items-center gap-1 text-lg font-bold">
                        <Flame className="h-4 w-4 text-amber-500" /> {studentMetrics.streak.currentStreak}d
                      </div>
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <div className="text-muted-foreground">Longest Streak</div>
                      <div className="mt-0.5 text-lg font-bold">{studentMetrics.streak.longestStreak}d</div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold uppercase tracking-wide text-muted-foreground">
                      Recent Coding Submissions ({studentMetrics.coding.submissions.length})
                    </div>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {studentMetrics.coding.submissions.length === 0 ? (
                        <p className="p-3 text-center text-muted-foreground">No coding submissions yet.</p>
                      ) : (
                        studentMetrics.coding.submissions.slice(0, 15).map((sub) => (
                          <div key={sub.id} className="flex items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground">
                                {sub.coding_problems?.title ?? "Problem"}
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                {sub.language.toUpperCase()} &middot; {sub.passed_tests}/{sub.total_tests} tests &middot; {formatDateTime(sub.submitted_at)}
                              </div>
                            </div>
                            <Badge variant={sub.verdict === "accepted" ? "success" : "destructive"}>
                              {sub.verdict.replace(/_/g, " ")}
                            </Badge>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold uppercase tracking-wide text-muted-foreground">
                      Recent Daily Activity
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {studentMetrics.activity.length === 0 ? (
                        <p className="p-3 text-center text-muted-foreground">No learning activity recorded yet.</p>
                      ) : (
                        studentMetrics.activity.slice(0, 12).map((act, i) => (
                          <div key={`${act.timestamp}-${i}`} className="flex items-center justify-between px-3 py-2">
                            <span className="font-medium text-foreground">{act.type}</span>
                            <span className="text-muted-foreground">{formatDateTime(act.timestamp)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              ) : null}

              {canManage && (
                <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId === viewingStudent.id}
                    onClick={() => void handleResetPassword(viewingStudent)}
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Send Password Reset
                  </Button>
                  <Button
                    type="button"
                    variant="royal"
                    size="sm"
                    onClick={() => {
                      const target = viewingStudent;
                      setViewingStudent(null);
                      openEdit(target);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit Profile
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* BAN / SUSPEND MODAL */}
      {banning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md border-red-200">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-destructive">Ban / Suspend {banning.full_name}</CardTitle>
              <Button variant="ghost" size="icon" onClick={() => setBanning(null)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleBan} className="space-y-3">
                <div>
                  <Label className="text-xs">Suspension Type</Label>
                  <select
                    className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                    value={banType}
                    onChange={(e) => setBanType(e.target.value as "temporary" | "permanent")}
                  >
                    <option value="temporary">Temporary Suspension</option>
                    <option value="permanent">Permanent Ban</option>
                  </select>
                </div>
                {banType === "temporary" && (
                  <div>
                    <Label className="text-xs">Suspend Until</Label>
                    <Input type="datetime-local" value={banUntil} onChange={(e) => setBanUntil(e.target.value)} />
                  </div>
                )}
                <div>
                  <Label className="text-xs">Reason (shown to user & recorded in audit log) *</Label>
                  <Textarea required value={banReason} onChange={(e) => setBanReason(e.target.value)} placeholder="Violation of exam integrity policy..." />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setBanning(null)}>Cancel</Button>
                  <Button type="submit" variant="destructive" disabled={busyId === banning.id}>
                    Confirm {banType === "permanent" ? "Permanent Ban" : "Suspension"}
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
