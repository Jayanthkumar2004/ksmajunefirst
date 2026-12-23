import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  let status: "online" | "offline" = "online";
  try {
    const raw = await request.text();
    if (raw) {
      const parsed = JSON.parse(raw) as { status?: string };
      if (parsed.status === "offline") status = "offline";
    }
  } catch {
    status = "online";
  }

  const nowIso = new Date().toISOString();
  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("user_presence").upsert(
    {
      user_id: user.id,
      is_online: status === "online",
      last_seen_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    if (isMissingSchemaError(error)) {
      return NextResponse.json({ ok: false, migrationRequired: true }, { status: 200 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, is_online: status === "online", last_seen_at: nowIso });
}
