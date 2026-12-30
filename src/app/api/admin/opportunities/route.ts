import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  normalizeOpportunityPayload,
  opportunitySchema,
  OPPORTUNITY_ADMIN_SELECT,
  OPPORTUNITY_PUBLIC_SELECT,
} from "@/lib/opportunities";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 100);
  const category = searchParams.get("category") || "all";
  const status = searchParams.get("status") || "all";
  const published = searchParams.get("published") || "all";
  const sort = searchParams.get("sort") || "created_desc";
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(searchParams.get("pageSize") || 15) || 15));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const admin = createSupabaseAdminClient();
  const runListQuery = (selectCols: string) => {
    let query = admin
      .from("opportunities")
      .select(selectCols, { count: "exact" });

    if (q) {
      const safe = q.replace(/[%,()]/g, " ");
      query = query.or(`title.ilike.%${safe}%,company_name.ilike.%${safe}%,location.ilike.%${safe}%`);
    }
    if (category !== "all") query = query.eq("category", category);
    if (status !== "all") query = query.eq("status", status);
    if (published === "published") query = query.eq("is_published", true);
    if (published === "draft") query = query.eq("is_published", false);

    if (sort === "deadline_asc") {
      query = query.order("application_deadline", { ascending: true, nullsFirst: false });
    } else if (sort === "event_asc") {
      query = query.order("event_date", { ascending: true, nullsFirst: false });
    } else if (sort === "created_asc") {
      query = query.order("created_at", { ascending: true });
    } else if (sort === "clicks_desc") {
      query = query.order("clicks_count", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }
    return query.range(from, to);
  };

  let res = await runListQuery(OPPORTUNITY_ADMIN_SELECT);
  if (isMissingSchemaError(res.error) && /(clicks_count|unique_clicks_count)/i.test(res.error?.message ?? "")) {
    res = await runListQuery(OPPORTUNITY_PUBLIC_SELECT);
  }

  const { data, count, error } = res;
  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: "Opportunities table not migrated yet. Run 0015_opportunities.sql in Supabase SQL Editor.", migrationRequired: true, items: [], total: 0 },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    items: data ?? [],
    total: count ?? 0,
    page,
    pageSize,
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = opportunitySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const payload = normalizeOpportunityPayload(parsed.data);
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("opportunities")
    .insert({ ...payload, created_by: auth.ctx.userId })
    .select(OPPORTUNITY_PUBLIC_SELECT)
    .single();

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: "Run supabase/migrations/0015_opportunities.sql in Supabase SQL Editor first." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "opportunity.create",
    entityType: "opportunity",
    entityId: (data as { id: string }).id,
    newValues: { title: payload.title, company_name: payload.company_name, category: payload.category, is_published: payload.is_published },
  });

  return NextResponse.json({ item: data }, { status: 201 });
}
