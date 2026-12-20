"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Bell,
  Loader2,
  Pencil,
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
import { formatDateTime } from "@/lib/utils";

export interface NotificationCampaignRow {
  id: string;
  title: string;
  body: string;
  action_url: string | null;
  target_scope: "all" | "course" | "batch" | "user";
  target_id: string | null;
  scheduled_for: string | null;
  status: "draft" | "scheduled" | "sent" | "failed";
  recipient_count: number;
  sent_at: string | null;
  created_at: string;
}

/**
 * Convert a UTC/ISO timestamp into a `YYYY-MM-DDTHH:mm` string in Asia/Kolkata (IST)
 * so <input type="datetime-local"> displays the exact IST wall-clock time.
 */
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

/**
 * Parse a `YYYY-MM-DDTHH:mm` string entered in IST (`+05:30`) into an unambiguous UTC ISO string.
 */
function istInputToIso(value: string): string | null {
  if (!value) return null;
  if (value.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(value)) {
    return new Date(value).toISOString();
  }
  return new Date(`${value}:00+05:30`).toISOString();
}

export function NotificationsManager({
  courses,
  batches,
  initialCampaigns,
}: {
  courses: Array<{ id: string; title: string }>;
  batches: Array<{ id: string; name: string }>;
  initialCampaigns: NotificationCampaignRow[];
}) {
  const [campaigns, setCampaigns] = useState<NotificationCampaignRow[]>(initialCampaigns);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Create form state
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [scope, setScope] = useState<"all" | "course" | "batch" | "user">("all");
  const [targetId, setTargetId] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [creatingMode, setCreatingMode] = useState<"send" | "draft" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Edit modal state
  const [editing, setEditing] = useState<NotificationCampaignRow | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eBody, setEBody] = useState("");
  const [eActionUrl, setEActionUrl] = useState("");
  const [eScope, setEScope] = useState<"all" | "course" | "batch" | "user">("all");
  const [eTargetId, setETargetId] = useState("");
  const [eScheduledFor, setEScheduledFor] = useState("");
  const [eStatus, setEStatus] = useState<"draft" | "scheduled" | "sent" | "failed">("draft");
  const [savingEdit, setSavingEdit] = useState(false);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c.title])), [courses]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id, b.name])), [batches]);

  const audienceLabel = (c: NotificationCampaignRow) => {
    if (c.target_scope === "all") return "All Active Users";
    if (c.target_scope === "course") {
      return `Course: ${c.target_id ? courseMap.get(c.target_id) ?? c.target_id : "—"}`;
    }
    if (c.target_scope === "batch") {
      return `Batch: ${c.target_id ? batchMap.get(c.target_id) ?? c.target_id : "—"}`;
    }
    return `User: ${c.target_id ?? "—"}`;
  };

  const createCampaign = async (saveAsDraft: boolean) => {
    if (!title.trim() || !body.trim()) {
      toast.error("Title and message body are required.");
      return;
    }
    if (scope !== "all" && !targetId.trim()) {
      toast.error(`Please select or enter a target ${scope}.`);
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
          targetScope: scope,
          targetId: scope === "all" ? "" : targetId,
          scheduledFor: istInputToIso(scheduledFor),
          saveAsDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save notification campaign");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) => [data.campaign as NotificationCampaignRow, ...prev]);
      }
      setTitle("");
      setBody("");
      setActionUrl("");
      setTargetId("");
      setScheduledFor("");
      toast.success(
        saveAsDraft
          ? "Notification saved as draft"
          : data.campaign?.status === "scheduled"
            ? "Notification scheduled & audit logged!"
            : `Sent to ${data.deliveredCount} recipient(s)!`,
      );
    } finally {
      setCreatingMode(null);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void createCampaign(false);
  };

  const openEdit = (c: NotificationCampaignRow) => {
    setEditing(c);
    setETitle(c.title);
    setEBody(c.body);
    setEActionUrl(c.action_url ?? "");
    setEScope(c.target_scope);
    setETargetId(c.target_id ?? "");
    setEScheduledFor(toIstInputValue(c.scheduled_for));
    setEStatus(c.status);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !eTitle.trim() || !eBody.trim()) return;
    if (eScope !== "all" && !eTargetId.trim()) {
      toast.error(`Please select or enter a target ${eScope}.`);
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
          targetScope: eScope,
          targetId: eScope === "all" ? null : eTargetId,
          scheduledFor: istInputToIso(eScheduledFor),
          status: eStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update notification campaign");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) =>
          prev.map((row) => (row.id === editing.id ? (data.campaign as NotificationCampaignRow) : row)),
        );
      }
      setEditing(null);
      toast.success("Notification campaign updated");
    } finally {
      setSavingEdit(false);
    }
  };

  const sendExisting = async (c: NotificationCampaignRow) => {
    if (!window.confirm(`Send "${c.title}" now to ${audienceLabel(c)}?`)) return;
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/admin/notifications/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sendNow: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to send campaign");
        return;
      }
      if (data.campaign) {
        setCampaigns((prev) =>
          prev.map((row) => (row.id === c.id ? (data.campaign as NotificationCampaignRow) : row)),
        );
      }
      toast.success(`Sent to ${data.deliveredCount} recipient(s)!`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteCampaign = async (c: NotificationCampaignRow) => {
    if (
      !window.confirm(
        `Delete notification campaign "${c.title}"? (Already-delivered user notifications will remain in recipients' inboxes.)`,
      )
    ) {
      return;
    }
    setBusyId(c.id);
    try {
      const res = await fetch(`/api/admin/notifications/${c.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete campaign");
        return;
      }
      setCampaigns((prev) => prev.filter((row) => row.id !== c.id));
      toast.success("Notification campaign deleted");
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter((c) => {
      const matchesStatus = statusFilter === "all" || c.status === statusFilter;
      const matchesQuery =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.body.toLowerCase().includes(q) ||
        c.target_scope.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [campaigns, search, statusFilter]);

  const badgeVariant = (status: NotificationCampaignRow["status"]) => {
    if (status === "sent") return "success";
    if (status === "failed") return "destructive";
    if (status === "scheduled") return "warning";
    return "outline";
  };

  return (
    <div className="space-y-6">
      <Card className="border-royal-100/80">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" /> Create / Send Broadcast Notification
          </CardTitle>
          <CardDescription>
            Save as draft, schedule in IST, or deliver instant Supabase Realtime alerts to all learners, a course, batch, or individual user.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Title *</Label>
                <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Exam reminder" />
              </div>
              <div>
                <Label className="text-xs">Audience</Label>
                <select
                  className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value as "all" | "course" | "batch" | "user");
                    setTargetId("");
                  }}
                >
                  <option value="all">All Active Users</option>
                  <option value="course">Specific Course</option>
                  <option value="batch">Specific Batch</option>
                  <option value="user">Individual User ID</option>
                </select>
              </div>
            </div>

            {scope === "course" && (
              <select
                className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                required
              >
                <option value="">Select course...</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
            {scope === "batch" && (
              <select
                className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                required
              >
                <option value="">Select batch...</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            {scope === "user" && (
              <Input
                required
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                placeholder="Target user UUID"
              />
            )}

            <Textarea
              required
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Notification message..."
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Optional Action URL</Label>
                <Input
                  value={actionUrl}
                  onChange={(e) => setActionUrl(e.target.value)}
                  placeholder="/student/exams or https://..."
                />
              </div>
              <div>
                <Label className="text-xs">Optional Schedule Time (IST)</Label>
                <Input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={creatingMode !== null}
                onClick={() => void createCampaign(true)}
              >
                {creatingMode === "draft" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Draft
              </Button>
              <Button type="submit" variant="royal" disabled={creatingMode !== null}>
                {creatingMode === "send" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {scheduledFor ? "Schedule Campaign" : "Send Now"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-royal-100/80">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            Campaign Delivery History ({filtered.length})
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="h-9 w-56 pl-9"
                placeholder="Search campaigns..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="sent">Sent</option>
              <option value="scheduled">Scheduled</option>
              <option value="draft">Draft</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-border text-sm">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">
              {campaigns.length === 0
                ? "No broadcast campaigns created yet."
                : "No matching campaigns found."}
            </p>
          ) : (
            filtered.map((c) => (
              <div key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{c.title}</span>
                    <Badge variant={badgeVariant(c.status)} className="capitalize">
                      {c.status}
                    </Badge>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">{c.body}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{audienceLabel(c)}</span>
                    <span>Recipients: {c.recipient_count}</span>
                    {c.scheduled_for && (
                      <span>Scheduled: {formatDateTime(c.scheduled_for)} IST</span>
                    )}
                    <span>
                      {c.sent_at
                        ? `Sent: ${formatDateTime(c.sent_at)} IST`
                        : `Created: ${formatDateTime(c.created_at)} IST`}
                    </span>
                    {c.action_url && <span className="truncate max-w-[200px]">Link: {c.action_url}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {c.status !== "sent" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === c.id}
                      onClick={() => void sendExisting(c)}
                    >
                      {busyId === c.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5 text-success" />
                      )}
                      Send
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Edit campaign"
                    disabled={busyId === c.id}
                    onClick={() => openEdit(c)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    title="Delete campaign"
                    disabled={busyId === c.id}
                    onClick={() => void deleteCampaign(c)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>Edit Notification Campaign</CardTitle>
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
                    <Label className="text-xs">Audience</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={eScope}
                      onChange={(e) => {
                        setEScope(e.target.value as "all" | "course" | "batch" | "user");
                        setETargetId("");
                      }}
                    >
                      <option value="all">All Active Users</option>
                      <option value="course">Specific Course</option>
                      <option value="batch">Specific Batch</option>
                      <option value="user">Individual User ID</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Status</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={eStatus}
                      onChange={(e) =>
                        setEStatus(e.target.value as "draft" | "scheduled" | "sent" | "failed")
                      }
                    >
                      <option value="draft">Draft</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="sent">Sent</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                </div>

                {eScope === "course" && (
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={eTargetId}
                    onChange={(e) => setETargetId(e.target.value)}
                    required
                  >
                    <option value="">Select course...</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                )}
                {eScope === "batch" && (
                  <select
                    className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                    value={eTargetId}
                    onChange={(e) => setETargetId(e.target.value)}
                    required
                  >
                    <option value="">Select batch...</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
                {eScope === "user" && (
                  <Input
                    required
                    value={eTargetId}
                    onChange={(e) => setETargetId(e.target.value)}
                    placeholder="Target user UUID"
                  />
                )}

                <div>
                  <Label className="text-xs">Message *</Label>
                  <Textarea
                    required
                    rows={4}
                    value={eBody}
                    onChange={(e) => setEBody(e.target.value)}
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Action URL</Label>
                    <Input
                      value={eActionUrl}
                      onChange={(e) => setEActionUrl(e.target.value)}
                      placeholder="/student/exams or https://..."
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Schedule Time (IST)</Label>
                    <Input
                      type="datetime-local"
                      value={eScheduledFor}
                      onChange={(e) => setEScheduledFor(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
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
