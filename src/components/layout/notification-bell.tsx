"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export function NotificationBell({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const unreadCount = items.filter((n) => !n.is_read).length;

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    let channel: ReturnType<ReturnType<typeof createSupabaseBrowserClient>["channel"]> | null = null;
    const supabase = createSupabaseBrowserClient();

    // Defer secondary notification fetch + Realtime socket so critical route content paints first.
    const startTimer = window.setTimeout(() => {
      if (!active) return;
      const load = async () => {
        const { data } = await supabase
          .from("notifications")
          .select("id, title, body, action_url, is_read, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(12);
        if (active) setItems((data ?? []) as NotificationRow[]);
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
            setItems((prev) => [payload.new as NotificationRow, ...prev].slice(0, 12));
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
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("is_read", false);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
        aria-label="Notifications"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-surface" />
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-1.5 w-80 overflow-hidden rounded-lg border border-border bg-popover shadow-elevated sm:w-96">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-xs font-semibold text-foreground">Notifications</span>
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={markAllRead} className="h-7 gap-1 text-[11px]">
                  <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Mark all read
                </Button>
              )}
            </div>
            <div className="custom-scrollbar max-h-80 overflow-y-auto divide-y divide-border">
              {items.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  You&apos;re all caught up.
                </div>
              ) : (
                items.map((n) => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 text-xs ${n.is_read ? "bg-transparent" : "bg-accent/40"}`}
                  >
                    <div className="font-medium text-foreground">{n.title}</div>
                    <p className="mt-0.5 text-muted-foreground">{n.body}</p>
                    <div className="mt-1 text-[11px] text-muted-foreground/80">
                      {formatDateTime(n.created_at)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
