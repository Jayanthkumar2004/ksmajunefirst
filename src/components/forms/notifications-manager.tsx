"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function BroadcastNotificationForm({
  courses,
  batches,
}: {
  courses: Array<{ id: string; title: string }>;
  batches: Array<{ id: string; name: string }>;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [scope, setScope] = useState<"all" | "course" | "batch" | "user">("all");
  const [targetId, setTargetId] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [sending, setSending] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/admin/notifications/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          targetScope: scope,
          targetId: scope === "all" ? "" : targetId,
          scheduledFor: scheduledFor || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to send notification");
        return;
      }
      setTitle("");
      setBody("");
      setScheduledFor("");
      toast.success(
        scheduledFor
          ? "Notification scheduled & audit logged!"
          : `Sent to ${data.deliveredCount} recipients!`,
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="border-royal-100/80">
      <CardHeader>
        <CardTitle>Send / Schedule Broadcast Notification</CardTitle>
        <CardDescription>Deliver instant Supabase Realtime alerts to all learners, a course, batch, or individual user.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={send} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">Title</Label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Exam reminder" />
            </div>
            <div>
              <Label className="text-xs">Audience</Label>
              <select
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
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
            <select className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
              <option value="">Select course...</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          )}
          {scope === "batch" && (
            <select className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" value={targetId} onChange={(e) => setTargetId(e.target.value)} required>
              <option value="">Select batch...</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {scope === "user" && (
            <Input required value={targetId} onChange={(e) => setTargetId(e.target.value)} placeholder="Target user UUID" />
          )}

          <Textarea required rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Notification message..." />

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Label className="text-xs">Optional Schedule Time</Label>
              <Input type="datetime-local" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} />
            </div>
            <Button type="submit" variant="royal" disabled={sending}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {scheduledFor ? "Schedule Campaign" : "Send Now"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
