"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime, formatPercentage } from "@/lib/utils";

export interface AdminResultRow {
  id: string;
  marks_obtained: number;
  total_marks: number;
  percentage: number;
  passed: boolean;
  is_released: boolean;
  manual_review_pending_count: number;
  calculated_at: string;
  student_name: string;
  exam_title: string;
}

export function AdminResultsTable({ initialRows }: { initialRows: AdminResultRow[] }) {
  const [rows, setRows] = useState(initialRows);

  const releaseResult = async (id: string) => {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase
      .from("exam_results")
      .update({ is_released: true, released_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, is_released: true } : r)));
    toast.success("Result released to student");
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface p-4">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">Student</th>
            <th className="py-3 pr-4">Exam</th>
            <th className="py-3 pr-4">Score</th>
            <th className="py-3 pr-4">Status</th>
            <th className="py-3 pr-4">Release</th>
            <th className="py-3 pr-4">Date</th>
            <th className="py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="py-8 text-center text-muted-foreground">
                No exam results recorded yet.
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={r.id}>
                <td className="py-3 pr-4 font-medium text-royal-950">{r.student_name}</td>
                <td className="py-3 pr-4">{r.exam_title}</td>
                <td className="py-3 pr-4">
                  {r.marks_obtained}/{r.total_marks} ({formatPercentage(r.percentage)})
                </td>
                <td className="py-3 pr-4">
                  <Badge variant={r.passed ? "success" : "destructive"}>
                    {r.passed ? "Pass" : "Fail"}
                  </Badge>
                </td>
                <td className="py-3 pr-4">
                  <Badge variant={r.is_released ? "info" : "warning"}>
                    {r.is_released ? "Released" : "Held"}
                  </Badge>
                </td>
                <td className="py-3 pr-4 text-xs text-muted-foreground">{formatDateTime(r.calculated_at)}</td>
                <td className="py-3 text-right">
                  {!r.is_released && (
                    <Button size="sm" variant="outline" onClick={() => void releaseResult(r.id)}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Release
                    </Button>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
