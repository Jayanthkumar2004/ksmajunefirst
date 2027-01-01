"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Code2,
  Database,
  Eye,
  EyeOff,
  FileText,
  FolderPlus,
  Layers,
  LayoutDashboard,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MOCK_DIFFICULTIES,
  MOCK_QUESTION_TYPES,
  MOCK_STATUSES,
  MOCK_TEST_FORMATS,
  QUESTION_TYPE_LABELS,
  TEST_FORMAT_DESCRIPTIONS,
  TEST_FORMAT_LABELS,
  inferTestFormat,
  type MockDifficulty,
  type MockStatus,
  type MockTest,
  type MockTestCategory,
  type MockTestCompany,
  type MockTestFormat,
  type MockTestSection,
} from "@/lib/mock-tests";
import { formatDate, formatDateTime, formatPercentage } from "@/lib/utils";

type AdminTab = "dashboard" | "tests" | "questions" | "categories" | "companies" | "analytics" | "audit";

interface QuestionRow {
  id: string;
  subject: string | null;
  topic: string | null;
  question_type: string;
  prompt: string;
  difficulty: string;
  default_marks: number;
  default_negative_marks: number;
  is_active: boolean;
  question_options?: Array<{ id: string; option_text: string; is_correct: boolean }>;
}

interface CodingProblemRow {
  id: string;
  title: string;
  difficulty: string;
  total_marks: number;
  supported_languages: string[];
  is_published: boolean;
}

interface LinkedQuestionRow {
  id: string;
  section_id: string | null;
  question_id: string | null;
  coding_problem_id: string | null;
  marks: number;
  negative_marks: number;
  sort_order: number;
  questions?: { id: string; prompt: string; question_type: string; difficulty: string; subject: string | null } | null;
  coding_problems?: { id: string; title: string; difficulty: string; total_marks: number; supported_languages: string[] } | null;
}

interface AnalyticsPayload {
  summary: {
    totalStudentsAttempted: number;
    totalCompletedAttempts: number;
    avgScore: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
  } | null;
  attempts: Array<{
    id: string;
    attempt_number: number;
    status: string;
    percentage: number;
    marks_obtained: number;
    total_marks: number;
    passed: boolean;
    started_at: string;
    submitted_at: string | null;
    profiles?: { full_name?: string; email?: string } | null;
    mock_tests?: { title?: string; company_name?: string | null } | null;
  }>;
  hardestQuestions: Array<{ id: string; prompt: string; subject: string; attempts: number; incorrectRate: number }>;
  subjectStats: Array<{ subject: string; attempts: number; accuracy: number }>;
  auditLogs: Array<{
    id: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    created_at: string;
    profiles?: { full_name?: string } | null;
  }>;
}

interface TestFormState {
  title: string;
  description: string;
  category_id: string;
  company_id: string;
  company_name: string;
  test_format: MockTestFormat;
  difficulty: MockDifficulty;
  duration_minutes: number;
  passing_percentage: number;
  negative_marking_enabled: boolean;
  default_negative_marks: number;
  instructions: string;
  max_attempts: number;
  start_date: string;
  end_date: string;
  status: MockStatus;
  is_enabled: boolean;
  password_protected: boolean;
  access_password: string;
  fullscreen_enabled: boolean;
  fullscreen_mandatory: boolean;
}

const EMPTY_TEST_FORM: TestFormState = {
  title: "",
  description: "",
  category_id: "",
  company_id: "",
  company_name: "",
  test_format: "mixed",
  difficulty: "medium",
  duration_minutes: 60,
  passing_percentage: 40,
  negative_marking_enabled: false,
  default_negative_marks: 0,
  instructions: "Read every question carefully. Your responses are auto-saved.",
  max_attempts: 3,
  start_date: "",
  end_date: "",
  status: "draft",
  is_enabled: true,
  password_protected: false,
  access_password: "",
  fullscreen_enabled: false,
  fullscreen_mandatory: false,
};

function toLocalDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminMockTestsManager({
  initialTests,
  initialCategories,
  initialCompanies = [],
  migrationRequired = false,
}: {
  initialTests: MockTest[];
  initialCategories: MockTestCategory[];
  initialCompanies?: MockTestCompany[];
  migrationRequired?: boolean;
}) {
  const [tab, setTab] = useState<AdminTab>("dashboard");
  const [tests, setTests] = useState<MockTest[]>(initialTests);
  const [categories, setCategories] = useState<MockTestCategory[]>(initialCategories);
  const [companies, setCompanies] = useState<MockTestCompany[]>(initialCompanies);
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [catFilter, setCatFilter] = useState("all");
  const [formatFilter, setFormatFilter] = useState("all");
  const [includeDeleted, setIncludeDeleted] = useState(false);

  const [testModalOpen, setTestModalOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testForm, setTestForm] = useState<TestFormState>(EMPTY_TEST_FORM);
  const [savingTest, setSavingTest] = useState(false);

  // Question Assignment & Sections Drawer
  const [manageTest, setManageTest] = useState<MockTest | null>(null);
  const [linkedQuestions, setLinkedQuestions] = useState<LinkedQuestionRow[]>([]);
  const [sections, setSections] = useState<MockTestSection[]>([]);
  const [assignSectionId, setAssignSectionId] = useState<string>("");
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionDuration, setNewSectionDuration] = useState("");
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionTitle, setEditingSectionTitle] = useState("");
  const [editingSectionDuration, setEditingSectionDuration] = useState("");
  const [savingSection, setSavingSection] = useState(false);
  const [bankQuestions, setBankQuestions] = useState<QuestionRow[]>([]);
  const [codingProblems, setCodingProblems] = useState<CodingProblemRow[]>([]);
  const [loadingBank, setLoadingBank] = useState(false);
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [selectedCIds, setSelectedCIds] = useState<string[]>([]);
  const [bankSearch, setBankSearch] = useState("");
  const [bankType, setBankType] = useState("all");
  const [bankDiff, setBankDiff] = useState("all");

  // New Question Form (reusable in Question Bank tab)
  const [qModalOpen, setQModalOpen] = useState(false);
  const [qForm, setQForm] = useState({
    subject: "",
    topic: "",
    question_type: "single_mcq",
    prompt: "",
    code_snippet: "",
    difficulty: "medium",
    default_marks: 1,
    default_negative_marks: 0,
    correct_answer_text: "",
    explanation: "",
    options: [
      { option_text: "", is_correct: true },
      { option_text: "", is_correct: false },
      { option_text: "", is_correct: false },
      { option_text: "", is_correct: false },
    ],
  });
  const [savingQ, setSavingQ] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const [bulkQSelection, setBulkQSelection] = useState<string[]>([]);

  // Category Form
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [savingCat, setSavingCat] = useState(false);

  // Company Form
  const [compName, setCompName] = useState("");
  const [compDesc, setCompDesc] = useState("");
  const [savingComp, setSavingComp] = useState(false);

  // Analytics & Audit
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsFilterQ, setAnalyticsFilterQ] = useState("");
  const [analyticsPass, setAnalyticsPass] = useState("all");

  const reloadTests = useCallback(async () => {
    if (migrationRequired) return;
    const sp = new URLSearchParams({
      status: statusFilter,
      categoryId: catFilter,
      testFormat: formatFilter,
      q: searchQ,
      includeDeleted: includeDeleted ? "1" : "0",
    });
    const res = await fetch(`/api/admin/mock-tests?${sp.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as {
        tests?: MockTest[];
        categories?: MockTestCategory[];
        companies?: MockTestCompany[];
      };
      setTests(data.tests ?? []);
      if (data.categories) setCategories(data.categories);
      if (data.companies) setCompanies(data.companies);
    }
  }, [migrationRequired, statusFilter, catFilter, formatFilter, searchQ, includeDeleted]);

  const loadBank = useCallback(async () => {
    setLoadingBank(true);
    try {
      const sp = new URLSearchParams({ q: bankSearch, type: bankType, difficulty: bankDiff });
      const res = await fetch(`/api/admin/mock-tests/questions?${sp.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { questions?: QuestionRow[]; codingProblems?: CodingProblemRow[] };
        setBankQuestions(data.questions ?? []);
        setCodingProblems(data.codingProblems ?? []);
      }
    } finally {
      setLoadingBank(false);
    }
  }, [bankSearch, bankType, bankDiff]);

  const loadAnalytics = useCallback(async () => {
    if (migrationRequired) return;
    setLoadingAnalytics(true);
    try {
      const sp = new URLSearchParams({ q: analyticsFilterQ, pass: analyticsPass });
      const res = await fetch(`/api/admin/mock-tests/analytics?${sp.toString()}`);
      if (res.ok) {
        setAnalytics((await res.json()) as AnalyticsPayload);
      }
    } finally {
      setLoadingAnalytics(false);
    }
  }, [migrationRequired, analyticsFilterQ, analyticsPass]);

  useEffect(() => {
    if (tab === "questions") void loadBank();
    if (tab === "analytics" || tab === "audit" || tab === "dashboard") void loadAnalytics();
  }, [tab, loadBank, loadAnalytics]);

  const openManageQuestions = async (test: MockTest) => {
    setManageTest(test);
    setSelectedQIds([]);
    setSelectedCIds([]);
    setAssignSectionId("");
    setEditingSectionId(null);
    const [detailRes] = await Promise.all([
      fetch(`/api/admin/mock-tests/${test.id}`),
      loadBank(),
    ]);
    if (detailRes.ok) {
      const d = (await detailRes.json()) as {
        questions?: LinkedQuestionRow[];
        sections?: MockTestSection[];
      };
      setLinkedQuestions(d.questions ?? []);
      setSections(d.sections ?? []);
    }
  };

  const handleCreateSection = async () => {
    if (!manageTest || newSectionTitle.trim().length < 2) {
      toast.error("Enter a section name (at least 2 characters).");
      return;
    }
    setSavingSection(true);
    try {
      const res = await fetch(`/api/admin/mock-tests/${manageTest.id}/sections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newSectionTitle.trim(),
          sort_order: sections.length,
          duration_minutes: newSectionDuration ? Number(newSectionDuration) : null,
        }),
      });
      const data = (await res.json()) as { section?: MockTestSection; error?: string };
      if (!res.ok || !data.section) {
        toast.error(data.error || "Could not add section");
        return;
      }
      setSections((prev) => [...prev, data.section!]);
      setNewSectionTitle("");
      setNewSectionDuration("");
      toast.success("Section created");
    } finally {
      setSavingSection(false);
    }
  };

  const handleSaveSectionEdit = async (sec: MockTestSection) => {
    if (!manageTest || editingSectionTitle.trim().length < 2) return;
    setSavingSection(true);
    try {
      const res = await fetch(`/api/admin/mock-tests/${manageTest.id}/sections`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: sec.id,
          title: editingSectionTitle.trim(),
          sort_order: sec.sort_order,
          duration_minutes: editingSectionDuration ? Number(editingSectionDuration) : null,
        }),
      });
      const data = (await res.json()) as { section?: MockTestSection; error?: string };
      if (!res.ok || !data.section) {
        toast.error(data.error || "Failed to rename section");
        return;
      }
      setSections((prev) => prev.map((s) => (s.id === sec.id ? data.section! : s)));
      setEditingSectionId(null);
      toast.success("Section updated");
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (secId: string) => {
    if (!manageTest) return;
    const res = await fetch(`/api/admin/mock-tests/${manageTest.id}/sections?sectionId=${secId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Could not delete section");
      return;
    }
    setSections((prev) => prev.filter((s) => s.id !== secId));
    setLinkedQuestions((prev) =>
      prev.map((lq) => (lq.section_id === secId ? { ...lq, section_id: null } : lq)),
    );
    if (assignSectionId === secId) setAssignSectionId("");
    toast.success("Section removed");
  };

  const handleMoveSection = async (idx: number, dir: -1 | 1) => {
    if (!manageTest) return;
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    const tmp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = tmp;
    const reordered = next.map((s, i) => ({ ...s, sort_order: i }));
    setSections(reordered);
    await fetch(`/api/admin/mock-tests/${manageTest.id}/sections`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: reordered.map((s) => ({ id: s.id, sort_order: s.sort_order })) }),
    });
  };

  const handleChangeLinkedSection = async (linkId: string, nextSectionId: string) => {
    if (!manageTest) return;
    setLinkedQuestions((prev) =>
      prev.map((lq) => (lq.id === linkId ? { ...lq, section_id: nextSectionId || null } : lq)),
    );
    await fetch(`/api/admin/mock-tests/${manageTest.id}/questions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: linkId, section_id: nextSectionId || null }],
      }),
    });
  };

  const openEditTest = (t: MockTest) => {
    setEditingTestId(t.id);
    setTestForm({
      title: t.title,
      description: t.description ?? "",
      category_id: t.category_id ?? "",
      company_id: t.company_id ?? "",
      company_name: t.company_name ?? "",
      test_format: inferTestFormat(t.test_format, t.question_count ?? 0, t.coding_count ?? 0),
      difficulty: t.difficulty,
      duration_minutes: t.duration_minutes,
      passing_percentage: t.passing_percentage,
      negative_marking_enabled: t.negative_marking_enabled,
      default_negative_marks: t.default_negative_marks,
      instructions: t.instructions ?? "",
      max_attempts: t.max_attempts,
      start_date: toLocalDateTime(t.start_date),
      end_date: toLocalDateTime(t.end_date),
      status: t.status,
      is_enabled: t.is_enabled,
      password_protected: Boolean(t.password_protected),
      access_password: "",
      fullscreen_enabled: Boolean(t.fullscreen_enabled),
      fullscreen_mandatory: Boolean(t.fullscreen_mandatory),
    });
    setTestModalOpen(true);
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTest(true);
    try {
      const url = editingTestId ? `/api/admin/mock-tests/${editingTestId}` : "/api/admin/mock-tests";
      const method = editingTestId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(testForm),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Failed to save mock test");
        return;
      }
      toast.success(editingTestId ? "Mock test updated" : "Mock test created");
      setTestModalOpen(false);
      void reloadTests();
    } finally {
      setSavingTest(false);
    }
  };

  const handleTestAction = async (testId: string, action: string, msg: string) => {
    const res = await fetch(`/api/admin/mock-tests/${testId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      toast.error(data.error || "Action failed");
      return;
    }
    toast.success(msg);
    void reloadTests();
  };

  const handleAssignSelected = async () => {
    if (!manageTest || (selectedQIds.length === 0 && selectedCIds.length === 0)) return;
    const res = await fetch(`/api/admin/mock-tests/${manageTest.id}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        questionIds: selectedQIds,
        codingProblemIds: selectedCIds,
        sectionId: assignSectionId || null,
      }),
    });
    const data = (await res.json()) as { added?: number; total_marks?: number; error?: string };
    if (!res.ok) {
      toast.error(data.error || "Could not assign questions");
      return;
    }
    toast.success(`Added ${data.added ?? 0} item(s) · Total Marks: ${data.total_marks ?? 0}`);
    setSelectedQIds([]);
    setSelectedCIds([]);
    await openManageQuestions({ ...manageTest, total_marks: Number(data.total_marks ?? manageTest.total_marks) });
    void reloadTests();
  };

  const handleRemoveLinked = async (linkId: string) => {
    if (!manageTest) return;
    const res = await fetch(`/api/admin/mock-tests/${manageTest.id}/questions?linkId=${linkId}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { total_marks?: number; error?: string };
    if (!res.ok) {
      toast.error(data.error || "Failed to remove");
      return;
    }
    toast.success("Removed from mock test");
    setLinkedQuestions((prev) => prev.filter((l) => l.id !== linkId));
    setManageTest((prev) => (prev ? { ...prev, total_marks: Number(data.total_marks ?? 0) } : null));
    void reloadTests();
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    if (!manageTest) return;
    const target = index + direction;
    if (target < 0 || target >= linkedQuestions.length) return;
    const next = [...linkedQuestions];
    const tmp = next[index]!;
    next[index] = next[target]!;
    next[target] = tmp;
    setLinkedQuestions(next);
    await fetch(`/api/admin/mock-tests/${manageTest.id}/questions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: next.map((item, idx) => ({ id: item.id, sort_order: idx })),
      }),
    });
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingQ(true);
    try {
      const isOptionType = ["single_mcq", "multi_mcq", "true_false"].includes(qForm.question_type);
      const res = await fetch("/api/admin/mock-tests/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...qForm,
          options: isOptionType ? qForm.options.filter((o) => o.option_text.trim()) : [],
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Could not create question");
        return;
      }
      toast.success("Question added to Question Bank");
      setQModalOpen(false);
      setQForm({
        ...qForm,
        prompt: "",
        code_snippet: "",
        correct_answer_text: "",
        explanation: "",
        options: [
          { option_text: "", is_correct: true },
          { option_text: "", is_correct: false },
          { option_text: "", is_correct: false },
          { option_text: "", is_correct: false },
        ],
      });
      void loadBank();
    } finally {
      setSavingQ(false);
    }
  };

  const handleImportQuestions = async () => {
    if (!importText.trim()) return;
    setImporting(true);
    try {
      let parsed: unknown[];
      const trimmed = importText.trim();
      if (trimmed.startsWith("[")) {
        parsed = JSON.parse(trimmed) as unknown[];
      } else {
        // Simple CSV: prompt,subject,difficulty,marks,correct_answer_text,opt1,opt2,opt3,opt4
        const lines = trimmed.split(/\r?\n/).filter(Boolean);
        const dataLines = lines[0]?.toLowerCase().includes("prompt") ? lines.slice(1) : lines;
        parsed = dataLines.map((line) => {
          const cols = line.split(",").map((c) => c.trim());
          const opts = cols.slice(5, 9).filter(Boolean);
          return {
            prompt: cols[0] || "",
            subject: cols[1] || "General",
            difficulty: ["easy", "medium", "hard"].includes((cols[2] || "").toLowerCase())
              ? cols[2]!.toLowerCase()
              : "medium",
            default_marks: Number(cols[3] || 1) || 1,
            question_type: opts.length >= 2 ? "single_mcq" : "short_answer",
            correct_answer_text: cols[4] || "",
            options: opts.map((t) => ({
              option_text: t,
              is_correct: t.toLowerCase() === (cols[4] || "").toLowerCase(),
            })),
          };
        });
      }
      const res = await fetch("/api/admin/mock-tests/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ importQuestions: parsed }),
      });
      const data = (await res.json()) as { imported?: number; skippedDuplicates?: number; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Import failed");
        return;
      }
      toast.success(`Imported ${data.imported ?? 0} questions · Skipped ${data.skippedDuplicates ?? 0} duplicates`);
      setImportOpen(false);
      setImportText("");
      void loadBank();
    } catch {
      toast.error("Invalid JSON or CSV format.");
    } finally {
      setImporting(false);
    }
  };

  const handleBulkQAction = async (action: "publish" | "archive") => {
    if (bulkQSelection.length === 0) return;
    const res = await fetch("/api/admin/mock-tests/questions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ids: bulkQSelection }),
    });
    if (res.ok) {
      toast.success(`Updated ${bulkQSelection.length} questions`);
      setBulkQSelection([]);
      void loadBank();
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    try {
      const res = await fetch("/api/admin/mock-tests/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: catName, description: catDesc, sort_order: categories.length + 1, is_active: true }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Could not create category");
        return;
      }
      toast.success("Category created");
      setCatName("");
      setCatDesc("");
      void reloadTests();
    } finally {
      setSavingCat(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compName.trim()) return;
    setSavingComp(true);
    try {
      const res = await fetch("/api/admin/mock-tests/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: compName.trim(),
          description: compDesc.trim(),
          sort_order: companies.length + 1,
          is_active: true,
        }),
      });
      const data = (await res.json()) as { company?: MockTestCompany; error?: string };
      if (!res.ok || !data.company) {
        toast.error(data.error || "Could not create company");
        return;
      }
      setCompanies((prev) => [...prev, data.company!]);
      setCompName("");
      setCompDesc("");
      toast.success("Company added");
    } finally {
      setSavingComp(false);
    }
  };

  const handleDeleteCompany = async (id: string, name: string) => {
    if (!window.confirm(`Delete company "${name}"? Existing tests keep their company name label.`)) return;
    const res = await fetch(`/api/admin/mock-tests/companies?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Could not delete company");
      return;
    }
    setCompanies((prev) => prev.filter((c) => c.id !== id));
    toast.success("Company removed");
  };

  const filteredTests = tests.filter((t) => {
    if (statusFilter !== "all" && t.status !== statusFilter) return false;
    if (catFilter !== "all" && t.category_id !== catFilter) return false;
    if (formatFilter !== "all") {
      const fmt = inferTestFormat(t.test_format, t.question_count ?? 0, t.coding_count ?? 0);
      if (fmt !== formatFilter) return false;
    }
    if (searchQ.trim()) {
      const hay = `${t.title} ${t.company_name ?? ""}`.toLowerCase();
      if (!hay.includes(searchQ.trim().toLowerCase())) return false;
    }
    return true;
  });

  const stats = {
    total: tests.filter((t) => !t.deleted_at).length,
    published: tests.filter((t) => t.status === "published" && !t.deleted_at).length,
    drafts: tests.filter((t) => t.status === "draft" && !t.deleted_at).length,
    company: tests.filter((t) => Boolean(t.company_name) && !t.deleted_at).length,
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Mock Test Center Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Build placement mocks, coding rounds, question banks, categories, and inspect student analytics.
          </p>
        </div>
        <Button
          variant="forest"
          disabled={migrationRequired}
          onClick={() => {
            setEditingTestId(null);
            setTestForm(EMPTY_TEST_FORM);
            setTestModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> Create Mock Test
        </Button>
      </div>

      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="text-xs text-muted-foreground">
            Run <code className="rounded bg-elevated px-1 py-0.5 text-foreground">supabase/migrations/0018_mock_test_center.sql</code> and <code className="rounded bg-elevated px-1 py-0.5 text-foreground">0019_mock_test_security_and_companies.sql</code> in Supabase project <code className="rounded bg-elevated px-1 py-0.5 text-foreground">ihsfuvirywtocqfuqqal</code>.
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="custom-scrollbar flex gap-1.5 overflow-x-auto border-b border-border pb-2">
        {(
          [
            { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
            { key: "tests", label: "All Mock Tests", icon: FileText },
            { key: "questions", label: "Question Bank", icon: Database },
            { key: "categories", label: "Categories", icon: FolderPlus },
            { key: "companies", label: "Companies", icon: Building2 },
            { key: "analytics", label: "Results & Analytics", icon: BarChart3 },
            { key: "audit", label: "Audit Logs", icon: ShieldAlert },
          ] as Array<{ key: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={
              tab === key
                ? "inline-flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
                : "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-elevated hover:text-foreground"
            }
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* DASHBOARD TAB */}
      {tab === "dashboard" && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Total Mock Tests</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{stats.total}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Published Tests</div><div className="mt-1 font-heading text-2xl font-bold text-success tabular-nums">{stats.published}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Draft / Unpublished</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{stats.drafts}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Company-Specific Mocks</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{stats.company}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Students Attempted</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{analytics?.summary?.totalStudentsAttempted ?? 0}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Completed Attempts</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{analytics?.summary?.totalCompletedAttempts ?? 0}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Average Score</div><div className="mt-1 font-heading text-2xl font-bold tabular-nums">{formatPercentage(analytics?.summary?.avgScore ?? 0)}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-muted-foreground">Pass Rate</div><div className="mt-1 font-heading text-2xl font-bold text-primary tabular-nums">{formatPercentage(analytics?.summary?.passRate ?? 0)}</div></CardContent></Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Actions</CardTitle>
              <CardDescription>Manage every assessment track without touching the database.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="forest" size="sm" onClick={() => { setEditingTestId(null); setTestForm(EMPTY_TEST_FORM); setTestModalOpen(true); }} disabled={migrationRequired}>
                <Plus className="h-4 w-4" /> New Mock Test
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTab("questions")}><Database className="h-4 w-4" /> Question Bank</Button>
              <Button variant="outline" size="sm" onClick={() => setTab("categories")}><FolderPlus className="h-4 w-4" /> Manage Categories</Button>
              <Button variant="outline" size="sm" onClick={() => setTab("analytics")}><BarChart3 className="h-4 w-4" /> View Analytics</Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ALL MOCK TESTS TAB */}
      {tab === "tests" && (
        <div className="space-y-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search title or company..." className="pl-9" />
            </div>
            <select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground">
              <option value="all">All Formats</option>
              {MOCK_TEST_FORMATS.map((f) => <option key={f} value={f}>{TEST_FORMAT_LABELS[f]}</option>)}
            </select>
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground">
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground">
              <option value="all">All Statuses</option>
              {MOCK_STATUSES.map((s) => <option key={s} value={s} className="capitalize">{s}</option>)}
            </select>
            <label className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 text-xs text-muted-foreground">
              <input type="checkbox" checked={includeDeleted} onChange={(e) => { setIncludeDeleted(e.target.checked); }} className="accent-primary" />
              Show Deleted
            </label>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Test</th>
                    <th className="px-4 py-3 font-medium">Format</th>
                    <th className="px-4 py-3 font-medium">Category</th>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Questions</th>
                    <th className="px-4 py-3 font-medium">Marks / Time</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredTests.length === 0 ? (
                    <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">No mock tests found. Create one to get started.</td></tr>
                  ) : (
                    filteredTests.map((t) => {
                      const fmt = inferTestFormat(t.test_format, t.question_count ?? 0, t.coding_count ?? 0);
                      return (
                      <tr key={t.id} className="hover:bg-elevated/30">
                        <td className="max-w-[240px] px-4 py-3">
                          <div className="truncate font-medium text-foreground">{t.title}</div>
                          <div className="text-[10px] capitalize text-muted-foreground">{t.difficulty} &middot; {t.attempt_count ?? 0} attempts</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={fmt === "coding_only" ? "info" : fmt === "mcq_only" ? "outline" : "secondary"} className="text-[10px]">
                            {TEST_FORMAT_LABELS[fmt]}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{t.mock_test_categories?.name ?? "—"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{t.company_name || "General"}</td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                          {t.question_count ?? 0}
                          {(t.coding_count ?? 0) > 0 && <span className="ml-1 text-[10px] text-primary">({t.coding_count} coding)</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">{t.total_marks} pts &middot; {t.duration_minutes}m</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant={t.deleted_at ? "destructive" : t.status === "published" ? "success" : "secondary"} className="capitalize">
                            {t.deleted_at ? "deleted" : t.status}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <Button variant="outline" size="sm" className="mr-1 h-7 px-2 text-[11px]" onClick={() => void openManageQuestions(t)}>
                              <BookOpen className="h-3 w-3" /> Questions
                            </Button>
                            <button type="button" title="Edit" onClick={() => openEditTest(t)} className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                            <button type="button" title={t.status === "published" ? "Unpublish" : "Publish"} onClick={() => void handleTestAction(t.id, t.status === "published" ? "unpublish" : "publish", t.status === "published" ? "Unpublished" : "Published")} className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-primary">{t.status === "published" ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
                            <button type="button" title={t.is_enabled ? "Disable" : "Enable"} onClick={() => void handleTestAction(t.id, t.is_enabled ? "disable" : "enable", t.is_enabled ? "Disabled" : "Enabled")} className="rounded p-1.5 text-muted-foreground hover:bg-elevated"><Power className={`h-3.5 w-3.5 ${t.is_enabled ? "text-success" : "text-destructive"}`} /></button>
                            {t.deleted_at ? (
                              <button type="button" title="Restore" onClick={() => void handleTestAction(t.id, "restore", "Test restored")} className="rounded p-1.5 text-success hover:bg-elevated"><RotateCcw className="h-3.5 w-3.5" /></button>
                            ) : (
                              <button type="button" title="Soft Delete" onClick={() => { if (window.confirm(`Archive and hide "${t.title}"? Student history is preserved.`)) void handleTestAction(t.id, "soft_delete", "Moved to archived/deleted"); }} className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* QUESTION BANK TAB */}
      {tab === "questions" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Input value={bankSearch} onChange={(e) => setBankSearch(e.target.value)} placeholder="Search question text..." className="w-56" />
              <select value={bankType} onChange={(e) => setBankType(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
                <option value="all">All Types</option>
                {MOCK_QUESTION_TYPES.map((qt) => <option key={qt} value={qt}>{QUESTION_TYPE_LABELS[qt] ?? qt}</option>)}
              </select>
              <select value={bankDiff} onChange={(e) => setBankDiff(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-2.5 text-xs text-foreground">
                <option value="all">All Difficulties</option>
                {MOCK_DIFFICULTIES.map((d) => <option key={d} value={d} className="capitalize">{d}</option>)}
              </select>
              <Button variant="outline" size="sm" onClick={() => void loadBank()}>Filter</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {bulkQSelection.length > 0 && (
                <>
                  <Button variant="outline" size="sm" onClick={() => void handleBulkQAction("publish")}>Publish ({bulkQSelection.length})</Button>
                  <Button variant="outline" size="sm" onClick={() => void handleBulkQAction("archive")}><Archive className="h-3.5 w-3.5" /> Archive ({bulkQSelection.length})</Button>
                </>
              )}
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}><Upload className="h-3.5 w-3.5" /> Import CSV/JSON</Button>
              <Button variant="forest" size="sm" onClick={() => setQModalOpen(true)}><Plus className="h-3.5 w-3.5" /> Add Question</Button>
            </div>
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="w-8 px-3 py-2.5"><input type="checkbox" checked={bulkQSelection.length === bankQuestions.length && bankQuestions.length > 0} onChange={(e) => setBulkQSelection(e.target.checked ? bankQuestions.map((q) => q.id) : [])} /></th>
                    <th className="px-3 py-2.5">Prompt</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Subject</th>
                    <th className="px-3 py-2.5">Difficulty</th>
                    <th className="px-3 py-2.5">Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loadingBank ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
                  ) : bankQuestions.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No questions found.</td></tr>
                  ) : (
                    bankQuestions.map((q) => (
                      <tr key={q.id} className="hover:bg-elevated/30">
                        <td className="px-3 py-2.5"><input type="checkbox" checked={bulkQSelection.includes(q.id)} onChange={(e) => setBulkQSelection((prev) => e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id))} /></td>
                        <td className="max-w-[360px] truncate px-3 py-2.5 text-foreground">{q.prompt}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{QUESTION_TYPE_LABELS[q.question_type] ?? q.question_type}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{q.subject || "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 capitalize">{q.difficulty}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{q.default_marks}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* CATEGORIES TAB */}
      {tab === "categories" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card>
            <CardHeader><CardTitle className="text-base">Add Category</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCategory} className="space-y-3">
                <div><Label>Name *</Label><Input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="e.g., System Design" /></div>
                <div><Label>Description</Label><Textarea value={catDesc} onChange={(e) => setCatDesc(e.target.value)} rows={2} /></div>
                <Button type="submit" variant="forest" className="w-full" disabled={savingCat || migrationRequired}>{savingCat && <Loader2 className="h-4 w-4 animate-spin" />}Add Category</Button>
              </form>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-base">Mock Test Categories ({categories.length})</CardTitle></CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {categories.map((c) => (
                <div key={c.id} className="rounded-lg border border-border bg-background/50 p-3">
                  <div className="text-sm font-medium text-foreground">{c.name}</div>
                  {c.description && <p className="mt-0.5 text-xs text-muted-foreground">{c.description}</p>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* COMPANIES TAB */}
      {tab === "companies" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card>
            <CardHeader><CardTitle className="text-base">Add Company</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleCreateCompany} className="space-y-3">
                <div><Label>Company Name *</Label><Input required value={compName} onChange={(e) => setCompName(e.target.value)} placeholder="e.g., Amazon, Deloitte, Zoho" /></div>
                <div><Label>Description</Label><Textarea value={compDesc} onChange={(e) => setCompDesc(e.target.value)} rows={2} placeholder="Placement track details..." /></div>
                <Button type="submit" variant="forest" className="w-full" disabled={savingComp || migrationRequired}>
                  {savingComp && <Loader2 className="h-4 w-4 animate-spin" />}Add Company
                </Button>
              </form>
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-base">Configured Companies ({companies.length})</CardTitle></CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {companies.length === 0 ? (
                <p className="col-span-2 py-6 text-center text-xs text-muted-foreground">No companies added yet. Run migration 0019 or add one on the left.</p>
              ) : (
                companies.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-2 rounded-lg border border-border bg-background/50 p-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-foreground">{c.name}</div>
                      {c.description && <p className="mt-0.5 text-xs text-muted-foreground">{c.description}</p>}
                    </div>
                    <button
                      type="button"
                      title="Delete company"
                      onClick={() => void handleDeleteCompany(c.id, c.name)}
                      className="rounded p-1 text-muted-foreground hover:bg-elevated hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ANALYTICS TAB */}
      {tab === "analytics" && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <Input value={analyticsFilterQ} onChange={(e) => setAnalyticsFilterQ(e.target.value)} placeholder="Filter by student, test, company..." className="w-64" />
            <select value={analyticsPass} onChange={(e) => setAnalyticsPass(e.target.value)} className="h-9 rounded-md border border-input bg-surface px-3 text-xs text-foreground">
              <option value="all">All Results</option>
              <option value="pass">Passed Only</option>
              <option value="fail">Failed Only</option>
            </select>
            <Button variant="outline" size="sm" onClick={() => void loadAnalytics()}>Apply</Button>
          </div>
          {loadingAnalytics ? (
            <div className="py-12 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Students</div><div className="text-xl font-bold tabular-nums">{analytics?.summary?.totalStudentsAttempted ?? 0}</div></CardContent></Card>
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Completed</div><div className="text-xl font-bold tabular-nums">{analytics?.summary?.totalCompletedAttempts ?? 0}</div></CardContent></Card>
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Average</div><div className="text-xl font-bold tabular-nums">{formatPercentage(analytics?.summary?.avgScore ?? 0)}</div></CardContent></Card>
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Highest</div><div className="text-xl font-bold text-success tabular-nums">{formatPercentage(analytics?.summary?.highestScore ?? 0)}</div></CardContent></Card>
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Lowest</div><div className="text-xl font-bold text-destructive tabular-nums">{formatPercentage(analytics?.summary?.lowestScore ?? 0)}</div></CardContent></Card>
                <Card><CardContent className="p-3.5"><div className="text-[11px] text-muted-foreground">Pass Rate</div><div className="text-xl font-bold text-primary tabular-nums">{formatPercentage(analytics?.summary?.passRate ?? 0)}</div></CardContent></Card>
              </div>
              <Card className="overflow-hidden">
                <CardHeader><CardTitle className="text-base">Student Attempts</CardTitle></CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-elevated/50 text-[11px] uppercase text-muted-foreground">
                      <tr><th className="px-4 py-2.5">Student</th><th className="px-4 py-2.5">Test</th><th className="px-4 py-2.5">Score</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Date</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(analytics?.attempts ?? []).length === 0 ? (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No attempts recorded yet.</td></tr>
                      ) : (
                        (analytics?.attempts ?? []).map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-2.5"><div className="font-medium text-foreground">{a.profiles?.full_name ?? "Student"}</div><div className="text-[10px] text-muted-foreground">{a.profiles?.email}</div></td>
                            <td className="px-4 py-2.5">{a.mock_tests?.title ?? "Mock Test"}</td>
                            <td className="px-4 py-2.5 tabular-nums">{a.marks_obtained}/{a.total_marks} ({formatPercentage(a.percentage)})</td>
                            <td className="px-4 py-2.5"><Badge variant={a.status === "in_progress" ? "secondary" : a.passed ? "success" : "destructive"}>{a.status === "in_progress" ? "In Progress" : a.passed ? "Passed" : "Failed"}</Badge></td>
                            <td className="px-4 py-2.5 tabular-nums text-muted-foreground">{formatDate(a.submitted_at ?? a.started_at)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader><CardTitle className="text-base">Most Frequently Incorrect Questions</CardTitle></CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {(analytics?.hardestQuestions ?? []).length === 0 ? <p className="text-muted-foreground">No graded responses yet.</p> : (analytics?.hardestQuestions ?? []).map((hq) => (
                      <div key={hq.id} className="flex items-center justify-between gap-3 rounded border border-border p-2.5">
                        <span className="truncate text-foreground">{hq.prompt}</span>
                        <Badge variant="destructive" className="shrink-0 tabular-nums">{hq.incorrectRate}% miss</Badge>
                      </div>
                    ))}
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle className="text-base">Subject-Wise Accuracy</CardTitle></CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {(analytics?.subjectStats ?? []).length === 0 ? <p className="text-muted-foreground">No graded subject data yet.</p> : (analytics?.subjectStats ?? []).map((ss) => (
                      <div key={ss.subject} className="flex items-center justify-between rounded border border-border p-2.5">
                        <span className="font-medium text-foreground">{ss.subject} ({ss.attempts} resp.)</span>
                        <Badge variant="outline" className="tabular-nums">{ss.accuracy}%</Badge>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* AUDIT LOGS TAB */}
      {tab === "audit" && (
        <Card className="overflow-hidden">
          <CardHeader><CardTitle className="text-base">Mock Test Audit Logs</CardTitle></CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-border bg-elevated/50 text-[11px] uppercase text-muted-foreground">
                <tr><th className="px-4 py-2.5">Time</th><th className="px-4 py-2.5">Actor</th><th className="px-4 py-2.5">Action</th><th className="px-4 py-2.5">Entity</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(analytics?.auditLogs ?? []).length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">No audit events yet.</td></tr>
                ) : (
                  (analytics?.auditLogs ?? []).map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground tabular-nums">{formatDateTime(log.created_at)}</td>
                      <td className="px-4 py-2.5">{log.profiles?.full_name ?? "Admin"}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{log.action}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{log.entity_type}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* CREATE / EDIT MOCK TEST MODAL */}
      {testModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setTestModalOpen(false)}>
          <form onSubmit={handleSaveTest} onClick={(e) => e.stopPropagation()} className="custom-scrollbar max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-elevated">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="font-heading text-lg font-bold">{editingTestId ? "Edit Mock Test" : "Create Mock Test"}</h2>
              <button type="button" onClick={() => setTestModalOpen(false)} className="rounded p-1 hover:bg-elevated"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              {/* MANDATORY TEST FORMAT SELECTOR */}
              <div className="space-y-2 sm:col-span-2">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Test Format * (Required)
                </Label>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      { key: "mcq_only", icon: ListChecks },
                      { key: "coding_only", icon: Code2 },
                      { key: "mixed", icon: Layers },
                    ] as Array<{ key: MockTestFormat; icon: React.ComponentType<{ className?: string }> }>
                  ).map(({ key, icon: Icon }) => {
                    const active = testForm.test_format === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTestForm({ ...testForm, test_format: key })}
                        className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                          active
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Icon className={`h-4 w-4 ${active ? "text-primary" : "text-muted-foreground"}`} />
                          {TEST_FORMAT_LABELS[key]}
                        </span>
                        <span className="text-[11px] leading-snug text-muted-foreground">
                          {TEST_FORMAT_DESCRIPTIONS[key]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2"><Label>Test Title *</Label><Input required value={testForm.title} onChange={(e) => setTestForm({ ...testForm, title: e.target.value })} placeholder="e.g., TCS NQT Full Placement Mock Test" /></div>
              <div><Label>Category</Label><select value={testForm.category_id} onChange={(e) => setTestForm({ ...testForm, category_id: e.target.value })} className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm"><option value="">Select category...</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div>
                <Label>Company Name (Optional)</Label>
                <Input
                  list="mock-test-company-presets"
                  value={testForm.company_name}
                  onChange={(e) => {
                    const val = e.target.value;
                    const match = companies.find((c) => c.name.toLowerCase() === val.trim().toLowerCase());
                    setTestForm({ ...testForm, company_name: val, company_id: match?.id ?? "" });
                  }}
                  placeholder="e.g., TCS, Infosys, Wipro"
                />
                <datalist id="mock-test-company-presets">
                  {companies.map((c) => <option key={c.id} value={c.name} />)}
                </datalist>
              </div>
              <div><Label>Difficulty</Label><select value={testForm.difficulty} onChange={(e) => setTestForm({ ...testForm, difficulty: e.target.value as MockDifficulty })} className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm">{MOCK_DIFFICULTIES.map((d) => <option key={d} value={d} className="capitalize">{d}</option>)}</select></div>
              <div><Label>Duration (Minutes)</Label><Input type="number" min={1} max={360} value={testForm.duration_minutes} onChange={(e) => setTestForm({ ...testForm, duration_minutes: Number(e.target.value) })} /></div>
              <div><Label>Passing Percentage (%)</Label><Input type="number" min={0} max={100} value={testForm.passing_percentage} onChange={(e) => setTestForm({ ...testForm, passing_percentage: Number(e.target.value) })} /></div>
              <div><Label>Max Attempts</Label><Input type="number" min={1} max={100} value={testForm.max_attempts} onChange={(e) => setTestForm({ ...testForm, max_attempts: Number(e.target.value) })} /></div>
              <div><Label>Start Date (Optional)</Label><Input type="datetime-local" value={testForm.start_date} onChange={(e) => setTestForm({ ...testForm, start_date: e.target.value })} /></div>
              <div><Label>End Date (Optional)</Label><Input type="datetime-local" value={testForm.end_date} onChange={(e) => setTestForm({ ...testForm, end_date: e.target.value })} /></div>
              <div><Label>Status</Label><select value={testForm.status} onChange={(e) => setTestForm({ ...testForm, status: e.target.value as MockStatus })} className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm">{MOCK_STATUSES.map((s) => <option key={s} value={s} className="capitalize">{s}</option>)}</select></div>
              <div><Label>Default Negative Marks</Label><Input type="number" step="0.25" min={0} value={testForm.default_negative_marks} onChange={(e) => setTestForm({ ...testForm, default_negative_marks: Number(e.target.value) })} /></div>
              <div className="sm:col-span-2"><Label>Description</Label><Textarea rows={2} value={testForm.description} onChange={(e) => setTestForm({ ...testForm, description: e.target.value })} /></div>
              <div className="sm:col-span-2"><Label>Instructions</Label><Textarea rows={2} value={testForm.instructions} onChange={(e) => setTestForm({ ...testForm, instructions: e.target.value })} /></div>
              <div className="flex flex-wrap gap-5 sm:col-span-2 text-xs">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={testForm.negative_marking_enabled} onChange={(e) => setTestForm({ ...testForm, negative_marking_enabled: e.target.checked })} className="accent-primary" /> Enable Negative Marking</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={testForm.is_enabled} onChange={(e) => setTestForm({ ...testForm, is_enabled: e.target.checked })} className="accent-primary" /> Enable Test</label>
              </div>
              {/* C. Security Settings: Optional Password Protection & Fullscreen Mode */}
              <div className="space-y-3 rounded-lg border border-border bg-background/50 p-3.5 sm:col-span-2 text-xs">
                <div className="font-semibold text-foreground">Security &amp; Exam Environment (Optional)</div>
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={testForm.password_protected}
                      onChange={(e) => setTestForm({ ...testForm, password_protected: e.target.checked, access_password: "" })}
                      className="accent-primary"
                    />
                    Enable Password Protection
                  </label>
                  {testForm.password_protected && (
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={testForm.access_password}
                      onChange={(e) => setTestForm({ ...testForm, access_password: e.target.value })}
                      placeholder={editingTestId ? "Enter new password (leave blank to keep existing)" : "Set test password (min 4 chars)"}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-5 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={testForm.fullscreen_enabled}
                      onChange={(e) =>
                        setTestForm({
                          ...testForm,
                          fullscreen_enabled: e.target.checked,
                          fullscreen_mandatory: e.target.checked ? testForm.fullscreen_mandatory : false,
                        })
                      }
                      className="accent-primary"
                    />
                    Enable Fullscreen Mode
                  </label>
                  {testForm.fullscreen_enabled && (
                    <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={testForm.fullscreen_mandatory}
                        onChange={(e) => setTestForm({ ...testForm, fullscreen_mandatory: e.target.checked })}
                        className="accent-primary"
                      />
                      Start in Fullscreen automatically (users can still press Esc safely)
                    </label>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="outline" onClick={() => setTestModalOpen(false)}>Cancel</Button>
              <Button type="submit" variant="forest" disabled={savingTest}>{savingTest && <Loader2 className="h-4 w-4 animate-spin" />}{editingTestId ? "Save Changes" : "Create Mock Test"}</Button>
            </div>
          </form>
        </div>
      )}

      {/* ASSIGN, SECTIONS & REORDER QUESTIONS MODAL */}
      {manageTest && (() => {
        const activeFormat = inferTestFormat(
          manageTest.test_format,
          manageTest.question_count ?? 0,
          manageTest.coding_count ?? 0,
        );
        const allowMcq = activeFormat !== "coding_only";
        const allowCoding = activeFormat !== "mcq_only";
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setManageTest(null)}>
          <div onClick={(e) => e.stopPropagation()} className="custom-scrollbar max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-elevated space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-lg font-bold">{manageTest.title}</h2>
                  <Badge variant={activeFormat === "coding_only" ? "info" : activeFormat === "mcq_only" ? "outline" : "secondary"} className="text-[10px]">
                    {TEST_FORMAT_LABELS[activeFormat]}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Auto-calculated Total Marks: <strong className="text-foreground">{manageTest.total_marks} pts</strong> &middot; {linkedQuestions.length} assigned &middot; {sections.length} section(s)
                </p>
              </div>
              <button type="button" onClick={() => setManageTest(null)} className="rounded p-1 hover:bg-elevated"><X className="h-4 w-4" /></button>
            </div>

            {/* SECTIONS BUILDER (Available for all tests, ideal for MCQ + Coding) */}
            <div className="rounded-lg border border-border bg-background/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">Sections Builder</h3>
                <span className="text-[11px] text-muted-foreground">Add, rename, reorder, delete &amp; set optional duration per section.</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  placeholder="Section name (e.g., Aptitude, Coding Round)"
                  className="h-8 flex-1 min-w-[180px] text-xs"
                />
                <Input
                  type="number"
                  min={1}
                  max={360}
                  value={newSectionDuration}
                  onChange={(e) => setNewSectionDuration(e.target.value)}
                  placeholder="Min (opt.)"
                  className="h-8 w-28 text-xs"
                />
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={savingSection} onClick={() => void handleCreateSection()}>
                  <Plus className="h-3.5 w-3.5" /> Add Section
                </Button>
              </div>
              {sections.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {sections.map((sec, sIdx) => {
                    const secItems = linkedQuestions.filter((l) => l.section_id === sec.id);
                    const secMarks = secItems.reduce((sum, l) => sum + Number(l.marks || 0), 0);
                    return (
                      <div key={sec.id} className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs">
                        {editingSectionId === sec.id ? (
                          <div className="flex flex-1 items-center gap-1.5">
                            <Input value={editingSectionTitle} onChange={(e) => setEditingSectionTitle(e.target.value)} className="h-7 text-xs" />
                            <Input type="number" min={1} max={360} value={editingSectionDuration} onChange={(e) => setEditingSectionDuration(e.target.value)} placeholder="min" className="h-7 w-16 text-xs" />
                            <Button type="button" size="sm" variant="forest" className="h-7 px-2 text-[11px]" onClick={() => void handleSaveSectionEdit(sec)}>Save</Button>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">{sec.title}</div>
                            <div className="text-[10px] text-muted-foreground tabular-nums">
                              {secItems.length} item(s) &middot; {secMarks} pts
                              {sec.duration_minutes ? ` · ${sec.duration_minutes}m` : ""}
                            </div>
                          </div>
                        )}
                        {editingSectionId !== sec.id && (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button type="button" title="Move up" onClick={() => void handleMoveSection(sIdx, -1)} className="rounded p-1 hover:bg-elevated"><ArrowUp className="h-3 w-3" /></button>
                            <button type="button" title="Move down" onClick={() => void handleMoveSection(sIdx, 1)} className="rounded p-1 hover:bg-elevated"><ArrowDown className="h-3 w-3" /></button>
                            <button type="button" title="Rename section" onClick={() => { setEditingSectionId(sec.id); setEditingSectionTitle(sec.title); setEditingSectionDuration(sec.duration_minutes ? String(sec.duration_minutes) : ""); }} className="rounded p-1 hover:bg-elevated"><Pencil className="h-3 w-3" /></button>
                            <button type="button" title="Delete section" onClick={() => void handleDeleteSection(sec.id)} className="rounded p-1 text-destructive hover:bg-elevated"><Trash2 className="h-3 w-3" /></button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assigned Questions &amp; Coding Problems</h3>
                {linkedQuestions.length === 0 ? (
                  <p className="rounded border border-dashed border-border p-6 text-center text-xs text-muted-foreground">Select items from the right panel to add them to this test.</p>
                ) : (
                  <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                    {linkedQuestions.map((lq, idx) => (
                      <div key={lq.id} className="flex items-start justify-between gap-2 rounded-lg border border-border bg-background/50 p-2.5 text-xs">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-medium text-foreground">
                            #{idx + 1} {lq.coding_problems ? `[CODING] ${lq.coding_problems.title}` : lq.questions?.prompt}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                            <span>{lq.marks} pts {lq.negative_marks > 0 ? `· -${lq.negative_marks}` : ""}</span>
                            {sections.length > 0 && (
                              <select
                                value={lq.section_id ?? ""}
                                onChange={(e) => void handleChangeLinkedSection(lq.id, e.target.value)}
                                className="h-6 rounded border border-input bg-surface px-1.5 text-[10px] text-foreground"
                              >
                                <option value="">Unsectioned</option>
                                {sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                              </select>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button type="button" onClick={() => void handleReorder(idx, -1)} className="rounded p-1 hover:bg-elevated"><ArrowUp className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => void handleReorder(idx, 1)} className="rounded p-1 hover:bg-elevated"><ArrowDown className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => void handleRemoveLinked(lq.id)} className="rounded p-1 text-destructive hover:bg-elevated"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Add From Bank</h3>
                  <div className="flex items-center gap-2">
                    {sections.length > 0 && (
                      <select
                        value={assignSectionId}
                        onChange={(e) => setAssignSectionId(e.target.value)}
                        aria-label="Target section"
                        className="h-8 rounded-md border border-input bg-surface px-2 text-[11px] text-foreground"
                      >
                        <option value="">No section</option>
                        {sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                      </select>
                    )}
                    <Button variant="forest" size="sm" disabled={selectedQIds.length + selectedCIds.length === 0} onClick={() => void handleAssignSelected()}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Add ({selectedQIds.length + selectedCIds.length})
                    </Button>
                  </div>
                </div>
                {allowMcq && (
                  <div className="max-h-[200px] space-y-1.5 overflow-y-auto rounded-lg border border-border p-2">
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground px-1">MCQ / Objective Questions ({bankQuestions.length})</div>
                    {bankQuestions.map((q) => (
                      <label key={q.id} className="flex cursor-pointer items-center gap-2 rounded p-1.5 text-xs hover:bg-elevated">
                        <input type="checkbox" checked={selectedQIds.includes(q.id)} onChange={(e) => setSelectedQIds((prev) => e.target.checked ? [...prev, q.id] : prev.filter((x) => x !== q.id))} className="accent-primary" />
                        <span className="truncate flex-1">{q.prompt}</span>
                        <Badge variant="outline" className="text-[10px] shrink-0">{q.default_marks}m</Badge>
                      </label>
                    ))}
                  </div>
                )}
                {allowCoding && (
                  <div className="max-h-[200px] space-y-1.5 overflow-y-auto rounded-lg border border-border p-2">
                    <div className="flex items-center gap-1 text-[10px] font-semibold uppercase text-muted-foreground px-1"><Code2 className="h-3 w-3" /> Coding Problems ({codingProblems.length})</div>
                    {codingProblems.map((cp) => (
                      <label key={cp.id} className="flex cursor-pointer items-center gap-2 rounded p-1.5 text-xs hover:bg-elevated">
                        <input type="checkbox" checked={selectedCIds.includes(cp.id)} onChange={(e) => setSelectedCIds((prev) => e.target.checked ? [...prev, cp.id] : prev.filter((x) => x !== cp.id))} className="accent-primary" />
                        <span className="truncate flex-1">{cp.title}</span>
                        <Badge variant="secondary" className="text-[10px] shrink-0">{cp.total_marks}m</Badge>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ADD QUESTION MODAL */}
      {qModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setQModalOpen(false)}>
          <form onSubmit={handleCreateQuestion} onClick={(e) => e.stopPropagation()} className="custom-scrollbar max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-elevated space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-3"><h2 className="font-heading text-lg font-bold">Add Question</h2><button type="button" onClick={() => setQModalOpen(false)}><X className="h-4 w-4" /></button></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>Type</Label><select value={qForm.question_type} onChange={(e) => setQForm({ ...qForm, question_type: e.target.value })} className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs">{MOCK_QUESTION_TYPES.map((qt) => <option key={qt} value={qt}>{QUESTION_TYPE_LABELS[qt] ?? qt}</option>)}</select></div>
              <div><Label>Subject</Label><Input value={qForm.subject} onChange={(e) => setQForm({ ...qForm, subject: e.target.value })} placeholder="Java, SQL, OS..." /></div>
              <div><Label>Difficulty</Label><select value={qForm.difficulty} onChange={(e) => setQForm({ ...qForm, difficulty: e.target.value })} className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs">{MOCK_DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
            </div>
            <div><Label>Question Prompt *</Label><Textarea required rows={3} value={qForm.prompt} onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })} /></div>
            {["single_mcq", "multi_mcq", "true_false"].includes(qForm.question_type) && (
              <div className="space-y-2">
                <Label>Options (check correct answer(s))</Label>
                {qForm.options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input type="checkbox" checked={opt.is_correct} onChange={(e) => setQForm({ ...qForm, options: qForm.options.map((o, i) => i === idx ? { ...o, is_correct: e.target.checked } : qForm.question_type === "single_mcq" ? { ...o, is_correct: false } : o) })} className="accent-primary" />
                    <Input value={opt.option_text} onChange={(e) => setQForm({ ...qForm, options: qForm.options.map((o, i) => i === idx ? { ...o, option_text: e.target.value } : o) })} placeholder={`Option ${idx + 1}`} />
                  </div>
                ))}
              </div>
            )}
            {!["single_mcq", "multi_mcq", "true_false"].includes(qForm.question_type) && (
              <div><Label>Expected Answer (for auto-grading, separate alternatives with |)</Label><Input value={qForm.correct_answer_text} onChange={(e) => setQForm({ ...qForm, correct_answer_text: e.target.value })} /></div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>Marks</Label><Input type="number" step="0.5" min={0.5} value={qForm.default_marks} onChange={(e) => setQForm({ ...qForm, default_marks: Number(e.target.value) })} /></div>
              <div><Label>Negative Marks</Label><Input type="number" step="0.25" min={0} value={qForm.default_negative_marks} onChange={(e) => setQForm({ ...qForm, default_negative_marks: Number(e.target.value) })} /></div>
            </div>
            <div><Label>Explanation</Label><Textarea rows={2} value={qForm.explanation} onChange={(e) => setQForm({ ...qForm, explanation: e.target.value })} /></div>
            <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setQModalOpen(false)}>Cancel</Button><Button type="submit" variant="forest" disabled={savingQ}>Save Question</Button></div>
          </form>
        </div>
      )}

      {/* CSV / JSON IMPORT MODAL */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setImportOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl rounded-xl border border-border bg-surface p-5 space-y-3">
            <h2 className="font-heading text-lg font-bold">Import Questions (JSON or CSV)</h2>
            <p className="text-xs text-muted-foreground">CSV columns: <code>prompt,subject,difficulty,marks,correct_answer_text,opt1,opt2,opt3,opt4</code>. Duplicates are skipped automatically.</p>
            <Textarea rows={8} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder='[{"prompt":"What is ACID?","subject":"DBMS","question_type":"short_answer","difficulty":"easy","default_marks":2,"correct_answer_text":"Atomicity Consistency Isolation Durability"}]' className="font-mono text-xs" />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setImportOpen(false)}>Cancel</Button><Button variant="forest" disabled={importing} onClick={() => void handleImportQuestions()}>{importing && <Loader2 className="h-4 w-4 animate-spin" />}Import Questions</Button></div>
          </div>
        </div>
      )}
    </div>
  );
}
