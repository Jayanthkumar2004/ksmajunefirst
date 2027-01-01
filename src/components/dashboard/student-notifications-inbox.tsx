"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Clock, ExternalLink, Loader2, MailOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NOTIFICATION_TYPE_LABELS, formatRemainingDuration } from "@/lib/notifications";
import { formatDateTime } from "@/lib/utils";

interface StudentNotification {
  id: string;
  type: string;
  priority?: "normal" | "important" | "urgent";
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  published_at?: string | null;
  expires_at?: string | null;
  created_at: string;
}

export function StudentNotificationsInbox() {
  const [items, setItems] = useState<StudentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications?limit=100");
      if (res.ok) {
        const data = (await res.json()) as { items?: StudentNotification[] };
        const now = Date.now();
        const active = (data.items ?? []).filter(
          (n) => !n.expires_at || new Date(n.expires_at).getTime() > now,
        );
        setItems(active);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleRead = async (n: StudentNotification) => {
    setBusyId(n.id);
    const nextRead = !n.is_read;
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id, isRead: nextRead }),
      });
      if (res.ok) {
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: nextRead } : x)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    }
  };

  const unreadCount = items.filter((i) => !i.is_read).length;
  const shown = filter === "unread" ? items.filter((i) => !i.is_read) : items;

  const priorityBadge = (p?: string) => {
    if (p === "urgent") return <Badge variant="destructive" className="text-[10px]">Urgent</Badge>;
    if (p === "important") return <Badge variant="warning" className="text-[10px]">Important</Badge>;
    return null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={filter === "all" ? "royal" : "outline"}
            onClick={() => setFilter("all")}
          >
            All Active ({items.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={filter === "unread" ? "royal" : "outline"}
            onClick={() => setFilter("unread")}
          >
            Unread ({unreadCount})
          </Button>
        </div>
        {unreadCount > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => void markAllRead()}>
            <CheckCheck className="h-3.5 w-3.5" /> Mark all read
          </Button>
        )}
      </div>

      {loading ? (
        <div className="py-16 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Bell className="h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">
              {filter === "unread"
                ? "No unread active notifications right now."
                : "No active notifications. Expired announcements are automatically removed."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {shown.map((n) => (
            <Card key={n.id} className={n.is_read ? "border-border" : "border-primary/40 bg-primary/5"}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-sm font-semibold text-foreground">{n.title}</span>
                    {!n.is_read && <span className="h-2 w-2 rounded-full bg-primary" />}
                    <Badge variant="outline" className="text-[10px]">
                      {NOTIFICATION_TYPE_LABELS[n.type] ?? n.type.replace(/_/g, " ")}
                    </Badge>
                    {priorityBadge(n.priority)}
                  </div>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                    {n.body}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{formatDateTime(n.published_at ?? n.created_at)}</span>
                    {n.expires_at && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {formatRemainingDuration(n.expires_at)}
                      </span>
                    )}
                    {n.action_url && (
                      <Link
                        href={n.action_url}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        Open link <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 text-xs"
                  disabled={busyId === n.id}
                  onClick={() => void toggleRead(n)}
                >
                  <MailOpen className="h-3.5 w-3.5" />
                  {n.is_read ? "Mark unread" : "Mark read"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
