"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  latest_status: string | null;
}

export function StudentAssignmentsClient({
  studentId,
  assignments,
}: {
  studentId: string;
  assignments: StudentAssignmentItem[];
}) {
  const [items, setItems] = useState(assignments);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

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
      {items.map((a) => (
        <Card key={a.id} className="border-royal-100/80">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle>{a.title}</CardTitle>
                <CardDescription>
                  Due: {formatDateTime(a.due_date)} · Max marks: {a.max_marks}
                </CardDescription>
              </div>
              <Badge variant={a.latest_status === "approved" ? "success" : a.latest_status ? "info" : "warning"}>
                {a.latest_status ? a.latest_status.replace(/_/g, " ") : "Pending"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-foreground/85">{a.instructions}</p>

            {activeId === a.id ? (
              <div className="space-y-3 rounded-xl border border-royal-100 bg-royal-50/50 p-4">
                {a.allow_text && (
                  <Textarea
                    placeholder="Write your solution notes or summary..."
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                )}
                {a.allow_file && (
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-surface px-3 py-2 text-xs font-medium text-foreground">
                    <Upload className="h-4 w-4 text-royal-600" />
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
              <Button variant="outline" size="sm" onClick={() => setActiveId(a.id)}>
                {a.latest_status ? "Resubmit Work" : "Submit Work"}
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
