import { z } from "zod";

export const OPPORTUNITY_CATEGORIES = [
  "job",
  "off_campus_drive",
  "internship",
  "hackathon",
  "coding_competition",
  "coding_contest",
  "workshop",
  "technical_event",
  "scholarship",
  "training_placement",
] as const;

export type OpportunityCategory = (typeof OPPORTUNITY_CATEGORIES)[number];

export const OPPORTUNITY_WORK_MODES = ["remote", "hybrid", "on_site"] as const;
export type OpportunityWorkMode = (typeof OPPORTUNITY_WORK_MODES)[number];

export const OPPORTUNITY_STATUSES = [
  "open",
  "upcoming",
  "closing_soon",
  "pending_verification",
  "expired",
  "closed",
] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export interface Opportunity {
  id: string;
  external_ref?: string | null;
  title: string;
  company_name: string;
  category: OpportunityCategory;
  description: string;
  eligibility: string | null;
  required_skills: string[];
  qualification: string | null;
  graduation_batch: string | null;
  location: string | null;
  work_mode: OpportunityWorkMode;
  salary_stipend: string | null;
  application_url: string | null;
  source_url: string | null;
  registration_start_date: string | null;
  application_deadline: string | null;
  event_date: string | null;
  logo_url: string | null;
  is_featured: boolean;
  is_verified: boolean;
  is_published: boolean;
  is_enabled: boolean;
  status: OpportunityStatus;
  last_verified_at: string | null;
  clicks_count?: number;
  unique_clicks_count?: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  job: "Full-time Job",
  off_campus_drive: "Off-Campus Drive",
  internship: "Internship",
  hackathon: "Hackathon",
  coding_competition: "Coding Competition",
  coding_contest: "Coding Contest",
  workshop: "Workshop",
  technical_event: "Technical Event",
  scholarship: "Scholarship",
  training_placement: "Training & Placement",
};

export const WORK_MODE_LABELS: Record<OpportunityWorkMode, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  on_site: "On-site",
};

export const STATUS_LABELS: Record<OpportunityStatus, string> = {
  open: "Open",
  upcoming: "Upcoming",
  closing_soon: "Closing Soon",
  pending_verification: "Pending Verification",
  expired: "Expired",
  closed: "Closed",
};

export const STUDENT_FILTER_GROUPS: Array<{
  key: string;
  label: string;
  categories?: OpportunityCategory[];
  workMode?: OpportunityWorkMode;
}> = [
  { key: "all", label: "All" },
  { key: "jobs", label: "Jobs", categories: ["job", "off_campus_drive", "training_placement"] },
  { key: "internships", label: "Internships", categories: ["internship"] },
  { key: "hackathons", label: "Hackathons", categories: ["hackathon"] },
  { key: "contests", label: "Coding Contests", categories: ["coding_contest", "coding_competition"] },
  { key: "workshops", label: "Workshops", categories: ["workshop", "technical_event"] },
  { key: "scholarships", label: "Scholarships", categories: ["scholarship"] },
  { key: "remote", label: "Remote", workMode: "remote" },
  { key: "on_site", label: "On-site", workMode: "on_site" },
  { key: "hybrid", label: "Hybrid", workMode: "hybrid" },
];

export const OPPORTUNITY_PUBLIC_SELECT =
  "id, title, company_name, category, description, eligibility, required_skills, qualification, graduation_batch, location, work_mode, salary_stipend, application_url, source_url, registration_start_date, application_deadline, event_date, logo_url, is_featured, is_verified, is_published, is_enabled, status, last_verified_at, created_at, updated_at";

export const OPPORTUNITY_ADMIN_SELECT = `${OPPORTUNITY_PUBLIC_SELECT}, clicks_count, unique_clicks_count`;

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isOpportunityExpired(opp: Pick<Opportunity, "status" | "application_deadline" | "event_date">, nowMs = Date.now()): boolean {
  if (opp.status === "expired" || opp.status === "closed") return true;
  if (opp.application_deadline) {
    const dl = new Date(opp.application_deadline).getTime();
    if (!Number.isNaN(dl) && dl < nowMs) return true;
  } else if (opp.event_date) {
    const ev = new Date(opp.event_date).getTime();
    // Treat an event with no separate deadline as expired only once its event day has passed by 24h.
    if (!Number.isNaN(ev) && ev + 24 * 60 * 60 * 1000 < nowMs) return true;
  }
  return false;
}

export function getEffectiveStatus(
  opp: Pick<Opportunity, "status" | "application_deadline" | "event_date" | "registration_start_date">,
  nowMs = Date.now(),
): OpportunityStatus {
  if (isOpportunityExpired(opp, nowMs)) return opp.status === "closed" ? "closed" : "expired";
  if (opp.status === "pending_verification") return "pending_verification";
  if (opp.registration_start_date) {
    const start = new Date(opp.registration_start_date).getTime();
    if (!Number.isNaN(start) && start > nowMs) return "upcoming";
  }
  if (opp.application_deadline) {
    const dl = new Date(opp.application_deadline).getTime();
    if (!Number.isNaN(dl) && dl - nowMs <= 7 * 24 * 60 * 60 * 1000) return "closing_soon";
  }
  return opp.status;
}

const optionalUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .nullable()
  .or(z.literal(""))
  .refine(
    (val) => {
      if (!val) return true;
      return safeExternalUrl(val) !== null;
    },
    { message: "Must be a valid http:// or https:// URL" },
  );

const optionalDateSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .refine(
    (val) => {
      if (!val) return true;
      return !Number.isNaN(new Date(val).getTime());
    },
    { message: "Invalid date/time" },
  );

export const opportunitySchema = z
  .object({
    title: z.string().trim().min(2, "Opportunity title is required").max(180),
    company_name: z.string().trim().min(2, "Company or organizer name is required").max(140),
    category: z.enum(OPPORTUNITY_CATEGORIES),
    description: z.string().trim().min(5, "Short description is required").max(4000),
    eligibility: z.string().trim().max(1500).optional().nullable().or(z.literal("")),
    required_skills: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    qualification: z.string().trim().max(300).optional().nullable().or(z.literal("")),
    graduation_batch: z.string().trim().max(120).optional().nullable().or(z.literal("")),
    location: z.string().trim().max(200).optional().nullable().or(z.literal("")),
    work_mode: z.enum(OPPORTUNITY_WORK_MODES).default("remote"),
    salary_stipend: z.string().trim().max(120).optional().nullable().or(z.literal("")),
    application_url: optionalUrlSchema,
    source_url: optionalUrlSchema,
    registration_start_date: optionalDateSchema,
    application_deadline: optionalDateSchema,
    event_date: optionalDateSchema,
    logo_url: optionalUrlSchema,
    is_featured: z.boolean().default(false),
    is_verified: z.boolean().default(false),
    is_published: z.boolean().default(false),
    is_enabled: z.boolean().default(true),
    status: z.enum(OPPORTUNITY_STATUSES).default("upcoming"),
    last_verified_at: optionalDateSchema,
  })
  .superRefine((val, ctx) => {
    const isEventLike =
      val.category === "hackathon" ||
      val.category === "coding_contest" ||
      val.category === "coding_competition" ||
      val.category === "workshop" ||
      val.category === "technical_event";
    if (isEventLike && !val.event_date && val.is_published) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["event_date"],
        message: "Event date is required when publishing an event or hackathon.",
      });
    }
    if (val.is_published && !val.application_url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["application_url"],
        message: "Official application/registration URL is required before publishing.",
      });
    }
  });

export function normalizeOpportunityPayload(data: z.infer<typeof opportunitySchema>) {
  const toIsoOrNull = (v?: string | null) => {
    if (!v || !v.trim()) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  const cleanStr = (v?: string | null) => (v && v.trim() ? v.trim() : null);

  return {
    title: data.title,
    company_name: data.company_name,
    category: data.category,
    description: data.description,
    eligibility: cleanStr(data.eligibility),
    required_skills: Array.from(new Set(data.required_skills.map((s) => s.trim()).filter(Boolean))),
    qualification: cleanStr(data.qualification),
    graduation_batch: cleanStr(data.graduation_batch),
    location: cleanStr(data.location),
    work_mode: data.work_mode,
    salary_stipend: cleanStr(data.salary_stipend),
    application_url: safeExternalUrl(data.application_url),
    source_url: safeExternalUrl(data.source_url),
    registration_start_date: toIsoOrNull(data.registration_start_date),
    application_deadline: toIsoOrNull(data.application_deadline),
    event_date: toIsoOrNull(data.event_date),
    logo_url: safeExternalUrl(data.logo_url),
    is_featured: data.is_featured,
    is_verified: data.is_verified,
    is_published: data.is_published,
    is_enabled: data.is_enabled,
    status: data.status,
    last_verified_at:
      toIsoOrNull(data.last_verified_at) ?? (data.is_verified ? new Date().toISOString() : null),
  };
}
