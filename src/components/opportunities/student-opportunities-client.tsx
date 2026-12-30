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
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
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

function getStatusBadgeVariant(
  status: OpportunityStatus,
): "success" | "warning" | "destructive" | "secondary" | "outline" {
  switch (status) {
    case "open":
      return "success";
    case "closing_soon":
    case "pending_verification":
      return "warning";
    case "expired":
    case "closed":
      return "destructive";
    case "upcoming":
    default:
      return "secondary";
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
        className="h-10 w-10 shrink-0 rounded-lg border border-border bg-surface object-contain p-1"
      />
    );
  }

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-accent text-xs font-semibold text-primary">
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
  const [sortBy, setSortBy] = useState<"latest" | "deadline" | "upcoming">("latest");
  const [showExpired, setShowExpired] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Opportunity | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim().toLowerCase());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    const group = STUDENT_FILTER_GROUPS.find((g) => g.key === activeFilter);

    const list = initialItems.filter((opp) => {
      if (!showExpired && isOpportunityExpired(opp, nowMs)) return false;
      if (group?.categories && !group.categories.includes(opp.category)) return false;
      if (group?.workMode && opp.work_mode !== group.workMode) return false;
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
  }, [initialItems, activeFilter, debouncedQuery, sortBy, showExpired]);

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
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Opportunities
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verified jobs, internships, hackathons, contests, workshops, and scholarships.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="tabular-nums">
            {filtered.length} {filtered.length === 1 ? "listing" : "listings"}
          </Badge>
          {expiredCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowExpired((v) => !v);
                setPage(1);
              }}
              className="rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-elevated"
            >
              {showExpired ? "Hide Expired" : `Show Expired (${expiredCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Search & Sort Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title, company, skill, or category..."
            className="pl-9"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as "latest" | "deadline" | "upcoming");
            setPage(1);
          }}
          aria-label="Sort opportunities"
          className="h-9 rounded-md border border-input bg-surface px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="latest">Latest Opportunities</option>
          <option value="deadline">Deadline Approaching</option>
          <option value="upcoming">Upcoming Events</option>
        </select>
      </div>

      {/* Category & Mode Filter Pills */}
      <div className="custom-scrollbar flex gap-2 overflow-x-auto pb-1">
        {STUDENT_FILTER_GROUPS.map((group) => {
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
                  ? "shrink-0 rounded-md border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors"
                  : "shrink-0 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
              }
            >
              {group.label}
            </button>
          );
        })}
      </div>

      {/* Listings Grid */}
      {pageItems.length === 0 ? (
        <EmptyState
          title="No matching opportunities"
          description="Try clearing a filter or searching with different keywords. New verified opportunities are added regularly."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pageItems.map((opp) => {
            const effectiveStatus = getEffectiveStatus(opp);
            const expired = isOpportunityExpired(opp);
            const applyUrl = safeExternalUrl(opp.application_url);
            const isEventLike =
              opp.category === "hackathon" ||
              opp.category === "coding_contest" ||
              opp.category === "coding_competition" ||
              opp.category === "workshop" ||
              opp.category === "technical_event";

            return (
              <Card
                key={opp.id}
                className="flex flex-col border-border bg-surface transition-colors hover:border-primary/40"
              >
                <CardHeader className="space-y-3 p-4 pb-3">
                  <div className="flex items-start gap-3">
                    <CompanyAvatar name={opp.company_name} logoUrl={opp.logo_url} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {CATEGORY_LABELS[opp.category] ?? opp.category}
                        </Badge>
                        <Badge variant={getStatusBadgeVariant(effectiveStatus)} className="text-[10px]">
                          {STATUS_LABELS[effectiveStatus]}
                        </Badge>
                        {opp.is_featured && (
                          <Badge variant="secondary" className="gap-1 text-[10px]">
                            <Sparkles className="h-2.5 w-2.5" /> Featured
                          </Badge>
                        )}
                      </div>
                      <h2 className="mt-1.5 line-clamp-2 font-heading text-base font-semibold leading-snug text-foreground">
                        {opp.title}
                      </h2>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                        <span className="truncate">{opp.company_name}</span>
                        {opp.is_verified && (
                          <BadgeCheck
                            className="h-3.5 w-3.5 shrink-0 text-success"
                            aria-label="Verified opportunity"
                          />
                        )}
                      </p>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 space-y-3 p-4 pt-0">
                  <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                    {opp.description}
                  </p>

                  <div className="space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {opp.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate max-w-[180px]">{opp.location}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5 shrink-0" />
                        {WORK_MODE_LABELS[opp.work_mode] ?? opp.work_mode}
                      </span>
                    </div>

                    {opp.salary_stipend && (
                      <div className="font-medium text-foreground">{opp.salary_stipend}</div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {opp.application_deadline && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          Deadline: {formatDate(opp.application_deadline)}
                        </span>
                      )}
                      {opp.event_date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 shrink-0" />
                          Event: {formatDate(opp.event_date)}
                        </span>
                      )}
                    </div>

                    {(opp.graduation_batch || opp.qualification) && (
                      <div className="flex items-center gap-1">
                        <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {[opp.qualification, opp.graduation_batch ? `Batch: ${opp.graduation_batch}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    )}
                  </div>

                  {opp.required_skills.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {opp.required_skills.slice(0, 5).map((skill) => (
                        <Badge key={skill} variant="secondary" className="text-[10px] font-normal">
                          {skill}
                        </Badge>
                      ))}
                      {opp.required_skills.length > 5 && (
                        <Badge variant="outline" className="text-[10px] font-normal">
                          +{opp.required_skills.length - 5}
                        </Badge>
                      )}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="flex items-center justify-between gap-2 border-t border-border p-3.5">
                  <Button variant="outline" size="sm" onClick={() => setSelected(opp)}>
                    Details
                  </Button>
                  {applyUrl && !expired ? (
                    <Button variant="forest" size="sm" asChild>
                      <a href={applyUrl} target="_blank" rel="noopener noreferrer">
                        {isEventLike ? "Register Now" : "Apply Now"}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" disabled>
                      {expired ? "Closed" : "Link Unavailable"}
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
          <span>
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Details Modal */}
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
  const isEventLike =
    opp.category === "hackathon" ||
    opp.category === "coding_contest" ||
    opp.category === "coding_competition" ||
    opp.category === "workshop" ||
    opp.category === "technical_event";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="custom-scrollbar max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-surface p-5 shadow-elevated sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <CompanyAvatar name={opp.company_name} logoUrl={opp.logo_url} />
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline">{CATEGORY_LABELS[opp.category] ?? opp.category}</Badge>
                <Badge variant={getStatusBadgeVariant(effectiveStatus)}>
                  {STATUS_LABELS[effectiveStatus]}
                </Badge>
                {opp.is_verified && (
                  <Badge variant="success" className="gap-1">
                    <BadgeCheck className="h-3 w-3" /> Verified
                  </Badge>
                )}
              </div>
              <h3 className="mt-2 font-heading text-xl font-bold text-foreground">{opp.title}</h3>
              <p className="text-sm text-muted-foreground">{opp.company_name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-elevated hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-sm">
          <p className="whitespace-pre-line leading-relaxed text-foreground/90">{opp.description}</p>

          <div className="grid gap-3 rounded-lg border border-border bg-background/60 p-4 text-xs sm:grid-cols-2">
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
                <p className="mt-0.5 font-medium text-foreground">{opp.salary_stipend}</p>
              </div>
            )}
            {opp.registration_start_date && (
              <div>
                <span className="text-muted-foreground">Registration Opens</span>
                <p className="mt-0.5 font-medium text-foreground">
                  {formatDate(opp.registration_start_date)}
                </p>
              </div>
            )}
            {opp.application_deadline && (
              <div>
                <span className="text-muted-foreground">Application Deadline</span>
                <p className="mt-0.5 font-medium text-foreground">
                  {formatDate(opp.application_deadline)}
                </p>
              </div>
            )}
            {opp.event_date && (
              <div>
                <span className="text-muted-foreground">Event Date</span>
                <p className="mt-0.5 font-medium text-foreground">{formatDate(opp.event_date)}</p>
              </div>
            )}
            <div>
              <span className="text-muted-foreground">Posted</span>
              <p className="mt-0.5 font-medium text-foreground">{formatDate(opp.created_at)}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Last Verified</span>
              <p className="mt-0.5 font-medium text-foreground">
                {opp.last_verified_at ? formatDate(opp.last_verified_at) : "Pending verification"}
              </p>
            </div>
          </div>

          {opp.eligibility && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Eligibility Criteria
              </h4>
              <p className="mt-1 text-sm text-foreground/90">{opp.eligibility}</p>
            </div>
          )}

          {opp.required_skills.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Required Skills & Tracks
              </h4>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {opp.required_skills.map((skill) => (
                  <Badge key={skill} variant="secondary">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex items-center gap-3 text-xs">
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
              >
                Source Listing <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {applyUrl && !expired ? (
              <Button variant="forest" asChild>
                <a href={applyUrl} target="_blank" rel="noopener noreferrer">
                  {isEventLike ? "Register Now" : "Apply Now"}
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            ) : (
              <Button variant="secondary" disabled>
                {expired ? "Opportunity Closed" : "Link Unavailable"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
