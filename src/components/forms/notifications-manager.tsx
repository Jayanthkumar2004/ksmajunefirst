"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  Clock,
  Loader2,
  Pencil,
  Power,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EXPIRY_PRESETS,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LABELS,
  PRIORITY_LABELS,
  computeExpiresAtIso,
  computeExpiryHours,
  formatRemainingDuration,
  type ExpiryPresetKey,
  type NotificationPriority,
  type NotificationTargetScope,
} from "@/lib/notifications";
import { formatDateTime } from "@/lib/utils";

export interface NotificationCampaignRow {
  id: string;
  title: string;
  body: string;
  action_url: string | null;
  notification_type?: string;
  priority?: NotificationPriority;
  target_scope: NotificationTargetScope;
  target_id: string | null;
  target_user_ids?: string[];
  expiry_preset?: ExpiryPresetKey;
  expiry_duration_hours?: number;
  expires_at?: string | null;
  is_active?: boolean;
  scheduled_for: string | null;
  status: "draft" | "scheduled" | "sent" | "failed" | "expired" | "inactive";
  recipient_count: number;
  sent_at: string | null;
  created_at: string;
  read_count?: number;
  unread_count?: number;
}

function toIstInputValue(iso: string | null): string {
  if (!iso) return "";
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

function istInputToIso(value: string): string | null {
  if (!value) return null;
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    return new Date(value).toISOString();
  }
  return new Date(`${value}:00+05:30`).toISOString();
}

function isCampaignExpired(c: NotificationCampaignRow): boolean {
  if (c.status === "expired") return true;
  if (!c.expires_at) return false;
  return new Date(c.expires_at).getTime() <= Date.now();
}

function effectiveStatus(c: NotificationCampaignRow): "active" | "expired" | "scheduled" | "draft" | "inactive" | "failed" {
  if (c.status === "failed") return "failed";
  if (c.status === "draft") return "draft";
  if (c.status === "scheduled") return "scheduled";
  if (c.is_active === false || c.status === "inactive") return "inactive";
  if (isCampaignExpired(c)) return "expired";
  return "active";
}

export function NotificationsManager({
  courses,
  batches,
  students = [],
  initialCampaigns,
  migrationRequired = false,
}: {
  courses: Array<{ id: string; title: string }>;
  batches: Array<{ id: string; name: string }>;
  students?: Array<{ id: string; full_name: string; email: string }>;
  initialCampaigns: NotificationCampaignRow[];
  migrationRequired?: boolean;
}) {
  const [campaigns, setCampaigns] = useState<NotificationCampaignRow[]>(initialCampaigns);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Create form state (24h DEFAULT expiry!)
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [notifType, setNotifType] = useState("announcement");
  const [priority, setPriority] = useState<NotificationPriority>("normal");
  const [scope, setScope] = useState<NotificationTargetScope>("all");
  const [targetId, setTargetId] = useState("");
  const [targetUserIds, setTargetUserIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPresetKey>("24h");
  const [customDays, setCustomDays] = useState(1);
  const [customHours, setCustomHours] = useState(0);
  const [publishMode, setPublishMode] = useState<"now" | "schedule">("now");
  const [scheduledFor, setScheduledFor] = useState("");
  const [creatingMode, setCreatingMode] = useState<"send" | "draft" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Edit modal state
  const [editing, setEditing] = useState<NotificationCampaignRow | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eBody, setEBody] = useState("");
  const [eActionUrl, setEActionUrl] = useState("");
  const [eType, setEType] = useState("announcement");
  const [ePriority, setEPriority] = useState<NotificationPriority>("normal");
  const [eScope, setEScope] = useState<NotificationTargetScope>("all");
  const [eTargetId, setETargetId] = useState("");
  const [eExpiryPreset, setEExpiryPreset] = useState<ExpiryPresetKey>("24h");
  const [eCustomDays, setECustomDays] = useState(1);
  const [eCustomHours, setECustomHours] = useState(0);
  const [eScheduledFor, setEScheduledFor] = useState("");
  const [eIsActive, setEIsActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c.title])), [courses]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id, b.name])), [batches]);
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s.full_name])), [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students.slice(0, 40);
    return students
      .filter((s) => s.full_name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))
      .slice(0, 40);
  }, [students, studentSearch]);

  // Live expiry preview for Create form
  const previewHours = computeExpiryHours(expiryPreset, customDays, customHours);
  const previewBaseIso =
    publishMode === "schedule" && scheduledFor
      ? istInputToIso(scheduledFor) ?? new Date().toISOString()
      : new Date().toISOString();
  const previewExpiresIso = previewHours > 0 ? computeExpiresAtIso(previewBaseIso, previewHours) : null;

  // Admin Dashboard Statistics
  const stats = useMemo(() => {
    let active = 0;
    let expired = 0;
    let scheduled = 0;
    let published = 0;
    let readTotal = 0;
    let unreadTotal = 0;
    for (const c of campaigns) {
      const st = effectiveStatus(c);
      if (st === "active") active += 1;
      if (st === "expired") expired += 1;
      if (st === "scheduled") scheduled += 1;
      if (c.status === "sent" || c.status === "expired") published += 1;
      readTotal += c.read_count ?? 0;
      unreadTotal += c.unread_count ?? 0;
    }
    return { active, expired, scheduled, published, readTotal, unreadTotal };
  }, [campaigns]);

  const audienceLabel = (c: NotificationCampaignRow) => {
    if (c.target_scope === "all") return "All Students";
    if (c.target_scope === "admin_only") return "Admin Only";
    if (c.target_scope === "selected_users") {
      return `Selected Students (${c.target_user_ids?.length ?? 0})`;
    }
    if (c.target_scope === "course") {
      return `Course: ${c.target_id ? courseMap.get(c.target_id) ?? "Course" : "—"}`;
    }
    if (c.target_scope === "batch") {
      return `Batch: ${c.target_id ? batchMap.get(c.target_id) ?? "Batch" : "—"}`;
    }
    return `Student: ${c.target_id ? studentMap.get(c.target_id) ?? c.target_id : "—"}`;
  };

  const createCampaign = async (saveAsDraft: boolean) => {
    if (!title.trim() || !body.trim()) {
      toast.error("Title and message are required.");
      return;
    }
    if ((scope === "course" || scope === "batch" || scope === "user") && !targetId.trim()) {
      toast.error(`Please select a target ${scope}.`);
      return;
    }
    if (scope === "selected_users" && targetUserIds.length === 0) {
      toast.error("Select at least one student.");
      return;
    }
    if (previewHours <= 0 || previewHours > 8760) {
      toast.error("Expiry duration must be between 1 hour and 365 days.");
      return;
    }
    if (!saveAsDraft && publishMode === "schedule" && !scheduledFor) {
      toast.error("Choose a schedule date & time (IST).");
      return;
    }

    setCreatingMode(saveAsDraft ? "draft" : "send");
    try {
      const res = await fetch("/api/admin/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          actionUrl,
          notificationType: notifType,
          priority,
          targetScope: scope,
          targetId: scope === "course" || scope === "batch" || scope === "user" ? targetId : "",
          targetUserIds: scope === "selected_users" ? targetUserIds : [],
          expiryPreset,
          customDays: expiryPreset === "custom" ? customDays : undefined,
          customHours: expiryPreset === "custom" ? customHours : undefined,
          scheduledFor: publishMode === "schedule" ? istInputToIso(scheduledFor) : null,
          saveAsDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save notification");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) => [
          { ...(data.campaign as NotificationCampaignRow), read_count: 0, unread_count: Number(data.deliveredCount ?? 0) },
          ...prev,
        ]);
      }
      setTitle("");
      setBody("");
      setActionUrl("");
      setTargetId("");
      setTargetUserIds([]);
      setScheduledFor("");
      setExpiryPreset("24h");
      setPublishMode("now");
      toast.success(
        saveAsDraft
          ? "Notification saved as draft"
          : data.campaign?.status === "scheduled"
            ? "Notification scheduled!"
            : `Published to ${data.deliveredCount} recipient(s)!`,
      );
    } finally {
      setCreatingMode(null);
    }
  };

  const openEdit = (c: NotificationCampaignRow) => {
    setEditing(c);
    setETitle(c.title);
    setEBody(c.body);
    setEActionUrl(c.action_url ?? "");
    setEType(c.notification_type ?? "announcement");
    setEPriority(c.priority ?? "normal");
    setEScope(c.target_scope);
    setETargetId(c.target_id ?? "");
    setEExpiryPreset(c.expiry_preset ?? "24h");
    const hrs = c.expiry_duration_hours ?? 24;
    setECustomDays(Math.floor(hrs / 24));
    setECustomHours(hrs % 24);
    setEScheduledFor(toIstInputValue(c.scheduled_for));
    setEIsActive(c.is_active !== false);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !eTitle.trim() || !eBody.trim()) return;
    const eHours = computeExpiryHours(eExpiryPreset, eCustomDays, eCustomHours);
    if (eHours <= 0 || eHours > 8760) {
      toast.error("Expiry duration must be between 1 hour and 365 days.");
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/notifications/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: eTitle,
          body: eBody,
          actionUrl: eActionUrl,
          notificationType: eType,
          priority: ePriority,
          targetScope: eScope,
          targetId: eScope === "course" || eScope === "batch" || eScope === "user" ? eTargetId : null,
          expiryPreset: eExpiryPreset,
          customDays: eExpiryPreset === "custom" ? eCustomDays : undefined,
          customHours: eExpiryPreset === "custom" ? eCustomHours : undefined,
          scheduledFor: istInputToIso(eScheduledFor),
          isActive: eIsActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update notification");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) =>
          prev.map((row) =>
            row.id === editing.id
              ? { ...(data.campaign as NotificationCampaignRow), read_count: row.read_count, unread_count: row.unread_count }
              : row,
          ),
        );
      }
      setEditing(null);
      toast.success("Notification updated & expiry recalculated");
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleActive = async (c: NotificationCampaignRow) => {
    setBusyId(c.id);
    const nextActive = c.is_active === false;
    try {
      const res = await fetch(`/api/admin/notifications/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not update status");
        return;
      }
      setCampaigns((prev) =>
        prev.map((r) => (r.id === c.id ? { ...r, is_active: nextActive } : r)),
      );
      toast.success(nextActive ? "Notification activated" : "Notification deactivated");
    } finally {
      setBusyId(null);
    }
  };

  const sendExisting = async (c: NotificationCampaignRow) => {
    if (!window.confirm(`Publish "${c.title}" now to ${audienceLabel(c)}?`)) return;
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/admin/notifications/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendNow: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to send");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) =>
          prev.map((row) =>
            row.id === c.id
              ? { ...(data.campaign as NotificationCampaignRow), read_count: 0, unread_count: Number(data.deliveredCount ?? 0) }
              : row,
          ),
        );
      }
      toast.success(`Sent to ${data.deliveredCount} recipient(s)!`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteCampaign = async (c: NotificationCampaignRow) => {
    if (!window.confirm(`Permanently delete "${c.title}" and its recipient inbox copies?`)) return;
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/admin/notifications/${c.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Failed to delete notification");
        return;
      }
      setCampaigns((prev) => prev.filter((row) => row.id !== c.id));
      setSelectedIds((prev) => prev.filter((id) => id !== c.id));
      toast.success("Notification deleted");
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (action: "delete_selected" | "delete_expired" | "run_maintenance") => {
    if (action === "delete_selected") {
      if (selectedIds.length === 0) return;
      if (!window.confirm(`Permanently delete ${selectedIds.length} selected notification(s)?`)) return;
    }
    if (action === "delete_expired") {
      if (!window.confirm("Permanently delete ALL expired notifications? Active notifications will not be affected.")) return;
    }
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/notifications/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "delete_selected" ? { action, ids: selectedIds } : { action }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Operation failed");
        return;
      }
      if (action === "delete_selected") {
        setCampaigns((prev) => prev.filter((c) => !selectedIds.includes(c.id)));
        setSelectedIds([]);
        toast.success(`Deleted ${data.deletedCount} notification(s)`);
      } else if (action === "delete_expired") {
        setCampaigns((prev) => prev.filter((c) => !isCampaignExpired(c)));
        toast.success(`Cleaned up ${data.deletedCampaigns ?? 0} expired notification(s)`);
      } else {
        toast.success(`Published ${data.publishedCount ?? 0} scheduled notification(s) & cleaned expired rows.`);
        window.location.reload();
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      const eff = effectiveStatus(c);
      if (statusFilter !== "all" && eff !== statusFilter) return false;
      if (typeFilter !== "all" && (c.notification_type ?? "announcement") !== typeFilter) return false;
      if (priorityFilter !== "all" && (c.priority ?? "normal") !== priorityFilter) return false;
      if (q) {
        const hay = `${c.title} ${c.body} ${c.target_scope} ${c.notification_type ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [campaigns, search, statusFilter, typeFilter, priorityFilter]);

  const statusBadgeVariant = (eff: ReturnType<typeof effectiveStatus>) => {
    if (eff === "active") return "success";
    if (eff === "failed" || eff === "expired") return "destructive";
    if (eff === "scheduled") return "warning";
    return "outline";
  };

  return (
    <div className="space-y-6">
      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>
            Run <code className="rounded bg-elevated px-1 py-0.5 text-foreground">supabase/migrations/0021_smart_notifications_and_personal_rank.sql</code> in Supabase project <code className="rounded bg-elevated px-1 py-0.5 text-foreground">ihsfuvirywtocqfuqqal</code> to activate expiry duration, scheduled auto-publish, priorities, multi-student targeting, and automatic expired cleanup.
          </div>
        </div>
      )}

      {/* Admin Notification KPI Dashboard */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Active</div><div className="mt-0.5 font-heading text-xl font-bold text-success tabular-nums">{stats.active}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Expired</div><div className="mt-0.5 font-heading text-xl font-bold text-destructive tabular-nums">{stats.expired}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Scheduled</div><div className="mt-0.5 font-heading text-xl font-bold text-warning tabular-nums">{stats.scheduled}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Published</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{stats.published}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Total Read</div><div className="mt-0.5 font-heading text-xl font-bold text-primary tabular-nums">{stats.readTotal}</div></CardContent></Card>
        <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Total Unread</div><div className="mt-0.5 font-heading text-xl font-bold tabular-nums">{stats.unreadTotal}</div></CardContent></Card>
      </div>

      {/* Create Form */}
      <Card className="border-royal-100/80">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Create Smart Notification
          </CardTitle>
          <CardDescription>
            Default expiry is <strong>24 Hours</strong> from publication. Expired notifications are immediately hidden from student views and unread counts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); void createCampaign(false); }} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <Label className="text-xs">Title *</Label>
                <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., TCS NQT Mock Test Live Tomorrow" />
              </div>
              <div>
                <Label className="text-xs">Notification Type</Label>
                <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={notifType} onChange={(e) => setNotifType(e.target.value)}>
                  {NOTIFICATION_TYPES.map((t) => <option key={t} value={t}>{NOTIFICATION_TYPE_LABELS[t]}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs">Priority</Label>
                <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={priority} onChange={(e) => setPriority(e.target.value as NotificationPriority)}>
                  {NOTIFICATION_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs">Message / Description *</Label>
              <Textarea required rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write clear details for students..." />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label className="text-xs">Target Audience</Label>
                <select
                  className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground"
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value as NotificationTargetScope);
                    setTargetId("");
                    setTargetUserIds([]);
                  }}
                >
                  <option value="all">All Students</option>
                  <option value="course">Specific Course</option>
                  <option value="batch">Specific Batch</option>
                  <option value="user">Specific Student</option>
                  <option value="selected_users">Selected Students (Multi)</option>
                  <option value="admin_only">Admin Only</option>
                </select>
              </div>

              <div>
                <Label className="text-xs">Optional Action URL</Label>
                <Input value={actionUrl} onChange={(e) => setActionUrl(e.target.value)} placeholder="/mock-tests or /student/exams" />
              </div>

              <div>
                <Label className="text-xs">Publish Option</Label>
                <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={publishMode} onChange={(e) => setPublishMode(e.target.value as "now" | "schedule")}>
                  <option value="now">Publish Immediately</option>
                  <option value="schedule">Schedule for Later</option>
                </select>
              </div>
            </div>

            {/* Dynamic Audience Picker */}
            {scope === "course" && (
              <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                <option value="">Select course...</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            )}
            {scope === "batch" && (
              <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                <option value="">Select batch...</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
            {scope === "user" && (
              <div className="space-y-1.5">
                <Input value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} placeholder="Search student by name or email..." className="h-9 text-xs" />
                <select className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-xs text-foreground" value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
                  <option value="">Select student...</option>
                  {filteredStudents.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.email})</option>)}
                </select>
              </div>
            )}
            {scope === "selected_users" && (
              <div className="space-y-2 rounded-lg border border-border bg-background/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Input value={studentSearch} onChange={(e) => setStudentSearch(e.target.value)} placeholder="Filter students..." className="h-8 max-w-xs text-xs" />
                  <span className="text-xs font-medium text-primary">{targetUserIds.length} selected</span>
                </div>
                <div className="custom-scrollbar grid max-h-40 gap-1 overflow-y-auto sm:grid-cols-2">
                  {filteredStudents.map((s) => (
                    <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-elevated">
                      <input
                        type="checkbox"
                        checked={targetUserIds.includes(s.id)}
                        onChange={(e) =>
                          setTargetUserIds((prev) =>
                            e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                          )
                        }
                        className="accent-primary"
                      />
                      <span className="truncate">{s.full_name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Notification Expiry Settings */}
            <div className="space-y-3 rounded-lg border border-border bg-background/40 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Clock className="h-3.5 w-3.5 text-primary" /> Notification Expiry Settings
                </span>
                {previewExpiresIso && (
                  <span className="text-[11px] text-muted-foreground">
                    Expires: <strong className="text-foreground">{formatDateTime(previewExpiresIso)} IST</strong>
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label className="text-[11px]">Duration Preset</Label>
                  <select className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-foreground" value={expiryPreset} onChange={(e) => setExpiryPreset(e.target.value as ExpiryPresetKey)}>
                    {EXPIRY_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select>
                </div>
                {expiryPreset === "custom" && (
                  <>
                    <div>
                      <Label className="text-[11px]">Days</Label>
                      <Input type="number" min={0} max={365} value={customDays} onChange={(e) => setCustomDays(Number(e.target.value))} className="h-9 text-xs" />
                    </div>
                    <div>
                      <Label className="text-[11px]">Hours (0–23)</Label>
                      <Input type="number" min={0} max={23} value={customHours} onChange={(e) => setCustomHours(Number(e.target.value))} className="h-9 text-xs" />
                    </div>
                  </>
                )}
                {publishMode === "schedule" && (
                  <div className={expiryPreset === "custom" ? "sm:col-span-3" : "sm:col-span-2"}>
                    <Label className="text-[11px]">Schedule Publication Time (IST) *</Label>
                    <Input type="datetime-local" required value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} className="h-9 text-xs" />
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button type="button" variant="outline" disabled={creatingMode !== null} onClick={() => void createCampaign(true)}>
                {creatingMode === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Draft
              </Button>
              <Button type="submit" variant="royal" disabled={creatingMode !== null}>
                {creatingMode === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {publishMode === "schedule" ? "Schedule Notification" : "Publish Notification"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* History + Filters + Bulk Actions */}
      <Card className="border-royal-100/80">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Notification History ({filtered.length})</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {selectedIds.length > 0 && (
                <Button type="button" size="sm" variant="destructive" disabled={bulkBusy} onClick={() => void runBulk("delete_selected")}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedIds.length})
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" disabled={bulkBusy || stats.expired === 0} onClick={() => void runBulk("delete_expired")}>
                <Trash2 className="h-3.5 w-3.5" /> Delete Expired ({stats.expired})
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={bulkBusy || migrationRequired} onClick={() => void runBulk("run_maintenance")}>
                <RefreshCw className={`h-3.5 w-3.5 ${bulkBusy ? "animate-spin" : ""}`} /> Sync Schedule &amp; Cleanup
              </Button>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input className="h-9 pl-8 text-xs" placeholder="Search title or message..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
              <option value="inactive">Inactive</option>
            </select>
            <select className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="all">All Types</option>
              {NOTIFICATION_TYPES.map((t) => <option key={t} value={t}>{NOTIFICATION_TYPE_LABELS[t]}</option>)}
            </select>
            <select className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">All Priorities</option>
              {NOTIFICATION_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
            </select>
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-border text-sm">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">No notifications match your filters.</p>
          ) : (
            filtered.map((c) => {
              const eff = effectiveStatus(c);
              return (
                <div key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 accent-primary"
                      checked={selectedIds.includes(c.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{c.title}</span>
                        <Badge variant={statusBadgeVariant(eff)} className="capitalize text-[10px]">{eff}</Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {NOTIFICATION_TYPE_LABELS[c.notification_type ?? "announcement"] ?? c.notification_type}
                        </Badge>
                        {c.priority === "urgent" && <Badge variant="destructive" className="text-[10px]">Urgent</Badge>}
                        {c.priority === "important" && <Badge variant="warning" className="text-[10px]">Important</Badge>}
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{c.body}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span>{audienceLabel(c)}</span>
                        <span>Recipients: {c.recipient_count}</span>
                        <span className="tabular-nums text-success">Read: {c.read_count ?? 0}</span>
                        <span className="tabular-nums">Unread: {c.unread_count ?? 0}</span>
                        {c.scheduled_for && c.status === "scheduled" && (
                          <span>Scheduled: {formatDateTime(c.scheduled_for)} IST</span>
                        )}
                        {c.sent_at && <span>Published: {formatDateTime(c.sent_at)} IST</span>}
                        {c.expires_at && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" /> {formatRemainingDuration(c.expires_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.status !== "sent" && c.status !== "expired" && (
                      <Button type="button" size="sm" variant="outline" disabled={busyId === c.id} onClick={() => void sendExisting(c)}>
                        <Send className="h-3.5 w-3.5 text-success" /> Publish
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      title={c.is_active === false ? "Activate" : "Deactivate"}
                      disabled={busyId === c.id}
                      onClick={() => void toggleActive(c)}
                    >
                      <Power className={`h-3.5 w-3.5 ${c.is_active === false ? "text-destructive" : "text-success"}`} />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" title="Edit" disabled={busyId === c.id} onClick={() => openEdit(c)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="icon" variant="ghost" title="Delete" disabled={busyId === c.id} onClick={() => void deleteCampaign(c)}>
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setEditing(null)}>
          <Card onClick={(e) => e.stopPropagation()} className="custom-scrollbar max-h-[90vh] w-full max-w-xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Notification</CardTitle>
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
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Type</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={eType} onChange={(e) => setEType(e.target.value)}>
                      {NOTIFICATION_TYPES.map((t) => <option key={t} value={t}>{NOTIFICATION_TYPE_LABELS[t]}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Priority</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={ePriority} onChange={(e) => setEPriority(e.target.value as NotificationPriority)}>
                      {NOTIFICATION_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Message *</Label>
                  <Textarea required rows={3} value={eBody} onChange={(e) => setEBody(e.target.value)} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Expiry Duration</Label>
                    <select className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground" value={eExpiryPreset} onChange={(e) => setEExpiryPreset(e.target.value as ExpiryPresetKey)}>
                      {EXPIRY_PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Action URL</Label>
                    <Input value={eActionUrl} onChange={(e) => setEActionUrl(e.target.value)} />
                  </div>
                </div>
                {eExpiryPreset === "custom" && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div><Label className="text-xs">Days</Label><Input type="number" min={0} max={365} value={eCustomDays} onChange={(e) => setECustomDays(Number(e.target.value))} /></div>
                    <div><Label className="text-xs">Hours</Label><Input type="number" min={0} max={23} value={eCustomHours} onChange={(e) => setECustomHours(Number(e.target.value))} /></div>
                  </div>
                )}
                {editing.status === "scheduled" && (
                  <div>
                    <Label className="text-xs">Scheduled Time (IST)</Label>
                    <Input type="datetime-local" value={eScheduledFor} onChange={(e) => setEScheduledFor(e.target.value)} />
                  </div>
                )}
                <label className="inline-flex items-center gap-2 text-xs text-foreground">
                  <input type="checkbox" checked={eIsActive} onChange={(e) => setEIsActive(e.target.checked)} className="accent-primary" />
                  Active (visible to recipients until expiry)
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={savingEdit}>
                    {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />} Save Changes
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
