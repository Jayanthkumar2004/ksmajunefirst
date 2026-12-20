"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Calendar, ExternalLink, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";
import type { Course } from "@/types/domain";

interface MeetingRow {
  id: string;
  title: string;
  description: string | null;
  scheduled_start: string;
  scheduled_end: string;
  meeting_url: string;
  status: string;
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
  const [busy, setBusy] = useState(false);

  const schedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !start || !end || !url.trim()) return;
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("meetings")
        .insert({
          title: title.trim(),
          description: description.trim() || null,
          course_id: courseId || null,
          host_id: hostId,
          scheduled_start: new Date(start).toISOString(),
          scheduled_end: new Date(end).toISOString(),
          meeting_url: url.trim(),
          status: "scheduled",
        })
        .select("id, title, description, scheduled_start, scheduled_end, meeting_url, status")
        .single();
      if (error || !data) {
        toast.error(error?.message || "Could not schedule meeting");
        return;
      }
      setMeetings((prev) => [data as MeetingRow, ...prev]);
      setTitle("");
      setDescription("");
      setUrl("");
      toast.success("Meeting scheduled");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="border-royal-100/80 lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Plus className="h-4 w-4 text-royal-600" /> Schedule Meeting</CardTitle>
          <CardDescription>Attendance is verified explicitly by hosts, not merely by opening links.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={schedule} className="space-y-3">
            <Input placeholder="Session title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <Textarea placeholder="Agenda / notes" value={description} onChange={(e) => setDescription(e.target.value)} />
            <select
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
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
            <Button type="submit" variant="royal" className="w-full" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Schedule Live Session
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-4 lg:col-span-7">
        {meetings.map((m) => (
          <Card key={m.id} className="border-royal-100/80">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-royal-600" />
                  <span className="font-heading font-semibold text-royal-950">{m.title}</span>
                  <Badge variant={m.status === "cancelled" ? "destructive" : "success"}>{m.status}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{formatDateTime(m.scheduled_start)} → {formatDateTime(m.scheduled_end)}</p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <a href={m.meeting_url} target="_blank" rel="noopener noreferrer">
                  Join <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
