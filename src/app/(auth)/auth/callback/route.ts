import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getHomeRouteForRoles } from "@/lib/supabase/middleware";
import type { UserRole } from "@/types/domain";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  if (nextParam && nextParam.startsWith("/")) {
    return NextResponse.redirect(`${origin}${nextParam}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const { data: roleRows } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  const roles = ((roleRows ?? []) as Array<{ role: UserRole }>).map((r) => r.role);
  const target = getHomeRouteForRoles(roles.length > 0 ? roles : ["student"]);

  return NextResponse.redirect(`${origin}${target}`);
}
