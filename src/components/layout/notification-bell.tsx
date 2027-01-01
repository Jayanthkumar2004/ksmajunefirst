"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, CheckCheck, Clock, MailOpen } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime } from "@/lib/utils";
import { NOTIFICATION_TYPE_LABELS, formatRemainingDuration } from "@/lib/notifications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NotificationRow {
  id: string;
  type?: string;
  priority?: "normal" | "important" | "urgent";
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  expires_at?: string | null;
  created_at: string;
}

function isStillActive(n: NotificationRow): boolean {
  if (!n.expires_at) return true;
  return new Date(n.expires_at).getTime() > Date.now();
}

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const activeItems = items.filter(isStillActive);
  const unreadCount = activeItems.filter((n) => !n.is_read).length;

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null = null;
    const supabase = createSupabaseBrowserClient();

    // Defer secondary notification fetch + Realtime socket so critical route content paints first.
    const startTimer = window.setTimeout(() => {
      if (!active) return;
      const load = async () => {
        try {
          const res = await fetch("/api/notifications?limit=15");
          if (res.ok && active) {
            const json = (await res.json()) as { items?: NotificationRow[] };
            setItems((json.items ?? []).filter(isStillActive));
          }
        } catch {
          // Silent background failure
        }
      };
      void load();

      channel = supabase
        .channel(`notifications:${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as NotificationRow;
            if (!isStillActive(row)) return;
            setItems((prev) => [row, ...prev.filter((x) => x.id !== row.id && isStillActive(x))].slice(0, 15));
          },
        )
        .on(
          "postgres_changes",
          {
            event: "DELETE",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (oldId) setItems((prev) => prev.filter((x) => x.id !== oldId));
          },
        )
        .subscribe();
    }, 1200);

    return () => {
      active = false;
      window.clearTimeout(startTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  const markAllRead = async () => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    }
  };

  const toggleSingleRead = async (n: NotificationRow) => {
    const nextRead = !n.is_read;
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: n.id, isRead: nextRead }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: nextRead } : x)));
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white ring-2 ring-surface">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-lg border border-border bg-popover shadow-elevated sm:w-96">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-xs font-semibold text-foreground">
                Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
              </span>
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={() => void markAllRead()} className="h-7 gap-1 text-[11px]">
                  <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Mark all read
                </Button>
              )}
            </div>
            <div className="custom-scrollbar max-h-80 overflow-y-auto divide-y divide-border">
              {activeItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  You&apos;re all caught up.
                </div>
              ) : (
                activeItems.map((n) => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 text-xs ${n.is_read ? "bg-transparent" : "bg-accent/40"}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{n.title}</span>
                          {n.priority === "urgent" && (
                            <Badge variant="destructive" className="px-1.5 py-0 text-[9px]">Urgent</Badge>
                          )}
                          {n.priority === "important" && (
                            <Badge variant="warning" className="px-1.5 py-0 text-[9px]">Important</Badge>
                          )}
                        </div>
                        {n.type && (
                          <div className="mt-0.5 text-[10px] font-medium text-primary/90">
                            {NOTIFICATION_TYPE_LABELS[n.type] ?? n.type.replace(/_/g, " ")}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleSingleRead(n)}
                        title={n.is_read ? "Mark unread" : "Mark read"}
                        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-elevated hover:text-foreground"
                      >
                        <MailOpen className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 line-clamp-2 text-muted-foreground">{n.body}</p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground/80">
                      <span>{formatDateTime(n.created_at)}</span>
                      {n.expires_at && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" /> {formatRemainingDuration(n.expires_at)}
                        </span>
                      )}
                    </div>
                    {n.action_url && (
                      <Link
                        href={n.action_url}
                        onClick={() => setOpen(false)}
                        className="mt-1 inline-block text-[11px] font-medium text-primary hover:underline"
                      >
                        Open &rarr;
                      </Link>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="border-t border-border bg-elevated/30 px-4 py-2 text-center">
              <Link
                href="/student/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-medium text-primary hover:underline"
              >
                View All Notifications
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
