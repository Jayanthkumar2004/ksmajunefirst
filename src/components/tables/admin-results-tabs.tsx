"use client";

import { useState } from "react";
import { ClipboardCheck, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminResultsTable, type AdminResultRow } from "@/components/tables/admin-results-table";
import { MockTestResultsPanel } from "@/components/mock-tests/mock-test-results-panel";

export function AdminResultsTabs({ initialRows }: { initialRows: AdminResultRow[] }) {
  const [tab, setTab] = useState<"exams" | "mock_tests">("exams");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <Button
          type="button"
          size="sm"
          variant={tab === "exams" ? "royal" : "outline"}
          onClick={() => setTab("exams")}
        >
          <ClipboardCheck className="h-4 w-4" /> Exam Results
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "mock_tests" ? "royal" : "outline"}
          onClick={() => setTab("mock_tests")}
        >
          <FileText className="h-4 w-4" /> Mock Test Results
        </Button>
      </div>

      {tab === "exams" ? (
        <AdminResultsTable initialRows={initialRows} />
      ) : (
        <MockTestResultsPanel />
      )}
    </div>
  );
}
