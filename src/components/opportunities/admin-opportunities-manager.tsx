"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MousePointerClick,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OpportunityDetailModal } from "@/components/opportunities/student-opportunities-client";
import {
  CATEGORY_LABELS,
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_STATUSES,
  OPPORTUNITY_WORK_MODES,
  STATUS_LABELS,
  WORK_MODE_LABELS,
  type Opportunity,
  type OpportunityCategory,
  type OpportunityStatus,
  type OpportunityWorkMode,
} from "@/lib/opportunities";
import { formatDate } from "@/lib/utils";

const PAGE_SIZE = 15;

interface FormState {
  title: string;
  company_name: string;
  category: OpportunityCategory;
  description: string;
  eligibility: string;
  required_skills: string;
  qualification: string;
  graduation_batch: string;
  location: string;
  work_mode: OpportunityWorkMode;
  salary_stipend: string;
  application_url: string;
  source_url: string;
  registration_start_date: string;
  application_deadline: string;
  event_date: string;
  logo_url: string;
  is_featured: boolean;
  is_verified: boolean;
  is_published: boolean;
  is_enabled: boolean;
  status: OpportunityStatus;
}

const EMPTY_FORM: FormState = {
  title: "",
  company_name: "",
  category: "job",
  description: "",
  eligibility: "",
  required_skills: "",
  qualification: "",
  graduation_batch: "",
  location: "",
  work_mode: "remote",
  salary_stipend: "",
  application_url: "",
  source_url: "",
  registration_start_date: "",
  application_deadline: "",
  event_date: "",
  logo_url: "",
  is_featured: false,
  is_verified: false,
  is_published: false,
  is_enabled: true,
  status: "upcoming",
};

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toFormState(opp: Opportunity): FormState {
  return {
    title: opp.title,
    company_name: opp.company_name,
    category: opp.category,
    description: opp.description,
    eligibility: opp.eligibility ?? "",
    required_skills: (opp.required_skills ?? []).join(", "),
    qualification: opp.qualification ?? "",
    graduation_batch: opp.graduation_batch ?? "",
    location: opp.location ?? "",
    work_mode: opp.work_mode,
    salary_stipend: opp.salary_stipend ?? "",
    application_url: opp.application_url ?? "",
    source_url: opp.source_url ?? "",
    registration_start_date: toLocalDateTimeInput(opp.registration_start_date),
    application_deadline: toLocalDateTimeInput(opp.application_deadline),
    event_date: toLocalDateTimeInput(opp.event_date),
    logo_url: opp.logo_url ?? "",
    is_featured: opp.is_featured,
    is_verified: opp.is_verified,
    is_published: opp.is_published,
    is_enabled: opp.is_enabled,
    status: opp.status,
  };
}

function toApiPayload(form: FormState) {
  const toIso = (val: string) => {
    if (!val.trim()) return null;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  return {
    ...form,
    required_skills: form.required_skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    registration_start_date: toIso(form.registration_start_date),
    application_deadline: toIso(form.application_deadline),
    event_date: toIso(form.event_date),
  };
}

function getStatusVariant(
  status: OpportunityStatus,
): "success" | "warning" | "destructive" | "secondary" {
  if (status === "open") return "success";
  if (status === "closing_soon" || status === "pending_verification") return "warning";
  if (status === "expired" || status === "closed") return "destructive";
  return "secondary";
}

export function AdminOpportunitiesManager({
  initialItems,
  initialTotal,
  migrationRequired = false,
  clicksMigrationRequired = false,
}: {
  initialItems: Opportunity[];
  initialTotal: number;
  migrationRequired?: boolean;
  clicksMigrationRequired?: boolean;
}) {
  const [items, setItems] = useState<Opportunity[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loadingList, setLoadingList] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [publishedFilter, setPublishedFilter] = useState("all");
  const [sort, setSort] = useState("created_desc");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<Opportunity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Opportunity | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const fetchList = useCallback(async () => {
    if (migrationRequired) return;
    setLoadingList(true);
    try {
      const sp = new URLSearchParams({
        q: query,
        category: categoryFilter,
        status: statusFilter,
        published: publishedFilter,
        sort,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      const res = await fetch(`/api/admin/opportunities?${sp.toString()}`);
      const data = (await res.json()) as {
        items?: Opportunity[];
        total?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not load opportunities");
        return;
      }
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch {
      toast.error("Network error loading opportunities");
    } finally {
      setLoadingList(false);
    }
  }, [migrationRequired, query, categoryFilter, statusFilter, publishedFilter, sort, page]);

  // Refetch only when filters/search/sort/page change (skip initial SSR load)
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (!hydrated) {
      setHydrated(true);
      return;
    }
    void fetchList();
  }, [fetchList, hydrated]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (opp: Opportunity) => {
    setEditingId(opp.id);
    setForm(toFormState(opp));
    setModalOpen(true);
  };

  const buildPreviewFromForm = (): Opportunity => ({
    id: editingId ?? "preview",
    ...toApiPayload(form),
    location: form.location || null,
    eligibility: form.eligibility || null,
    qualification: form.qualification || null,
    graduation_batch: form.graduation_batch || null,
    salary_stipend: form.salary_stipend || null,
    application_url: form.application_url || null,
    source_url: form.source_url || null,
    logo_url: form.logo_url || null,
    last_verified_at: form.is_verified ? new Date().toISOString() : null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editingId ? `/api/admin/opportunities/${editingId}` : "/api/admin/opportunities";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toApiPayload(form)),
      });
      const data = (await res.json()) as { item?: Opportunity; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Failed to save opportunity");
        return;
      }
      toast.success(editingId ? "Opportunity updated" : "Opportunity created");
      setModalOpen(false);
      void fetchList();
    } catch {
      toast.error("Network error while saving");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAction = async (
    id: string,
    action: "toggle_publish" | "toggle_enabled" | "toggle_featured" | "toggle_verified" | "mark_expired" | "duplicate",
    successMsg: string,
  ) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/opportunities/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { item?: Opportunity; error?: string };
      if (!res.ok) {
        toast.error(data.error || "Action failed");
        return;
      }
      toast.success(successMsg);
      void fetchList();
    } catch {
      toast.error("Network error");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/opportunities/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast.error(data.error || "Delete failed");
        return;
      }
      toast.success("Opportunity deleted");
      setDeleteTarget(null);
      void fetchList();
    } catch {
      toast.error("Network error");
    } finally {
      setDeleting(false);
    }
  };

  const handleRefreshOpportunities = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/opportunities/refresh", { method: "POST" });
      const data = (await res.json()) as {
        checked?: number;
        markedExpired?: number;
        duplicatesFound?: number;
        pendingVerification?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error(data.error || "Could not refresh opportunities");
        return;
      }
      toast.success(
        `Checked ${data.checked ?? 0} listings · ${data.markedExpired ?? 0} expired · ${data.duplicatesFound ?? 0} duplicates · ${data.pendingVerification ?? 0} pending verification`,
      );
      void fetchList();
    } catch {
      toast.error("Network error refreshing opportunities");
    } finally {
      setRefreshing(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Opportunities Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Create, verify, publish, and manage jobs, internships, hackathons, contests, and scholarships.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={handleRefreshOpportunities}
            disabled={migrationRequired || refreshing}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh Opportunities
          </Button>
          <Button variant="forest" onClick={openCreate} disabled={migrationRequired}>
            <Plus className="h-4 w-4" /> Add Opportunity
          </Button>
        </div>
      </div>

      {migrationRequired && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>
            <div className="font-semibold text-foreground">Database migration required</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Run <code className="rounded bg-elevated px-1 py-0.5">supabase/migrations/0015_opportunities.sql</code> in the Supabase SQL Editor to create the opportunities table, RLS policies, performance indexes, and verified starter listings.
            </p>
          </div>
        </div>
      )}

      {clicksMigrationRequired && !migrationRequired && (
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3.5 text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div className="text-muted-foreground">
            Run <code className="rounded bg-elevated px-1 py-0.5 text-foreground">supabase/migrations/0016_opportunity_clicks.sql</code> in Supabase SQL Editor to activate live Register/Apply click counts.
          </div>
        </div>
      )}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, company..."
              className="pl-9"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          >
            <option value="all">All Categories</option>
            {OPPORTUNITY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          >
            <option value="all">All Statuses</option>
            {OPPORTUNITY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            value={publishedFilter}
            onChange={(e) => {
              setPublishedFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by publication"
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          >
            <option value="all">All Visibility</option>
            <option value="published">Published</option>
            <option value="draft">Draft / Hidden</option>
          </select>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            aria-label="Sort opportunities"
            className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground"
          >
            <option value="created_desc">Newest First</option>
            <option value="created_asc">Oldest First</option>
            <option value="deadline_asc">Deadline Soonest</option>
            <option value="event_asc">Event Soonest</option>
            <option value="clicks_desc">Most Clicked</option>
          </select>
        </CardContent>
      </Card>

      {/* Table (Desktop) + Stacked Cards (Mobile) */}
      <Card className="overflow-hidden">
        {/* Mobile Card View */}
        <div className="divide-y divide-border md:hidden">
          {loadingList ? (
            <div className="px-4 py-10 text-center text-muted-foreground">
              <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              No opportunities found. Click &ldquo;Add Opportunity&rdquo; to create one.
            </div>
          ) : (
            items.map((opp) => {
              const busy = busyId === opp.id;
              return (
                <div key={opp.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium text-foreground">
                        <span className="truncate text-sm">{opp.title}</span>
                        {opp.is_featured && <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />}
                        {opp.is_verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-success" />}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {opp.company_name} &middot; {CATEGORY_LABELS[opp.category] ?? opp.category}
                      </p>
                    </div>
                    <Badge variant={opp.is_published ? "success" : "secondary"} className="shrink-0 text-[10px]">
                      {opp.is_published ? "Published" : "Draft"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <Badge variant={getStatusVariant(opp.status)} className="text-[10px]">
                      {STATUS_LABELS[opp.status]}
                    </Badge>
                    <span className="inline-flex items-center gap-1 rounded border border-border bg-elevated/50 px-1.5 py-0.5 font-medium tabular-nums text-foreground">
                      <MousePointerClick className="h-3 w-3 text-primary" />
                      {opp.clicks_count ?? 0} clicks ({opp.unique_clicks_count ?? 0} members)
                    </span>
                    <span>{opp.location || WORK_MODE_LABELS[opp.work_mode]}</span>
                    {opp.application_deadline && (
                      <span className="tabular-nums">Due {formatDate(opp.application_deadline)}</span>
                    )}
                    {!opp.is_enabled && <span className="text-destructive">Disabled</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      className="h-8 gap-1 px-2.5 text-xs"
                      onClick={() => setPreviewItem(opp)}
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      className="h-8 gap-1 px-2.5 text-xs"
                      onClick={() => openEdit(opp)}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <button
                      type="button"
                      disabled={busy}
                      title={opp.is_published ? "Unpublish" : "Publish"}
                      onClick={() =>
                        void handleQuickAction(
                          opp.id,
                          "toggle_publish",
                          opp.is_published ? "Unpublished" : "Published to students",
                        )
                      }
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-elevated hover:text-primary"
                    >
                      {opp.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <BadgeCheck className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title={opp.is_enabled ? "Disable" : "Enable"}
                      onClick={() =>
                        void handleQuickAction(opp.id, "toggle_enabled", opp.is_enabled ? "Disabled" : "Enabled")
                      }
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-elevated"
                    >
                      <Power className={`h-3.5 w-3.5 ${opp.is_enabled ? "text-success" : "text-destructive"}`} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title={opp.is_featured ? "Unfeature" : "Mark Featured"}
                      onClick={() =>
                        void handleQuickAction(
                          opp.id,
                          "toggle_featured",
                          opp.is_featured ? "Removed from featured" : "Marked as featured",
                        )
                      }
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-elevated"
                    >
                      <Star className={`h-3.5 w-3.5 ${opp.is_featured ? "fill-warning text-warning" : ""}`} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title="Duplicate"
                      onClick={() =>
                        void handleQuickAction(opp.id, "duplicate", "Opportunity duplicated as draft")
                      }
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-elevated"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title="Delete"
                      onClick={() => setDeleteTarget(opp)}
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-elevated hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-elevated/50 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Deadline</th>
                <th className="px-4 py-3 font-medium">Clicks</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Published</th>
                <th className="px-4 py-3 font-medium">Created</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loadingList ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                    No opportunities found. Click &ldquo;Add Opportunity&rdquo; to create one.
                  </td>
                </tr>
              ) : (
                items.map((opp) => {
                  const busy = busyId === opp.id;
                  return (
                    <tr key={opp.id} className="transition-colors hover:bg-elevated/40">
                      <td className="max-w-[220px] px-4 py-3">
                        <div className="flex items-center gap-1.5 font-medium text-foreground">
                          <span className="truncate">{opp.title}</span>
                          {opp.is_featured && (
                            <span title="Featured">
                              <Star className="h-3.5 w-3.5 shrink-0 fill-warning text-warning" />
                            </span>
                          )}
                          {opp.is_verified && (
                            <span title="Verified">
                              <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-success" />
                            </span>
                          )}
                        </div>
                        {!opp.is_enabled && (
                          <span className="text-[10px] text-destructive">Disabled</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                        {CATEGORY_LABELS[opp.category] ?? opp.category}
                      </td>
                      <td className="max-w-[160px] truncate px-4 py-3 text-foreground/90">
                        {opp.company_name}
                      </td>
                      <td className="max-w-[140px] truncate px-4 py-3 text-muted-foreground">
                        {opp.location || WORK_MODE_LABELS[opp.work_mode]}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground tabular-nums">
                        {formatDate(opp.application_deadline)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                        <div className="inline-flex items-center gap-1 font-medium text-foreground">
                          <MousePointerClick className="h-3.5 w-3.5 text-primary" />
                          {opp.clicks_count ?? 0}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {opp.unique_clicks_count ?? 0} members
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={getStatusVariant(opp.status)} className="text-[10px]">
                          {STATUS_LABELS[opp.status]}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant={opp.is_published ? "success" : "secondary"} className="text-[10px]">
                          {opp.is_published ? "Published" : "Draft"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-muted-foreground tabular-nums">
                        {formatDate(opp.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={busy}
                            title="Preview"
                            onClick={() => setPreviewItem(opp)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Edit"
                            onClick={() => openEdit(opp)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title={opp.is_published ? "Unpublish" : "Publish"}
                            onClick={() =>
                              void handleQuickAction(
                                opp.id,
                                "toggle_publish",
                                opp.is_published ? "Unpublished" : "Published to students",
                              )
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-primary"
                          >
                            {opp.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <BadgeCheck className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title={opp.is_enabled ? "Disable" : "Enable"}
                            onClick={() =>
                              void handleQuickAction(
                                opp.id,
                                "toggle_enabled",
                                opp.is_enabled ? "Disabled" : "Enabled",
                              )
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
                          >
                            <Power className={`h-3.5 w-3.5 ${opp.is_enabled ? "text-success" : "text-destructive"}`} />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title={opp.is_featured ? "Unfeature" : "Mark Featured"}
                            onClick={() =>
                              void handleQuickAction(
                                opp.id,
                                "toggle_featured",
                                opp.is_featured ? "Removed from featured" : "Marked as featured",
                              )
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-warning"
                          >
                            <Star className={`h-3.5 w-3.5 ${opp.is_featured ? "fill-warning text-warning" : ""}`} />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title={opp.is_verified ? "Remove Verified" : "Mark Verified"}
                            onClick={() =>
                              void handleQuickAction(
                                opp.id,
                                "toggle_verified",
                                opp.is_verified ? "Verification removed" : "Marked verified",
                              )
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-success"
                          >
                            <BadgeCheck className={`h-3.5 w-3.5 ${opp.is_verified ? "text-success" : ""}`} />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Mark Expired"
                            onClick={() =>
                              void handleQuickAction(opp.id, "mark_expired", "Marked as expired")
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-destructive"
                          >
                            <Clock className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Duplicate"
                            onClick={() =>
                              void handleQuickAction(opp.id, "duplicate", "Opportunity duplicated as draft")
                            }
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title="Delete"
                            onClick={() => setDeleteTarget(opp)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
          <span className="tabular-nums">
            Showing {items.length} of {total} &middot; Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loadingList}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loadingList}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="custom-scrollbar max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-elevated sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="font-heading text-lg font-bold text-foreground">
                {editingId ? "Edit Opportunity" : "Add Opportunity"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="opp-title">Opportunity Title *</Label>
                <Input
                  id="opp-title"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., AI Research Intern (R15075)"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-company">Company / Organizer *</Label>
                <Input
                  id="opp-company"
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  placeholder="e.g., Proofpoint"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-category">Category *</Label>
                <select
                  id="opp-category"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as OpportunityCategory })
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-foreground"
                >
                  {OPPORTUNITY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="opp-desc">Description *</Label>
                <Textarea
                  id="opp-desc"
                  required
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Concise summary of the opportunity, tracks, or responsibilities..."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="opp-eligibility">Eligibility Criteria</Label>
                <Textarea
                  id="opp-eligibility"
                  rows={2}
                  value={form.eligibility}
                  onChange={(e) => setForm({ ...form, eligibility: e.target.value })}
                  placeholder="Streams, minimum GPA, team size rules..."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="opp-skills">Required Skills (comma-separated)</Label>
                <Input
                  id="opp-skills"
                  value={form.required_skills}
                  onChange={(e) => setForm({ ...form, required_skills: e.target.value })}
                  placeholder="DSA, SQL, Python, React, REST APIs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-qual">Qualification</Label>
                <Input
                  id="opp-qual"
                  value={form.qualification}
                  onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                  placeholder="e.g., B.Tech / M.Tech / MCA"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-batch">Graduation Batch</Label>
                <Input
                  id="opp-batch"
                  value={form.graduation_batch}
                  onChange={(e) => setForm({ ...form, graduation_batch: e.target.value })}
                  placeholder="e.g., 2026, 2027, All Batches"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-location">Location</Label>
                <Input
                  id="opp-location"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="e.g., Hyderabad, Telangana"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-mode">Work Mode</Label>
                <select
                  id="opp-mode"
                  value={form.work_mode}
                  onChange={(e) =>
                    setForm({ ...form, work_mode: e.target.value as OpportunityWorkMode })
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-foreground"
                >
                  {OPPORTUNITY_WORK_MODES.map((m) => (
                    <option key={m} value={m}>
                      {WORK_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-salary">Salary / Stipend / Prize</Label>
                <Input
                  id="opp-salary"
                  value={form.salary_stipend}
                  onChange={(e) => setForm({ ...form, salary_stipend: e.target.value })}
                  placeholder="e.g., ₹1,00,000+ Prize Pool"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-status">Status</Label>
                <select
                  id="opp-status"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as OpportunityStatus })}
                  className="h-9 w-full rounded-md border border-input bg-surface px-3 text-sm text-foreground"
                >
                  {OPPORTUNITY_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-apply-url">Application / Registration URL</Label>
                <Input
                  id="opp-apply-url"
                  type="url"
                  value={form.application_url}
                  onChange={(e) => setForm({ ...form, application_url: e.target.value })}
                  placeholder="https://official-careers-page..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-source-url">Source URL</Label>
                <Input
                  id="opp-source-url"
                  type="url"
                  value={form.source_url}
                  onChange={(e) => setForm({ ...form, source_url: e.target.value })}
                  placeholder="https://source-listing..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-reg-start">Registration Start Date</Label>
                <Input
                  id="opp-reg-start"
                  type="datetime-local"
                  value={form.registration_start_date}
                  onChange={(e) => setForm({ ...form, registration_start_date: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-deadline">Application Deadline</Label>
                <Input
                  id="opp-deadline"
                  type="datetime-local"
                  value={form.application_deadline}
                  onChange={(e) => setForm({ ...form, application_deadline: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-event-date">Event Date (Hackathons / Events)</Label>
                <Input
                  id="opp-event-date"
                  type="datetime-local"
                  value={form.event_date}
                  onChange={(e) => setForm({ ...form, event_date: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="opp-logo">Logo URL (Optional)</Label>
                <Input
                  id="opp-logo"
                  type="url"
                  value={form.logo_url}
                  onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
                  placeholder="https://..."
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 rounded-lg border border-border bg-background/50 p-3 text-xs sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                    className="h-4 w-4 accent-primary"
                  />
                  Published (Visible to students)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_enabled}
                    onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })}
                    className="h-4 w-4 accent-primary"
                  />
                  Enabled
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_verified}
                    onChange={(e) => setForm({ ...form, is_verified: e.target.checked })}
                    className="h-4 w-4 accent-primary"
                  />
                  Verified
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={form.is_featured}
                    onChange={(e) => setForm({ ...form, is_featured: e.target.checked })}
                    className="h-4 w-4 accent-primary"
                  />
                  Featured
                </label>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreviewItem(buildPreviewFromForm())}
              >
                <Eye className="h-4 w-4" /> Preview
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="forest" disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingId ? "Save Changes" : "Create Opportunity"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <OpportunityDetailModal opportunity={previewItem} onClose={() => setPreviewItem(null)} />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-border bg-surface p-5 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-heading text-lg font-bold text-foreground">Delete Opportunity?</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Permanently remove <strong className="text-foreground">{deleteTarget.title}</strong> ({deleteTarget.company_name})? This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDeleteConfirm} disabled={deleting}>
                {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
