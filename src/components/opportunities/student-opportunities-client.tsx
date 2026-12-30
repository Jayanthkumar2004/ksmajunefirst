"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  GraduationCap,
  MapPin,
  Search,
  Star,
  Trophy,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/dashboard/empty-state";
import {
  CATEGORY_LABELS,
  getEffectiveStatus,
  isOpportunityExpired,
  safeExternalUrl,
  STATUS_LABELS,
  STUDENT_FILTER_GROUPS,
  WORK_MODE_LABELS,
  type Opportunity,
  type OpportunityStatus,
} from "@/lib/opportunities";
import { formatDate } from "@/lib/utils";

const PAGE_SIZE = 12;

function getStatusClasses(status: OpportunityStatus): string {
  switch (status) {
    case "open":
      return "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "closing_soon":
    case "pending_verification":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "expired":
    case "closed":
      return "border-destructive/30 bg-destructive/10 text-destructive";
    case "upcoming":
    default:
      return "border-border bg-elevated text-foreground/80";
  }
}

function getStatusDot(status: OpportunityStatus): string {
  switch (status) {
    case "open":
      return "bg-emerald-500";
    case "closing_soon":
    case "pending_verification":
      return "bg-amber-500";
    case "expired":
    case "closed":
      return "bg-destructive";
    case "upcoming":
    default:
      return "bg-muted-foreground";
  }
}

function isEventCategory(category: Opportunity["category"]): boolean {
  return (
    category === "hackathon" ||
    category === "coding_contest" ||
    category === "coding_competition" ||
    category === "workshop" ||
    category === "technical_event"
  );
}

function trackOpportunityClick(opportunityId: string, clickType: "apply" | "register" | "source" | "details") {
  if (!opportunityId || opportunityId === "preview") return;
  try {
    void fetch(`/api/opportunities/${opportunityId}/click`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clickType }),
      keepalive: true,
    }).catch(() => null);
  } catch {
    // Never interrupt external navigation
  }
}

function CompanyAvatar({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const safeLogo = safeExternalUrl(logoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  if (safeLogo && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={safeLogo}
        alt={name}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className="h-11 w-11 shrink-0 rounded-xl border border-border bg-background object-contain p-1.5"
      />
    );
  }

  const initials = name
    .replace(/[–—-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 font-heading text-sm font-bold text-primary">
      {initials || "OP"}
    </div>
  );
}

export function StudentOpportunitiesClient({
  initialItems,
  migrationRequired = false,
}: {
  initialItems: Opportunity[];
  migrationRequired?: boolean;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"latest" | "deadline" | "upcoming">("latest");
  const [showExpired, setShowExpired] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Opportunity | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
      setPage(1);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!selected) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selected]);

  const companyOptions = useMemo(() => {
    const set = new Set<string>();
    for (const opp of initialItems) {
      if (opp.company_name.trim()) set.add(opp.company_name.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [initialItems]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    for (const opp of initialItems) {
      if (opp.location?.trim()) set.add(opp.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [initialItems]);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    const group = STUDENT_FILTER_GROUPS.find((g) => g.key === activeFilter);

    const list = initialItems.filter((opp) => {
      if (!showExpired && isOpportunityExpired(opp, nowMs)) return false;
      if (activeFilter === "featured" && !opp.is_featured) return false;
      if (activeFilter === "batch_2027") {
        const b = (opp.graduation_batch ?? "").toLowerCase();
        if (!b.includes("2027") && !b.includes("all batch") && !b.includes("current")) return false;
      }
      if (group?.categories && !group.categories.includes(opp.category)) return false;
      if (group?.workMode && opp.work_mode !== group.workMode) return false;
      if (batchFilter !== "all") {
        const b = (opp.graduation_batch ?? "").toLowerCase();
        if (!b.includes(batchFilter.toLowerCase()) && !b.includes("all batch")) return false;
      }
      if (companyFilter !== "all" && opp.company_name.trim() !== companyFilter) return false;
      if (locationFilter !== "all" && (opp.location ?? "").trim() !== locationFilter) return false;
      if (debouncedQuery) {
        const hay = [
          opp.title,
          opp.company_name,
          CATEGORY_LABELS[opp.category] ?? opp.category,
          opp.location ?? "",
          opp.qualification ?? "",
          opp.graduation_batch ?? "",
          ...(opp.required_skills ?? []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(debouncedQuery)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === "latest" && a.is_featured !== b.is_featured) {
        return a.is_featured ? -1 : 1;
      }
      if (sortBy === "deadline") {
        const ad = a.application_deadline
          ? new Date(a.application_deadline).getTime()
          : Number.POSITIVE_INFINITY;
        const bd = b.application_deadline
          ? new Date(b.application_deadline).getTime()
          : Number.POSITIVE_INFINITY;
        return ad - bd;
      }
      if (sortBy === "upcoming") {
        const ae = a.event_date ? new Date(a.event_date).getTime() : Number.POSITIVE_INFINITY;
        const be = b.event_date ? new Date(b.event_date).getTime() : Number.POSITIVE_INFINITY;
        return ae - be;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [initialItems, activeFilter, batchFilter, companyFilter, locationFilter, debouncedQuery, sortBy, showExpired]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const expiredCount = useMemo(() => {
    const nowMs = Date.now();
    return initialItems.filter((opp) => isOpportunityExpired(opp, nowMs)).length;
  }, [initialItems]);

  if (migrationRequired) {
    return (
      <EmptyState
        title="Opportunities are being configured"
        description="Please ask an administrator to run the 0015_opportunities.sql database migration to enable live opportunities."
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Opportunities
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Verified jobs, internships, hackathons, contests, and workshops curated for you.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium tabular-nums text-foreground">
            {filtered.length} active {filtered.length === 1 ? "listing" : "listings"}
          </span>
          {expiredCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowExpired((v) => !v);
                setPage(1);
              }}
              className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
            >
              {showExpired ? "Hide Closed" : `Closed (${expiredCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Search + Sort Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search role, company, skill, or location..."
            className="h-10 rounded-lg bg-surface pl-9 text-sm"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as "latest" | "deadline" | "upcoming");
            setPage(1);
          }}
          aria-label="Sort opportunities"
          className="h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring sm:w-52"
        >
          <option value="latest">Sort: Latest</option>
          <option value="deadline">Sort: Deadline Soonest</option>
          <option value="upcoming">Sort: Upcoming Events</option>
        </select>
      </div>

      {/* Edge-to-edge swipeable filter pills on mobile */}
      <div className="-mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="custom-scrollbar flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1.5">
          {[
            ...STUDENT_FILTER_GROUPS,
            { key: "batch_2027", label: "2027 Graduates" },
            { key: "featured", label: "Featured" },
          ].map((group) => {
            const active = activeFilter === group.key;
            return (
              <button
                key={group.key}
                type="button"
                onClick={() => {
                  setActiveFilter(group.key);
                  setPage(1);
                }}
                className={
                  active
                    ? "shrink-0 snap-start rounded-full border border-primary bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground shadow-sm transition-colors"
                    : "shrink-0 snap-start rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/30 hover:bg-elevated hover:text-foreground"
                }
              >
                {group.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Secondary Filters: Batch, Company, Location */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <select
          value={batchFilter}
          onChange={(e) => {
            setBatchFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by graduation batch"
          className="h-9 rounded-lg border border-input bg-surface px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="all">All Batches</option>
          <option value="2027">2027 Batch</option>
          <option value="2026">2026 Batch</option>
          <option value="2028">2028 Batch</option>
          <option value="Current">Current Students</option>
        </select>
        <select
          value={companyFilter}
          onChange={(e) => {
            setCompanyFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by company"
          className="h-9 rounded-lg border border-input bg-surface px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="all">All Companies</option>
          {companyOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={locationFilter}
          onChange={(e) => {
            setLocationFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by location"
          className="h-9 rounded-lg border border-input bg-surface px-3 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="all">All Locations</option>
          {locationOptions.map((loc) => (
            <option key={loc} value={loc}>
              {loc}
            </option>
          ))}
        </select>
      </div>

      {/* Opportunity Cards — 1-col mobile, balanced 2-col tablet/desktop */}
      {pageItems.length === 0 ? (
        <EmptyState
          title="No matching opportunities"
          description="Try clearing a filter or searching with different keywords. Verified listings are updated regularly."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pageItems.map((opp) => {
            const effectiveStatus = getEffectiveStatus(opp);
            const expired = isOpportunityExpired(opp);
            const applyUrl = safeExternalUrl(opp.application_url);
            const eventLike = isEventCategory(opp.category);
            const visibleSkills = opp.required_skills.slice(0, 3);
            const extraSkills = Math.max(0, opp.required_skills.length - visibleSkills.length);

            return (
              <article
                key={opp.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-all hover:border-primary/40 hover:shadow-sm"
              >
                {/* Top Strip: Category & Status */}
                <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-elevated/30 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {CATEGORY_LABELS[opp.category] ?? opp.category}
                    </span>
                    {opp.is_featured && (
                      <span
                        title="Featured"
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                      >
                        <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" strokeWidth={1.75} />
                        Featured
                      </span>
                    )}
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getStatusClasses(effectiveStatus)}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${getStatusDot(effectiveStatus)}`} />
                    {STATUS_LABELS[effectiveStatus]}
                  </span>
                </div>

                {/* Main Body */}
                <div className="flex flex-1 flex-col gap-3.5 p-4 sm:p-5">
                  <div className="flex items-start gap-3.5">
                    <CompanyAvatar name={opp.company_name} logoUrl={opp.logo_url} />
                    <div className="min-w-0 flex-1">
                      <h2 className="line-clamp-2 font-heading text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-primary">
                        {opp.title}
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate">{opp.company_name}</span>
                        {opp.is_verified && (
                          <BadgeCheck
                            className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                            aria-label="Verified opportunity"
                          />
                        )}
                      </p>
                    </div>
                  </div>

                  <p className="line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">
                    {opp.description}
                  </p>

                  {/* Compact Structured Meta Grid */}
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-background/50 p-3 text-xs sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                      <span className="truncate text-foreground/90">
                        {opp.location || WORK_MODE_LABELS[opp.work_mode]}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                      <span className="text-foreground/90">
                        {WORK_MODE_LABELS[opp.work_mode] ?? opp.work_mode}
                      </span>
                    </div>
                    {opp.application_deadline && (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                        <span className="truncate tabular-nums text-foreground/90">
                          Due {formatDate(opp.application_deadline)}
                        </span>
                      </div>
                    )}
                    {opp.event_date ? (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                        <span className="truncate tabular-nums text-foreground/90">
                          {formatDate(opp.event_date)}
                        </span>
                      </div>
                    ) : opp.graduation_batch ? (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <GraduationCap className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                        <span className="truncate text-foreground/90">
                          Batch: {opp.graduation_batch}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Highlight strip + single clean skills row */}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {visibleSkills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border border-border bg-elevated/60 px-2 py-0.5 text-[11px] font-medium text-foreground/85"
                        >
                          {skill}
                        </span>
                      ))}
                      {extraSkills > 0 && (
                        <span className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          +{extraSkills} more
                        </span>
                      )}
                    </div>
                    {opp.salary_stipend && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <Trophy className="h-3 w-3" />
                        {opp.salary_stipend}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Footer — equal-width touch targets on mobile */}
                <div className="grid grid-cols-2 gap-2.5 border-t border-border/70 bg-elevated/20 p-3.5 sm:flex sm:items-center sm:justify-between sm:px-5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      trackOpportunityClick(opp.id, "details");
                      setSelected(opp);
                    }}
                    className="h-9 w-full sm:w-auto sm:px-4"
                  >
                    View Details
                  </Button>
                  {applyUrl && !expired ? (
                    <Button
                      variant="forest"
                      size="sm"
                      asChild
                      className="h-9 w-full sm:w-auto sm:px-5"
                    >
                      <a
                        href={applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackOpportunityClick(opp.id, eventLike ? "register" : "apply")
                        }
                      >
                        {eventLike ? "Register Now" : "Apply Now"}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" disabled className="h-9 w-full sm:w-auto">
                      {expired ? "Closed" : "Unavailable"}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground sm:flex-row">
          <span className="tabular-nums">
            Page {safePage} of {totalPages} &middot; {filtered.length} total
          </span>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 sm:flex-none"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 sm:flex-none"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {selected && (
        <OpportunityDetailModal opportunity={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

export function OpportunityDetailModal({
  opportunity: opp,
  onClose,
}: {
  opportunity: Opportunity;
  onClose: () => void;
}) {
  const effectiveStatus = getEffectiveStatus(opp);
  const expired = isOpportunityExpired(opp);
  const applyUrl = safeExternalUrl(opp.application_url);
  const sourceUrl = safeExternalUrl(opp.source_url);
  const eventLike = isEventCategory(opp.category);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-elevated sm:max-h-[88vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile sheet drag handle */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-border" />
        </div>

        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3.5 pt-3 sm:px-6 sm:pt-5">
          <div className="flex min-w-0 items-start gap-3">
            <CompanyAvatar name={opp.company_name} logoUrl={opp.logo_url} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="text-[10px]">
                  {CATEGORY_LABELS[opp.category] ?? opp.category}
                </Badge>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${getStatusClasses(effectiveStatus)}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${getStatusDot(effectiveStatus)}`} />
                  {STATUS_LABELS[effectiveStatus]}
                </span>
                {opp.is_verified && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                    <BadgeCheck className="h-3 w-3" /> Verified
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 font-heading text-lg font-bold leading-snug text-foreground sm:text-xl">
                {opp.title}
              </h3>
              <p className="text-xs text-muted-foreground sm:text-sm">{opp.company_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-elevated hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="custom-scrollbar flex-1 space-y-5 overflow-y-auto px-4 py-4 text-sm sm:px-6 sm:py-5">
          <p className="whitespace-pre-line leading-relaxed text-foreground/90">{opp.description}</p>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-background/60 p-4 text-xs sm:grid-cols-2">
            <div>
              <span className="text-muted-foreground">Location</span>
              <p className="mt-0.5 font-medium text-foreground">{opp.location || "Not specified"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Work Mode</span>
              <p className="mt-0.5 font-medium text-foreground">
                {WORK_MODE_LABELS[opp.work_mode] ?? opp.work_mode}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">Qualification</span>
              <p className="mt-0.5 font-medium text-foreground">{opp.qualification || "Not specified"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Eligible Batches</span>
              <p className="mt-0.5 font-medium text-foreground">
                {opp.graduation_batch || "Check official portal"}
              </p>
            </div>
            {opp.salary_stipend && (
              <div>
                <span className="text-muted-foreground">Compensation / Prize</span>
                <p className="mt-0.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  {opp.salary_stipend}
                </p>
              </div>
            )}
            {opp.registration_start_date && (
              <div>
                <span className="text-muted-foreground">Registration Opens</span>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatDate(opp.registration_start_date)}
                </p>
              </div>
            )}
            {opp.application_deadline && (
              <div>
                <span className="text-muted-foreground">Application Deadline</span>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatDate(opp.application_deadline)}
                </p>
              </div>
            )}
            {opp.event_date && (
              <div>
                <span className="text-muted-foreground">Event Date</span>
                <p className="mt-0.5 font-medium tabular-nums text-foreground">
                  {formatDate(opp.event_date)}
                </p>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">Posted</span>
              <p className="mt-0.5 font-medium tabular-nums text-foreground">
                {formatDate(opp.created_at)}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">Last Verified</span>
              <p className="mt-0.5 font-medium tabular-nums text-foreground">
                {opp.last_verified_at ? formatDate(opp.last_verified_at) : "Pending verification"}
              </p>
            </div>
          </div>

          {opp.eligibility && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Eligibility Criteria
              </h4>
              <p className="text-sm leading-relaxed text-foreground/90">{opp.eligibility}</p>
            </div>
          )}

          {opp.required_skills.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Required Skills & Tracks
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {opp.required_skills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md border border-border bg-elevated/70 px-2.5 py-1 text-xs font-medium text-foreground/90"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center justify-center sm:justify-start">
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackOpportunityClick(opp.id, "source")}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                Source Listing <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">Official listing</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <Button variant="outline" onClick={onClose} className="h-10 sm:h-9">
              Close
            </Button>
            {applyUrl && !expired ? (
              <Button variant="forest" asChild className="h-10 sm:h-9">
                <a
                  href={applyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackOpportunityClick(opp.id, eventLike ? "register" : "apply")
                  }
                >
                  {eventLike ? "Register Now" : "Apply Now"}
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            ) : (
              <Button variant="secondary" disabled className="h-10 sm:h-9">
                {expired ? "Closed" : "Unavailable"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
