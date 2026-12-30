import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RefreshRow {
  id: string;
  title: string;
  company_name: string;
  application_url: string | null;
  application_deadline: string | null;
  event_date: string | null;
  status: string;
  is_published: boolean;
}

export async function POST() {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("opportunities")
    .select("id, title, company_name, application_url, application_deadline, event_date, status, is_published")
    .limit(1000);

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        { error: "Run supabase/migrations/0015_opportunities.sql first." },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const rows = (data ?? []) as RefreshRow[];
  const nowMs = Date.now();
  const expiredIds: string[] = [];

  for (const row of rows) {
    if (row.status === "expired" || row.status === "closed") continue;
    let isExp = false;
    if (row.application_deadline) {
      const dl = new Date(row.application_deadline).getTime();
      if (!Number.isNaN(dl) && dl < nowMs) isExp = true;
    } else if (row.event_date) {
      const ev = new Date(row.event_date).getTime();
      if (!Number.isNaN(ev) && ev + 24 * 60 * 60 * 1000 < nowMs) isExp = true;
    }
    if (isExp) expiredIds.push(row.id);
  }

  if (expiredIds.length > 0) {
    await admin
      .from("opportunities")
      .update({ status: "expired" })
      .in("id", expiredIds);
  }

  // Detect potential duplicates by normalized application URL or title+company
  const seenUrls = new Map<string, string>();
  const seenTitleCompany = new Map<string, string>();
  const duplicatePairs: Array<{ duplicateId: string; matchesId: string; reason: string }> = [];

  for (const row of rows) {
    const tcKey = `${row.title.trim().toLowerCase()}||${row.company_name.trim().toLowerCase()}`;
    const prevTc = seenTitleCompany.get(tcKey);
    if (prevTc) {
      duplicatePairs.push({ duplicateId: row.id, matchesId: prevTc, reason: "title+company" });
    } else {
      seenTitleCompany.set(tcKey, row.id);
    }

    if (row.application_url) {
      const normUrl = row.application_url.trim().toLowerCase().replace(/\/+$/, "");
      const prevUrl = seenUrls.get(normUrl);
      if (prevUrl && prevUrl !== prevTc) {
        duplicatePairs.push({ duplicateId: row.id, matchesId: prevUrl, reason: "application_url" });
      } else if (!prevUrl) {
        seenUrls.set(normUrl, row.id);
      }
    }
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "opportunity.refresh",
    entityType: "opportunity",
    metadata: {
      checked: rows.length,
      markedExpired: expiredIds.length,
      duplicatesFound: duplicatePairs.length,
    },
  });

  return NextResponse.json({
    checked: rows.length,
    markedExpired: expiredIds.length,
    duplicatesFound: duplicatePairs.length,
    duplicates: duplicatePairs.slice(0, 20),
    pendingVerification: rows.filter((r) => r.status === "pending_verification").length,
    refreshedAt: new Date().toISOString(),
  });
}
