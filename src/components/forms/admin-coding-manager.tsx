"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Code2,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { UserAvatar } from "@/components/ui/user-avatar";
import { formatDateTime } from "@/lib/utils";
import type { CodingLanguage, DifficultyLevel } from "@/types/domain";

const ALL_LANGUAGES: CodingLanguage[] = ["python", "java", "c", "cpp", "javascript"];

export interface CodingTestCaseRow {
  id?: string;
  input_data: string;
  expected_output: string;
  is_hidden: boolean;
  weight: number;
  sort_order: number;
}

export interface AdminCodingPhaseRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  difficulty: DifficultyLevel;
  sort_order: number;
  is_enabled: boolean;
  is_published: boolean;
  created_at?: string;
}

export interface AdminCodingProblemRow {
  id: string;
  title: string;
  slug: string;
  description: string;
  input_format: string | null;
  output_format: string | null;
  constraints: string | null;
  sample_input: string | null;
  sample_output: string | null;
  explanation: string | null;
  difficulty: DifficultyLevel;
  total_marks: number;
  supported_languages: string[];
  tags: string[];
  is_published: boolean;
  is_enabled?: boolean;
  phase_id?: string | null;
  sort_order?: number;
  time_limit_seconds: number;
  memory_limit_kb: number;
  starter_code: Record<string, string>;
  coding_test_cases: CodingTestCaseRow[];
}

export interface AdminStudentCodingProgressRow {
  student_id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  status: string;
  solved_count: number;
  unsolved_count: number;
  total_problems: number;
  completion_percent: number;
  submission_count: number;
  current_streak: number;
  longest_streak: number;
  active_today: boolean;
  last_activity_date: string | null;
  active_days: string[];
}

interface StudentDetailResponse {
  student: { id: string; full_name: string; email: string; avatar_url: string | null; status: string };
  coding: {
    solvedCount: number;
    unsolvedCount: number;
    totalPublishedProblems: number;
    completionPercent: number;
    submissions: Array<{
      id: string;
      problem_id: string;
      language: string;
      verdict: string;
      passed_tests: number;
      total_tests: number;
      score_awarded: number;
      execution_time_ms: number | null;
      submitted_at: string;
      coding_problems: { title: string; difficulty: string } | null;
    }>;
  };
  streak: {
    currentStreak: number;
    longestStreak: number;
    computedCurrent: number;
    computedLongest: number;
    storedCurrent: number | null;
    storedLongest: number | null;
    activeToday: boolean;
    lastActivityDate: string | null;
  };
  activity: Array<{ type: string; timestamp: string; day: string }>;
}

const DEFAULT_STARTER: Record<CodingLanguage, string> = {
  python: "# Write your solution here\n",
  javascript: 'const fs = require("fs");\n// Write your solution here\n',
  java: "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    // Write your solution here\n  }\n}\n",
  c: "#include <stdio.h>\nint main() {\n  // Write your solution here\n  return 0;\n}\n",
  cpp: "#include <iostream>\nusing namespace std;\nint main() {\n  // Write your solution here\n  return 0;\n}\n",
};

export function AdminCodingManager({
  initialProblems,
  initialPhases,
  initialStudentProgress,
  migrationRequired,
  canAdmin,
  isSuperAdmin,
}: {
  initialProblems: AdminCodingProblemRow[];
  initialPhases: AdminCodingPhaseRow[];
  initialStudentProgress: AdminStudentCodingProgressRow[];
  migrationRequired: boolean;
  canAdmin: boolean;
  isSuperAdmin: boolean;
}) {
  const [activeTab, setActiveTab] = useState<"questions" | "phases" | "progress">("questions");

  const [problems, setProblems] = useState(initialProblems);
  const [phases, setPhases] = useState(initialPhases);
  const [progressRows, setProgressRows] = useState(initialStudentProgress);

  // Filters for Questions
  const [search, setSearch] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [phaseFilter, setPhaseFilter] = useState("all");

  // Filters for Progress & Streaks
  const [studentSearch, setStudentSearch] = useState("");
  const [activityDateFilter, setActivityDateFilter] = useState("");

  // Question Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Question Form Fields
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyLevel>("easy");
  const [totalMarks, setTotalMarks] = useState("25");
  const [timeLimit, setTimeLimit] = useState("2");
  const [memoryLimit, setMemoryLimit] = useState("131072");
  const [phaseId, setPhaseId] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [languages, setLanguages] = useState<CodingLanguage[]>([...ALL_LANGUAGES]);
  const [inputFormat, setInputFormat] = useState("");
  const [outputFormat, setOutputFormat] = useState("");
  const [constraints, setConstraints] = useState("");
  const [sampleInput, setSampleInput] = useState("");
  const [sampleOutput, setSampleOutput] = useState("");
  const [explanation, setExplanation] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [starterCode, setStarterCode] = useState<Record<string, string>>({ ...DEFAULT_STARTER });
  const [starterLang, setStarterLang] = useState<CodingLanguage>("python");
  const [isPublished, setIsPublished] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [testCases, setTestCases] = useState<CodingTestCaseRow[]>([
    { input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 },
  ]);

  // Phase Modal State
  const [phaseModalOpen, setPhaseModalOpen] = useState(false);
  const [editingPhaseId, setEditingPhaseId] = useState<string | null>(null);
  const [pName, setPName] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pDiff, setPDiff] = useState<DifficultyLevel>("easy");
  const [pOrder, setPOrder] = useState("1");
  const [pEnabled, setPEnabled] = useState(true);
  const [pPublished, setPPublished] = useState(true);
  const [savingPhase, setSavingPhase] = useState(false);

  // Student Detail / Progress & Streak Modal State
  const [detailLoading, setDetailLoading] = useState(false);
  const [studentDetail, setStudentDetail] = useState<StudentDetailResponse | null>(null);
  const [detailDateFilter, setDetailDateFilter] = useState("");
  const [streakCurInput, setStreakCurInput] = useState("0");
  const [streakLongInput, setStreakLongInput] = useState("0");
  const [streakReason, setStreakReason] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  const phaseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const ph of phases) map.set(ph.id, ph.name);
    return map;
  }, [phases]);

  // ---------------------------------------------------------------------------
  // Question CRUD Handlers
  // ---------------------------------------------------------------------------
  const openCreateModal = (preselectedPhaseId = "") => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setDifficulty("easy");
    setTotalMarks("25");
    setTimeLimit("2");
    setMemoryLimit("131072");
    setPhaseId(preselectedPhaseId);
    setSortOrder(String(problems.length + 1));
    setLanguages([...ALL_LANGUAGES]);
    setInputFormat("");
    setOutputFormat("");
    setConstraints("");
    setSampleInput("");
    setSampleOutput("");
    setExplanation("");
    setTagsInput("");
    setStarterCode({ ...DEFAULT_STARTER });
    setStarterLang("python");
    setIsPublished(false);
    setIsEnabled(true);
    setTestCases([
      { input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (problem: AdminCodingProblemRow) => {
    setEditingId(problem.id);
    setTitle(problem.title);
    setDescription(problem.description);
    setDifficulty(problem.difficulty);
    setTotalMarks(String(problem.total_marks));
    setTimeLimit(String(problem.time_limit_seconds ?? 2));
    setMemoryLimit(String(problem.memory_limit_kb ?? 131072));
    setPhaseId(problem.phase_id ?? "");
    setSortOrder(String(problem.sort_order ?? 1));
    setLanguages(
      problem.supported_languages.length > 0
        ? (problem.supported_languages.filter((l): l is CodingLanguage =>
            ALL_LANGUAGES.includes(l as CodingLanguage),
          ) as CodingLanguage[])
        : [...ALL_LANGUAGES],
    );
    setInputFormat(problem.input_format ?? "");
    setOutputFormat(problem.output_format ?? "");
    setConstraints(problem.constraints ?? "");
    setSampleInput(problem.sample_input ?? "");
    setSampleOutput(problem.sample_output ?? "");
    setExplanation(problem.explanation ?? "");
    setTagsInput((problem.tags ?? []).join(", "));
    setStarterCode({ ...DEFAULT_STARTER, ...(problem.starter_code ?? {}) });
    setStarterLang("python");
    setIsPublished(problem.is_published);
    setIsEnabled(problem.is_enabled !== false);
    const existingCases = [...(problem.coding_test_cases ?? [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
    );
    setTestCases(
      existingCases.length > 0
        ? existingCases.map((tc, i) => ({
            id: tc.id,
            input_data: tc.input_data ?? "",
            expected_output: tc.expected_output ?? "",
            is_hidden: Boolean(tc.is_hidden),
            weight: Number(tc.weight) || 1,
            sort_order: tc.sort_order ?? i + 1,
          }))
        : [{ input_data: "", expected_output: "", is_hidden: false, weight: 1, sort_order: 1 }],
    );
    setModalOpen(true);
  };

  const toggleLanguage = (lang: CodingLanguage) => {
    setLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang],
    );
  };

  const addTestCase = (isHidden: boolean) => {
    setTestCases((prev) => [
      ...prev,
      {
        input_data: "",
        expected_output: "",
        is_hidden: isHidden,
        weight: isHidden ? 2 : 1,
        sort_order: prev.length + 1,
      },
    ]);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast.error("Title and description are required");
      return;
    }
    if (languages.length === 0) {
      toast.error("Select at least one programming language");
      return;
    }
    const cleanedCases = testCases.filter((tc) => tc.expected_output.trim().length > 0);
    if (cleanedCases.length === 0) {
      toast.error("Add at least one test case with an expected output");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        input_format: inputFormat.trim() || null,
        output_format: outputFormat.trim() || null,
        constraints: constraints.trim() || null,
        sample_input: sampleInput.trim() || null,
        sample_output: sampleOutput.trim() || null,
        explanation: explanation.trim() || null,
        difficulty,
        total_marks: Math.max(1, Number(totalMarks) || 25),
        time_limit_seconds: Math.min(10, Math.max(0.5, Number(timeLimit) || 2)),
        memory_limit_kb: Math.min(524288, Math.max(16384, Math.round(Number(memoryLimit) || 131072))),
        supported_languages: languages,
        starter_code: starterCode,
        tags: tagsInput.split(",").map((t) => t.trim()).filter(Boolean),
        is_published: isPublished,
        is_enabled: isEnabled,
        phase_id: phaseId || null,
        sort_order: Math.max(0, Number(sortOrder) || 0),
        test_cases: cleanedCases.map((tc, i) => ({
          ...(tc.id ? { id: tc.id } : {}),
          input_data: tc.input_data,
          expected_output: tc.expected_output,
          is_hidden: tc.is_hidden,
          weight: Math.max(0.5, Number(tc.weight) || 1),
          sort_order: i + 1,
        })),
      };

      const res = await fetch(
        editingId ? `/api/admin/coding/problems/${editingId}` : "/api/admin/coding/problems",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save coding question");
        return;
      }

      const saved = data.problem as AdminCodingProblemRow;
      if (editingId) {
        setProblems((prev) =>
          prev
            .map((p) => (p.id === editingId ? { ...saved, is_enabled: saved.is_enabled !== false } : p))
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
        );
        toast.success("Coding question updated & audit logged");
      } else {
        setProblems((prev) =>
          [{ ...saved, is_enabled: saved.is_enabled !== false }, ...prev].sort(
            (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
          ),
        );
        toast.success("Coding question created & audit logged");
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const patchQuestionQuick = async (
    problem: AdminCodingProblemRow,
    patch: Record<string, unknown>,
    successMsg: string,
  ) => {
    setBusyId(problem.id);
    try {
      const res = await fetch(`/api/admin/coding/problems/${problem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Update failed");
        return;
      }
      setProblems((prev) =>
        prev
          .map((p) => (p.id === problem.id ? { ...p, ...patch } : p))
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
      );
      toast.success(successMsg);
    } finally {
      setBusyId(null);
    }
  };

  const moveQuestionOrder = async (problem: AdminCodingProblemRow, delta: -1 | 1) => {
    const idx = filteredQuestions.findIndex((p) => p.id === problem.id);
    const target = filteredQuestions[idx + delta];
    if (!target) return;
    const orderA = target.sort_order ?? idx + delta + 1;
    const orderB = problem.sort_order ?? idx + 1;
    setBusyId(problem.id);
    try {
      const [r1, r2] = await Promise.all([
        fetch(`/api/admin/coding/problems/${problem.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sort_order: orderA === orderB ? orderB + delta : orderA }),
        }),
        fetch(`/api/admin/coding/problems/${target.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sort_order: orderB }),
        }),
      ]);
      if (!r1.ok || !r2.ok) {
        const d1 = await r1.json().catch(() => ({}));
        toast.error(d1.error || "Could not reorder question");
        return;
      }
      const nextOrderA = orderA === orderB ? orderB + delta : orderA;
      setProblems((prev) =>
        prev
          .map((p) => {
            if (p.id === problem.id) return { ...p, sort_order: nextOrderA };
            if (p.id === target.id) return { ...p, sort_order: orderB };
            return p;
          })
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
      );
      toast.success("Question order updated");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteQuestion = async (problem: AdminCodingProblemRow, permanent = false) => {
    const msg = permanent
      ? `PERMANENTLY DELETE "${problem.title}" and all student submissions for it? This cannot be undone.`
      : `Remove "${problem.title}" from students? (Soft delete preserves historical student submissions.)`;
    if (!window.confirm(msg)) return;
    setBusyId(problem.id);
    try {
      const res = await fetch(
        `/api/admin/coding/problems/${problem.id}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Delete failed");
        return;
      }
      if (data.mode === "unpublished_preserved") {
        setProblems((prev) =>
          prev.map((p) => (p.id === problem.id ? { ...p, is_published: false } : p)),
        );
        toast.success("Question unpublished (submissions preserved)");
      } else {
        setProblems((prev) => prev.filter((p) => p.id !== problem.id));
        toast.success(permanent ? "Coding question permanently deleted" : "Coding question deleted safely");
      }
    } finally {
      setBusyId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Phase CRUD Handlers
  // ---------------------------------------------------------------------------
  const openCreatePhase = () => {
    setEditingPhaseId(null);
    setPName("");
    setPDesc("");
    setPDiff("easy");
    setPOrder(String(phases.length + 1));
    setPEnabled(true);
    setPPublished(true);
    setPhaseModalOpen(true);
  };

  const openEditPhase = (ph: AdminCodingPhaseRow) => {
    setEditingPhaseId(ph.id);
    setPName(ph.name);
    setPDesc(ph.description ?? "");
    setPDiff(ph.difficulty);
    setPOrder(String(ph.sort_order));
    setPEnabled(ph.is_enabled);
    setPPublished(ph.is_published);
    setPhaseModalOpen(true);
  };

  const handleSavePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) {
      toast.error("Phase name is required");
      return;
    }
    setSavingPhase(true);
    try {
      const res = await fetch(
        editingPhaseId ? `/api/admin/coding/phases/${editingPhaseId}` : "/api/admin/coding/phases",
        {
          method: editingPhaseId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: pName.trim(),
            description: pDesc.trim() || null,
            difficulty: pDiff,
            sortOrder: Math.max(0, Number(pOrder) || 0),
            isEnabled: pEnabled,
            isPublished: pPublished,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save phase");
        return;
      }
      const saved = data.phase as AdminCodingPhaseRow;
      if (editingPhaseId) {
        setPhases((prev) =>
          prev.map((ph) => (ph.id === editingPhaseId ? saved : ph)).sort((a, b) => a.sort_order - b.sort_order),
        );
        toast.success("Phase updated");
      } else {
        setPhases((prev) => [...prev, saved].sort((a, b) => a.sort_order - b.sort_order));
        toast.success("Phase created");
      }
      setPhaseModalOpen(false);
    } finally {
      setSavingPhase(false);
    }
  };

  const patchPhaseQuick = async (ph: AdminCodingPhaseRow, patch: Record<string, unknown>, msg: string) => {
    setBusyId(ph.id);
    try {
      const res = await fetch(`/api/admin/coding/phases/${ph.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update phase");
        return;
      }
      setPhases((prev) =>
        prev.map((row) => (row.id === ph.id ? (data.phase as AdminCodingPhaseRow) : row)).sort((a, b) => a.sort_order - b.sort_order),
      );
      toast.success(msg);
    } finally {
      setBusyId(null);
    }
  };

  const movePhaseOrder = async (ph: AdminCodingPhaseRow, delta: -1 | 1) => {
    const idx = phases.findIndex((row) => row.id === ph.id);
    const target = phases[idx + delta];
    if (!target) return;
    const orderA = target.sort_order === ph.sort_order ? ph.sort_order + delta : target.sort_order;
    const orderB = ph.sort_order;
    setBusyId(ph.id);
    try {
      await Promise.all([
        fetch(`/api/admin/coding/phases/${ph.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sortOrder: orderA }),
        }),
        fetch(`/api/admin/coding/phases/${target.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sortOrder: orderB }),
        }),
      ]);
      setPhases((prev) =>
        prev
          .map((row) => {
            if (row.id === ph.id) return { ...row, sort_order: orderA };
            if (row.id === target.id) return { ...row, sort_order: orderB };
            return row;
          })
          .sort((a, b) => a.sort_order - b.sort_order),
      );
      toast.success("Phase order updated");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePhase = async (ph: AdminCodingPhaseRow) => {
    const linkedCount = problems.filter((p) => p.phase_id === ph.id).length;
    if (
      !window.confirm(
        `Delete phase "${ph.name}"? ${linkedCount} linked question(s) will be safely unassigned (not deleted).`,
      )
    ) {
      return;
    }
    setBusyId(ph.id);
    try {
      const res = await fetch(`/api/admin/coding/phases/${ph.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete phase");
        return;
      }
      setPhases((prev) => prev.filter((row) => row.id !== ph.id));
      setProblems((prev) => prev.map((p) => (p.phase_id === ph.id ? { ...p, phase_id: null } : p)));
      toast.success("Phase deleted; linked questions preserved");
    } finally {
      setBusyId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Student Progress & Streak Handlers
  // ---------------------------------------------------------------------------
  const openStudentDetail = async (studentId: string, date = "") => {
    setDetailLoading(true);
    setDetailDateFilter(date);
    setResetReason("");
    setStreakReason("");
    try {
      const q = new URLSearchParams({ studentId });
      if (date) q.set("date", date);
      const res = await fetch(`/api/admin/coding/progress?${q.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to load student progress");
        return;
      }
      const detail = data as StudentDetailResponse;
      setStudentDetail(detail);
      setStreakCurInput(String(detail.streak.currentStreak));
      setStreakLongInput(String(detail.streak.longestStreak));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleResetProgress = async () => {
    if (!studentDetail) return;
    if (resetReason.trim().length < 3) {
      toast.error("Please enter a short audit reason (min 3 characters).");
      return;
    }
    if (
      !window.confirm(
        `RESET ALL coding submissions for ${studentDetail.student.full_name}? This cannot be undone and will be audit logged.`,
      )
    ) {
      return;
    }
    setActionBusy(true);
    try {
      const res = await fetch("/api/admin/coding/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_coding_progress",
          studentId: studentDetail.student.id,
          reason: resetReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Reset failed");
        return;
      }
      setProgressRows((prev) =>
        prev.map((row) =>
          row.student_id === studentDetail.student.id
            ? {
                ...row,
                solved_count: 0,
                unsolved_count: row.total_problems,
                completion_percent: 0,
                submission_count: 0,
              }
            : row,
        ),
      );
      toast.success(`Reset complete (${data.deletedSubmissions} submissions removed & audit logged)`);
      setResetReason("");
      await openStudentDetail(studentDetail.student.id, detailDateFilter);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdjustStreak = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentDetail) return;
    if (streakReason.trim().length < 3) {
      toast.error("Audit reason is required to adjust a student streak.");
      return;
    }
    setActionBusy(true);
    try {
      const cur = Math.max(0, Math.round(Number(streakCurInput) || 0));
      const lng = Math.max(cur, Math.round(Number(streakLongInput) || 0));
      const res = await fetch("/api/admin/coding/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "adjust_streak",
          studentId: studentDetail.student.id,
          currentStreak: cur,
          longestStreak: lng,
          reason: streakReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to adjust streak");
        return;
      }
      setProgressRows((prev) =>
        prev.map((row) =>
          row.student_id === studentDetail.student.id
            ? { ...row, current_streak: cur, longest_streak: lng }
            : row,
        ),
      );
      setStreakReason("");
      toast.success("Streak adjusted & recorded in audit log");
      await openStudentDetail(studentDetail.student.id, detailDateFilter);
    } finally {
      setActionBusy(false);
    }
  };

  // Filtered lists
  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problems.filter((p) => {
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.tags ?? []).some((t) => t.toLowerCase().includes(q));
      const matchesDiff = difficultyFilter === "all" || p.difficulty === difficultyFilter;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "published" && p.is_published) ||
        (statusFilter === "draft" && !p.is_published) ||
        (statusFilter === "disabled" && p.is_enabled === false);
      const matchesPhase =
        phaseFilter === "all" ||
        (phaseFilter === "unassigned" && !p.phase_id) ||
        p.phase_id === phaseFilter;
      return matchesSearch && matchesDiff && matchesStatus && matchesPhase;
    });
  }, [problems, search, difficultyFilter, statusFilter, phaseFilter]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return progressRows.filter((row) => {
      const matchesSearch =
        !q ||
        row.full_name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q);
      const matchesDate =
        !activityDateFilter || row.active_days.includes(activityDateFilter);
      return matchesSearch && matchesDate;
    });
  }, [progressRows, studentSearch, activityDateFilter]);

  return (
    <div className="space-y-5">
      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <div className="font-semibold">Database upgrade required for Phases &amp; Enable/Disable</div>
            <p className="text-muted-foreground">
              Run <code className="rounded bg-background/70 px-1 py-0.5">supabase/migrations/0011_coding_phases_and_assignment_security.sql</code> in Supabase SQL Editor to activate unlimited Coding Phases, question ordering, enable/disable toggles, and assignment password protection. All existing questions, progress, and streaks work right now.
            </p>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <Button
          type="button"
          variant={activeTab === "questions" ? "royal" : "outline"}
          size="sm"
          onClick={() => setActiveTab("questions")}
        >
          <Code2 className="h-4 w-4" /> Coding Questions ({problems.length})
        </Button>
        <Button
          type="button"
          variant={activeTab === "phases" ? "royal" : "outline"}
          size="sm"
          onClick={() => setActiveTab("phases")}
        >
          <Layers className="h-4 w-4" /> Coding Phases ({phases.length})
        </Button>
        <Button
          type="button"
          variant={activeTab === "progress" ? "royal" : "outline"}
          size="sm"
          onClick={() => setActiveTab("progress")}
        >
          <Users className="h-4 w-4" /> Progress &amp; Streaks ({progressRows.length})
        </Button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: CODING QUESTIONS                                                */}
      {/* ===================================================================== */}
      {activeTab === "questions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="w-52 pl-9"
                  placeholder="Search questions or tags..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
                value={phaseFilter}
                onChange={(e) => setPhaseFilter(e.target.value)}
              >
                <option value="all">All phases</option>
                <option value="unassigned">Unassigned</option>
                {phases.map((ph) => (
                  <option key={ph.id} value={ph.id}>{ph.name}</option>
                ))}
              </select>
              <select
                className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
              >
                <option value="all">All difficulties</option>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <select
                className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>

            <Button type="button" variant="royal" size="sm" onClick={() => openCreateModal()}>
              <Plus className="h-4 w-4" /> Add Coding Challenge
            </Button>
          </div>

          {filteredQuestions.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No coding challenges match your filters.
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredQuestions.map((p, idx) => {
                const publicCount = p.coding_test_cases.filter((t) => !t.is_hidden).length;
                const hiddenCount = p.coding_test_cases.filter((t) => t.is_hidden).length;
                const phaseLabel = p.phase_id ? phaseNameMap.get(p.phase_id) : null;
                return (
                  <Card key={p.id} className={p.is_enabled === false ? "opacity-75" : ""}>
                    <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
                      <div className="min-w-0 space-y-1.5">
                        <CardTitle className="break-words text-base">{p.title}</CardTitle>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge
                            variant={
                              p.difficulty === "hard"
                                ? "destructive"
                                : p.difficulty === "medium"
                                  ? "warning"
                                  : "success"
                            }
                            className="capitalize"
                          >
                            {p.difficulty}
                          </Badge>
                          <Badge variant={p.is_published ? "success" : "warning"}>
                            {p.is_published ? "Published" : "Draft"}
                          </Badge>
                          {p.is_enabled === false && <Badge variant="destructive">Disabled</Badge>}
                          {phaseLabel && <Badge variant="secondary">{phaseLabel}</Badge>}
                          <Badge variant="outline" className="tabular-nums">#{p.sort_order ?? idx + 1}</Badge>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Move up"
                          disabled={busyId === p.id || idx === 0}
                          onClick={() => void moveQuestionOrder(p, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Move down"
                          disabled={busyId === p.id || idx === filteredQuestions.length - 1}
                          onClick={() => void moveQuestionOrder(p, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Edit all fields"
                          onClick={() => openEditModal(p)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title={p.is_enabled === false ? "Enable question" : "Disable question"}
                          disabled={busyId === p.id}
                          onClick={() =>
                            void patchQuestionQuick(
                              p,
                              { is_enabled: p.is_enabled === false },
                              p.is_enabled === false ? "Question enabled" : "Question disabled",
                            )
                          }
                        >
                          <Power
                            className={`h-3.5 w-3.5 ${p.is_enabled === false ? "text-muted-foreground" : "text-emerald-500"}`}
                          />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title={p.is_published ? "Unpublish" : "Publish"}
                          disabled={busyId === p.id}
                          onClick={() =>
                            void patchQuestionQuick(
                              p,
                              { is_published: !p.is_published },
                              p.is_published ? "Moved to draft" : "Published for students",
                            )
                          }
                        >
                          {p.is_published ? (
                            <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          title="Delete (safe soft delete)"
                          disabled={busyId === p.id}
                          onClick={() => void handleDeleteQuestion(p, false)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-xs text-muted-foreground">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Marks: <strong className="text-foreground">{p.total_marks}</strong> &middot;{" "}
                          {publicCount} public / {hiddenCount} hidden cases &middot; {p.time_limit_seconds}s
                        </span>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            className="text-[10px] font-medium text-destructive hover:underline"
                            onClick={() => void handleDeleteQuestion(p, true)}
                          >
                            Purge
                          </button>
                        )}
                      </div>
                      {phases.length > 0 && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px]">Phase:</span>
                          <select
                            className="h-7 flex-1 rounded border border-input bg-surface px-2 text-[11px] text-foreground"
                            value={p.phase_id ?? ""}
                            disabled={busyId === p.id}
                            onChange={(e) =>
                              void patchQuestionQuick(
                                p,
                                { phase_id: e.target.value || null },
                                "Question moved to phase",
                              )
                            }
                          >
                            <option value="">Unassigned</option>
                            {phases.map((ph) => (
                              <option key={ph.id} value={ph.id}>{ph.name}</option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {p.supported_languages.map((lang) => (
                          <Badge key={lang} variant="outline" className="text-[10px] uppercase">
                            {lang}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: CODING PHASES (UNLIMITED CRUD)                                 */}
      {/* ===================================================================== */}
      {activeTab === "phases" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Create unlimited coding phases, control ordering, toggle enable/publish states, and manage questions inside each phase.
            </p>
            <Button type="button" variant="royal" size="sm" onClick={openCreatePhase} disabled={migrationRequired}>
              <Plus className="h-4 w-4" /> Add Coding Phase
            </Button>
          </div>

          {phases.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {migrationRequired
                ? "Run migration 0011_coding_phases_and_assignment_security.sql in Supabase SQL Editor to enable Coding Phases."
                : 'No coding phases yet. Click "Add Coding Phase" to organize questions into structured tracks.'}
            </Card>
          ) : (
            <div className="space-y-3">
              {phases.map((ph, idx) => {
                const count = problems.filter((p) => p.phase_id === ph.id).length;
                return (
                  <Card key={ph.id} className={!ph.is_enabled ? "opacity-75" : ""}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="tabular-nums">Order #{ph.sort_order}</Badge>
                          <span className="font-heading text-base font-semibold text-foreground">{ph.name}</span>
                          <Badge
                            variant={ph.difficulty === "hard" ? "destructive" : ph.difficulty === "medium" ? "warning" : "success"}
                            className="capitalize"
                          >
                            {ph.difficulty}
                          </Badge>
                          <Badge variant={ph.is_published ? "success" : "warning"}>
                            {ph.is_published ? "Published" : "Draft"}
                          </Badge>
                          {!ph.is_enabled && <Badge variant="destructive">Disabled</Badge>}
                        </div>
                        {ph.description && (
                          <p className="text-xs text-muted-foreground">{ph.description}</p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          <strong className="text-foreground">{count}</strong> question(s) assigned
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPhaseFilter(ph.id);
                            setActiveTab("questions");
                          }}
                        >
                          Manage Questions
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openCreateModal(ph.id)}
                        >
                          <Plus className="h-3.5 w-3.5" /> Question
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          disabled={busyId === ph.id || idx === 0}
                          title="Move up"
                          onClick={() => void movePhaseOrder(ph, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          disabled={busyId === ph.id || idx === phases.length - 1}
                          title="Move down"
                          onClick={() => void movePhaseOrder(ph, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Edit phase"
                          onClick={() => openEditPhase(ph)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title={ph.is_enabled ? "Disable phase" : "Enable phase"}
                          disabled={busyId === ph.id}
                          onClick={() =>
                            void patchPhaseQuick(
                              ph,
                              { isEnabled: !ph.is_enabled },
                              ph.is_enabled ? "Phase disabled" : "Phase enabled",
                            )
                          }
                        >
                          <Power className={`h-3.5 w-3.5 ${ph.is_enabled ? "text-emerald-500" : "text-muted-foreground"}`} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title={ph.is_published ? "Unpublish phase" : "Publish phase"}
                          disabled={busyId === ph.id}
                          onClick={() =>
                            void patchPhaseQuick(
                              ph,
                              { isPublished: !ph.is_published },
                              ph.is_published ? "Phase unpublished" : "Phase published",
                            )
                          }
                        >
                          {ph.is_published ? (
                            <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          )}
                        </Button>
                        {canAdmin && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Delete phase"
                            disabled={busyId === ph.id}
                            onClick={() => void handleDeletePhase(ph)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: STUDENT PROGRESS & DAILY STREAKS                               */}
      {/* ===================================================================== */}
      {activeTab === "progress" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="w-60 pl-9"
                placeholder="Search student name or email..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <Label htmlFor="streak-date-filter" className="text-muted-foreground">
                Active on date (IST):
              </Label>
              <Input
                id="streak-date-filter"
                type="date"
                className="h-9 w-40 text-xs"
                value={activityDateFilter}
                onChange={(e) => setActivityDateFilter(e.target.value)}
              />
              {activityDateFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActivityDateFilter("")}
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-3 py-3">Solved / Unsolved</th>
                    <th className="px-3 py-3">Completion</th>
                    <th className="px-3 py-3">Current Streak</th>
                    <th className="px-3 py-3">Longest</th>
                    <th className="px-3 py-3">Submissions</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-muted-foreground">
                        No students matched your search or date filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((row) => (
                      <tr key={row.student_id} className="hover:bg-elevated/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar src={row.avatar_url} name={row.full_name} size="sm" />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground">{row.full_name}</div>
                              <div className="truncate text-xs text-muted-foreground">{row.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {row.solved_count} solved
                          </span>
                          {" · "}
                          <span className="text-muted-foreground">{row.unsolved_count} left</span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex w-28 items-center gap-2">
                            <Progress value={row.completion_percent} className="h-1.5 flex-1" />
                            <span className="text-xs font-semibold tabular-nums">
                              {row.completion_percent}%
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums">
                            <Flame className={`h-3.5 w-3.5 ${row.active_today ? "text-amber-500" : "text-muted-foreground"}`} />
                            {row.current_streak}d
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums text-muted-foreground">
                          {row.longest_streak}d
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums">
                          {row.submission_count}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void openStudentDetail(row.student_id, activityDateFilter)}
                          >
                            <Eye className="h-3.5 w-3.5" /> Inspect
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT CODING QUESTION                                  */}
      {/* ===================================================================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[92vh] w-full max-w-3xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>
                {editingId ? "Edit Coding Challenge" : "Add Coding Challenge"}
              </CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSaveQuestion} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Title *</Label>
                    <Input required value={title} onChange={(e) => setTitle(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Difficulty</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-sm text-foreground"
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Marks</Label>
                    <Input type="number" min={1} value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Coding Phase</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-foreground"
                      value={phaseId}
                      onChange={(e) => setPhaseId(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {phases.map((ph) => (
                        <option key={ph.id} value={ph.id}>{ph.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Order</Label>
                    <Input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Time Limit (s)</Label>
                    <Input type="number" min={0.5} max={10} step={0.5} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Memory Limit (KB)</Label>
                    <Input type="number" min={16384} max={524288} step={1024} value={memoryLimit} onChange={(e) => setMemoryLimit(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Tags (comma-separated)</Label>
                    <Input value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="arrays, loops, strings" />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Problem Description *</Label>
                  <Textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Input Format</Label>
                    <Textarea rows={2} value={inputFormat} onChange={(e) => setInputFormat(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Output Format</Label>
                    <Textarea rows={2} value={outputFormat} onChange={(e) => setOutputFormat(e.target.value)} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Constraints</Label>
                    <Input value={constraints} onChange={(e) => setConstraints(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Explanation</Label>
                    <Input value={explanation} onChange={(e) => setExplanation(e.target.value)} />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Sample Input</Label>
                    <Textarea className="font-mono text-xs" rows={2} value={sampleInput} onChange={(e) => setSampleInput(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Sample Output</Label>
                    <Textarea className="font-mono text-xs" rows={2} value={sampleOutput} onChange={(e) => setSampleOutput(e.target.value)} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Supported Languages *</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border border-border p-3 text-xs">
                    {ALL_LANGUAGES.map((lang) => (
                      <label key={lang} className="flex cursor-pointer items-center gap-1.5 uppercase">
                        <input type="checkbox" checked={languages.includes(lang)} onChange={() => toggleLanguage(lang)} />
                        {lang}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="text-xs font-semibold">Starter Code</Label>
                    <select
                      className="h-7 rounded border border-input bg-surface px-2 text-xs uppercase"
                      value={starterLang}
                      onChange={(e) => setStarterLang(e.target.value as CodingLanguage)}
                    >
                      {ALL_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>{lang}</option>
                      ))}
                    </select>
                  </div>
                  <Textarea
                    className="font-mono text-xs"
                    rows={4}
                    value={starterCode[starterLang] ?? ""}
                    onChange={(e) => setStarterCode((prev) => ({ ...prev, [starterLang]: e.target.value }))}
                  />
                </div>

                <div className="space-y-2.5 rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">Test Cases ({testCases.length})</span>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => addTestCase(false)}>
                        <Plus className="h-3.5 w-3.5" /> Public Case
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={() => addTestCase(true)}>
                        <Plus className="h-3.5 w-3.5" /> Hidden Case
                      </Button>
                    </div>
                  </div>
                  {testCases.map((tc, idx) => (
                    <div key={tc.id ?? `new-${idx}`} className="space-y-2 rounded-md border border-border bg-elevated/30 p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Badge variant={tc.is_hidden ? "warning" : "success"}>
                            {tc.is_hidden ? "Hidden (server-only)" : "Public sample"}
                          </Badge>
                          <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            Weight:
                            <input
                              type="number"
                              min={0.5}
                              step={0.5}
                              className="w-14 rounded border border-input bg-surface px-1.5 py-0.5 text-foreground"
                              value={tc.weight}
                              onChange={(e) =>
                                setTestCases((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, weight: Number(e.target.value) || 1 } : row)),
                                )
                              }
                            />
                          </label>
                        </div>
                        {testCases.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => setTestCases((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Textarea
                          className="min-h-[60px] font-mono text-xs"
                          placeholder="stdin input..."
                          value={tc.input_data}
                          onChange={(e) =>
                            setTestCases((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, input_data: e.target.value } : row)),
                            )
                          }
                        />
                        <Textarea
                          className="min-h-[60px] font-mono text-xs"
                          placeholder="expected stdout *"
                          value={tc.expected_output}
                          onChange={(e) =>
                            setTestCases((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, expected_output: e.target.value } : row)),
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-5 text-xs font-medium">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
                    Published (visible to students)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={isEnabled} onChange={(e) => setIsEnabled(e.target.checked)} />
                    Enabled
                  </label>
                </div>

                <div className="flex justify-end gap-2 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editingId ? "Save Changes" : "Create Challenge"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: CREATE / EDIT CODING PHASE                                     */}
      {/* ===================================================================== */}
      {phaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <CardTitle>{editingPhaseId ? "Edit Coding Phase" : "Add Coding Phase"}</CardTitle>
              <Button type="button" variant="ghost" size="icon" onClick={() => setPhaseModalOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleSavePhase} className="space-y-3">
                <div>
                  <Label className="text-xs">Phase Name *</Label>
                  <Input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Phase 1: Python Basics" />
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Textarea rows={3} value={pDesc} onChange={(e) => setPDesc(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Difficulty</Label>
                    <select
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-sm text-foreground"
                      value={pDiff}
                      onChange={(e) => setPDiff(e.target.value as DifficultyLevel)}
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Order</Label>
                    <Input type="number" min={0} value={pOrder} onChange={(e) => setPOrder(e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 pt-1 text-xs font-medium">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={pPublished} onChange={(e) => setPPublished(e.target.checked)} />
                    Published
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={pEnabled} onChange={(e) => setPEnabled(e.target.checked)} />
                    Enabled
                  </label>
                </div>
                <div className="flex justify-end gap-2 border-t border-border pt-4">
                  <Button type="button" variant="outline" onClick={() => setPhaseModalOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="royal" disabled={savingPhase}>
                    {savingPhase && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editingPhaseId ? "Save Phase" : "Create Phase"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: STUDENT PROGRESS, SUBMISSIONS & STREAK INSPECTION              */}
      {/* ===================================================================== */}
      {(detailLoading || studentDetail) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="custom-scrollbar max-h-[90vh] w-full max-w-3xl overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div>
                <CardTitle>{studentDetail?.student.full_name ?? "Loading student..."}</CardTitle>
                <CardDescription>{studentDetail?.student.email}</CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setStudentDetail(null);
                  setDetailLoading(false);
                }}
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              {detailLoading || !studentDetail ? (
                <div className="flex items-center justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-border p-3 text-xs">
                      <div className="text-muted-foreground">Solved</div>
                      <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                        {studentDetail.coding.solvedCount}/{studentDetail.coding.totalPublishedProblems}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border p-3 text-xs">
                      <div className="text-muted-foreground">Completion</div>
                      <div className="mt-0.5 text-lg font-bold">{studentDetail.coding.completionPercent}%</div>
                    </div>
                    <div className="rounded-lg border border-border p-3 text-xs">
                      <div className="text-muted-foreground">Current Streak</div>
                      <div className="mt-0.5 flex items-center gap-1 text-lg font-bold">
                        <Flame className="h-4 w-4 text-amber-500" /> {studentDetail.streak.currentStreak}d
                      </div>
                    </div>
                    <div className="rounded-lg border border-border p-3 text-xs">
                      <div className="text-muted-foreground">Longest Streak</div>
                      <div className="mt-0.5 text-lg font-bold">{studentDetail.streak.longestStreak}d</div>
                    </div>
                  </div>

                  {/* Coding Submission History */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Coding Submission History ({studentDetail.coding.submissions.length})
                    </h4>
                    <div className="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {studentDetail.coding.submissions.length === 0 ? (
                        <p className="p-4 text-center text-xs text-muted-foreground">No coding submissions yet.</p>
                      ) : (
                        studentDetail.coding.submissions.map((s) => (
                          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                            <div className="min-w-0">
                              <div className="font-medium text-foreground">
                                {s.coding_problems?.title ?? "Problem"}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {s.language.toUpperCase()} &middot; {s.passed_tests}/{s.total_tests} tests &middot; {formatDateTime(s.submitted_at)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="tabular-nums font-medium">{s.score_awarded} pts</span>
                              <Badge variant={s.verdict === "accepted" ? "success" : "destructive"}>
                                {s.verdict.replace(/_/g, " ")}
                              </Badge>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Daily Activity History with Date Filter */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Daily Activity History ({studentDetail.activity.length})
                      </h4>
                      <div className="flex items-center gap-2">
                        <Input
                          type="date"
                          className="h-8 w-36 text-xs"
                          value={detailDateFilter}
                          onChange={(e) => {
                            const val = e.target.value;
                            void openStudentDetail(studentDetail.student.id, val);
                          }}
                        />
                        {detailDateFilter && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void openStudentDetail(studentDetail.student.id, "")}
                          >
                            All
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                      {studentDetail.activity.length === 0 ? (
                        <p className="p-4 text-center text-xs text-muted-foreground">No activity recorded for this filter.</p>
                      ) : (
                        studentDetail.activity.map((act, i) => (
                          <div key={`${act.timestamp}-${i}`} className="flex items-center justify-between px-3 py-2 text-xs">
                            <span className="font-medium text-foreground">{act.type}</span>
                            <span className="text-muted-foreground">{formatDateTime(act.timestamp)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Admin Controls: Audited Streak Adjustment & Reset Progress */}
                  {canAdmin && (
                    <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                      <form onSubmit={handleAdjustStreak} className="space-y-2 rounded-lg border border-border p-3">
                        <div className="text-xs font-semibold text-foreground">
                          Manual Streak Adjustment (Audit Logged)
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label className="text-[11px]">Current (d)</Label>
                            <Input
                              type="number"
                              min={0}
                              className="h-8 text-xs"
                              value={streakCurInput}
                              onChange={(e) => setStreakCurInput(e.target.value)}
                            />
                          </div>
                          <div>
                            <Label className="text-[11px]">Longest (d)</Label>
                            <Input
                              type="number"
                              min={0}
                              className="h-8 text-xs"
                              value={streakLongInput}
                              onChange={(e) => setStreakLongInput(e.target.value)}
                            />
                          </div>
                        </div>
                        <Input
                          required
                          className="h-8 text-xs"
                          placeholder="Reason for adjustment *"
                          value={streakReason}
                          onChange={(e) => setStreakReason(e.target.value)}
                        />
                        <Button type="submit" size="sm" variant="outline" disabled={actionBusy}>
                          Save Streak Adjustment
                        </Button>
                      </form>

                      <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/[0.04] p-3">
                        <div className="text-xs font-semibold text-destructive">
                          Reset Coding Progress
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Deletes this student&apos;s coding submissions only. Other students and records are never affected.
                        </p>
                        <Input
                          className="h-8 text-xs"
                          placeholder="Audit reason required *"
                          value={resetReason}
                          onChange={(e) => setResetReason(e.target.value)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={actionBusy}
                          onClick={() => void handleResetProgress()}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset Student Progress
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
