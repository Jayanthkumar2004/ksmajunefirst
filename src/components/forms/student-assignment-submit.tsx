"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Loader2, Lock, Paperclip, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/utils";

export interface StudentAssignmentItem {
  id: string;
  title: string;
  instructions: string;
  due_date: string;
  max_marks: number;
  allow_text: boolean;
  allow_file: boolean;
  allow_resubmission?: boolean;
  password_protected?: boolean;
  is_unlocked?: boolean;
  resources?: Array<{ id: string; title: string; url: string | null }>;
  latest_status: string | null;
  latest_marks?: number | null;
  latest_feedback?: string | null;
}

export function StudentAssignmentsClient({
  studentId,
  assignments,
}: {
  studentId: string;
  assignments: StudentAssignmentItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState(assignments);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const [unlockInputs, setUnlockInputs] = useState<Record<string, string>>({});
  const [unlockingId, setUnlockingId] = useState<string | null>(null);

  const handleUnlock = async (assignmentId: string) => {
    const pw = (unlockInputs[assignmentId] ?? "").trim();
    if (!pw) {
      toast.error("Enter the assignment password");
      return;
    }
    setUnlockingId(assignmentId);
    try {
      const res = await fetch(`/api/assignments/${assignmentId}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Incorrect password");
        return;
      }
      toast.success("Assignment unlocked!");
      setUnlockInputs((prev) => ({ ...prev, [assignmentId]: "" }));
      router.refresh();
    } finally {
      setUnlockingId(null);
    }
  };

  const submit = async (assignment: StudentAssignmentItem) => {
    if (!text.trim() && !file) {
      toast.error("Provide a written answer or attach a file");
      return;
    }
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      let filePath: string | null = null;
      let fileName: string | null = null;

      if (file) {
        filePath = `${studentId}/${assignment.id}-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        fileName = file.name;
        const { error: upErr } = await supabase.storage
          .from("submission-files")
          .upload(filePath, file, { upsert: false });
        if (upErr) {
          toast.error(upErr.message);
          return;
        }
      }

      const { count } = await supabase
        .from("assignment_submissions")
        .select("id", { count: "exact", head: true })
        .eq("assignment_id", assignment.id)
        .eq("student_id", studentId);

      const isLate = new Date() > new Date(assignment.due_date);

      const { error } = await supabase.from("assignment_submissions").insert({
        assignment_id: assignment.id,
        student_id: studentId,
        attempt_number: (count ?? 0) + 1,
        submission_type: file ? "file" : "text",
        text_content: text.trim() || null,
        file_storage_path: filePath,
        file_name: fileName,
        is_late: isLate,
        status: "submitted",
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      setItems((prev) =>
        prev.map((a) => (a.id === assignment.id ? { ...a, latest_status: "submitted" } : a)),
      );
      setActiveId(null);
      setText("");
      setFile(null);
      toast.success("Assignment submitted successfully!");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {items.map((a) => {
        const locked = Boolean(a.password_protected) && !a.is_unlocked;
        return (
          <Card key={a.id} className="border-border">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {locked && <Lock className="h-4 w-4 text-amber-500" />}
                    {a.title}
                  </CardTitle>
                  <CardDescription>
                    Due: {formatDateTime(a.due_date)} &middot; Max marks: {a.max_marks}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {locked && <Badge variant="warning">Password Protected</Badge>}
                  {a.latest_marks != null && (
                    <Badge variant="outline" className="tabular-nums">
                      Score: {a.latest_marks}/{a.max_marks}
                    </Badge>
                  )}
                  <Badge variant={a.latest_status === "approved" ? "success" : a.latest_status ? "info" : "warning"}>
                    {a.latest_status ? a.latest_status.replace(/_/g, " ") : "Pending"}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {locked ? (
                <div className="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-4 sm:flex-row sm:items-center">
                  <div className="flex-1 text-xs text-muted-foreground">
                    This assignment is password-protected. Enter the password shared by your instructor to view instructions and submit.
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="password"
                      className="h-9 w-44"
                      placeholder="Enter password..."
                      value={unlockInputs[a.id] ?? ""}
                      onChange={(e) =>
                        setUnlockInputs((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleUnlock(a.id);
                      }}
                    />
                    <Button
                      size="sm"
                      variant="royal"
                      disabled={unlockingId === a.id}
                      onClick={() => void handleUnlock(a.id)}
                    >
                      {unlockingId === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                      Unlock
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="whitespace-pre-line text-sm text-foreground/85">{a.instructions}</p>

                  {a.resources && a.resources.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-border bg-elevated/30 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Paperclip className="h-3.5 w-3.5 text-primary" /> Reference Materials
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {a.resources.map((r) =>
                          r.url ? (
                            <a
                              key={r.id}
                              href={r.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary hover:bg-elevated"
                            >
                              {r.title} <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : null,
                        )}
                      </div>
                    </div>
                  )}

                  {a.latest_feedback && (
                    <div className="rounded-lg border border-border bg-elevated/40 p-3 text-xs">
                      <span className="font-semibold text-foreground">Instructor feedback: </span>
                      <span className="text-muted-foreground">{a.latest_feedback}</span>
                    </div>
                  )}

                  {activeId === a.id ? (
                    <div className="space-y-3 rounded-xl border border-border bg-elevated/30 p-4">
                      {a.allow_text && (
                        <Textarea
                          placeholder="Write your solution notes or summary..."
                          value={text}
                          onChange={(e) => setText(e.target.value)}
                        />
                      )}
                      {a.allow_file && (
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-surface px-3 py-2 text-xs font-medium text-foreground">
                          <Upload className="h-4 w-4 text-primary" />
                          <span>{file ? file.name : "Attach PDF / ZIP / DOC"}</span>
                          <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                        </label>
                      )}
                      <div className="flex gap-2">
                        <Button variant="royal" size="sm" disabled={busy} onClick={() => void submit(a)}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                          Submit Assignment
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setActiveId(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    (a.allow_resubmission !== false || !a.latest_status) && (
                      <Button variant="outline" size="sm" onClick={() => setActiveId(a.id)}>
                        {a.latest_status ? "Resubmit Work" : "Submit Work"}
                      </Button>
                    )
                  )}
                </>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
