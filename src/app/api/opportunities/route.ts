import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  isOpportunityExpired,
  OPPORTUNITY_PUBLIC_SELECT,
  STUDENT_FILTER_GROUPS,
  type Opportunity,
} from "@/lib/opportunities";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "student", "instructor", "mentor"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  const filter = searchParams.get("filter") || "all";
  const sort = searchParams.get("sort") || "latest";
  const showExpired = searchParams.get("showExpired") === "1";
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(36, Math.max(1, Number(searchParams.get("pageSize") || 12) || 12));

  const supabase = createSupabaseServerClient();
  let query = supabase
    .from("opportunities")
    .select(OPPORTUNITY_PUBLIC_SELECT)
    .eq("is_published", true)
    .eq("is_enabled", true);

  const group = STUDENT_FILTER_GROUPS.find((g) => g.key === filter);
  if (group?.categories && group.categories.length > 0) {
    query = query.in("category", group.categories);
  }
  if (group?.workMode) {
    query = query.eq("work_mode", group.workMode);
  }

  const { data, error } = await query.limit(200);
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ items: [], total: 0, page, pageSize, migrationRequired: true });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const nowMs = Date.now();
  let items = ((data ?? []) as Opportunity[]).filter((opp) => {
    if (!showExpired && isOpportunityExpired(opp, nowMs)) return false;
    if (!q) return true;
    const hay = [
      opp.title,
      opp.company_name,
      opp.category,
      opp.location ?? "",
      opp.qualification ?? "",
      opp.graduation_batch ?? "",
      ...(opp.required_skills ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  items = items.sort((a, b) => {
    if (a.is_featured !== b.is_featured && sort === "latest") {
      return a.is_featured ? -1 : 1;
    }
    if (sort === "deadline") {
      const ad = a.application_deadline ? new Date(a.application_deadline).getTime() : Number.POSITIVE_INFINITY;
      const bd = b.application_deadline ? new Date(b.application_deadline).getTime() : Number.POSITIVE_INFINITY;
      return ad - bd;
    }
    if (sort === "upcoming") {
      const ae = a.event_date ? new Date(a.event_date).getTime() : Number.POSITIVE_INFINITY;
      const be = b.event_date ? new Date(b.event_date).getTime() : Number.POSITIVE_INFINITY;
      return ae - be;
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const total = items.length;
  const start = (page - 1) * pageSize;
  const paged = items.slice(start, start + pageSize);

  return NextResponse.json({
    items: paged,
    total,
    page,
    pageSize,
  });
}
