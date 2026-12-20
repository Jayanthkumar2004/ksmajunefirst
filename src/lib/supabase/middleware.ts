import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import type { UserRole } from "@/types/domain";

const ROLE_PREFIX_MAP: Array<{ prefix: string; allowed: UserRole[] }> = [
  { prefix: "/admin/settings", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/audit-logs", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/staff", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/courses", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/modules", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/question-bank", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/exams", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/coding", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/assignments", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/results", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/meetings", allowed: ["super_admin", "admin", "instructor", "mentor"] },
  { prefix: "/admin/weak-areas", allowed: ["super_admin", "admin", "instructor", "mentor"] },
  { prefix: "/admin/students", allowed: ["super_admin", "admin", "instructor", "mentor"] },
  { prefix: "/admin/practice-tests", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/sql", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/admin/community", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/notifications", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/reports", allowed: ["super_admin", "admin"] },
  { prefix: "/admin/leaderboard", allowed: ["super_admin", "admin"] },
  { prefix: "/admin", allowed: ["super_admin", "admin"] },
  { prefix: "/instructor", allowed: ["super_admin", "admin", "instructor"] },
  { prefix: "/mentor", allowed: ["super_admin", "admin", "mentor"] },
  { prefix: "/student", allowed: ["super_admin", "admin", "student"] },
];

export function getHomeRouteForRoles(roles: UserRole[]): string {
  if (roles.includes("super_admin") || roles.includes("admin")) return "/admin";
  if (roles.includes("instructor")) return "/instructor";
  if (roles.includes("mentor")) return "/mentor";
  return "/student";
}

export async function updateSession(request: NextRequest) {
  // Always strip internal verified-auth headers from incoming client requests so they can never be spoofed.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-ks-verified-uid");
  requestHeaders.delete("x-ks-verified-email");
  requestHeaders.delete("x-ks-verified-roles");
  requestHeaders.delete("x-ks-verified-profile");

  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const pathname = request.nextUrl.pathname;
  const matchedGuard = ROLE_PREFIX_MAP.find((entry) => pathname.startsWith(entry.prefix));

  // If Supabase is not configured yet, let public pages render cleanly and block protected areas gracefully.
  if (!isSupabaseConfigured()) {
    if (matchedGuard) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("setup", "supabase-required");
      return NextResponse.redirect(url);
    }
    return response;
  }

  // Skip remote Supabase auth.getUser() on public/non-protected routes when no auth cookie is present.
  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));
  if (!matchedGuard && !hasAuthCookie) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({
            request: { headers: requestHeaders },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (matchedGuard && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (matchedGuard && user) {
    const [roleRes, profRes] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      supabase
        .from("profiles")
        .select(
          "id, email, full_name, phone, avatar_url, bio, learning_goals, is_active, status, suspension_reason, banned_until, created_at, updated_at",
        )
        .eq("id", user.id)
        .single(),
    ]);

    const prof = profRes.data as {
      id: string;
      email: string;
      full_name: string;
      phone: string | null;
      avatar_url: string | null;
      bio: string | null;
      learning_goals: string | null;
      is_active?: boolean;
      status?: string;
      suspension_reason?: string | null;
      banned_until?: string | null;
      created_at: string;
      updated_at: string;
    } | null;

    const isTempExpired =
      prof?.status === "suspended" &&
      prof.banned_until &&
      new Date(prof.banned_until).getTime() < Date.now();

    if (
      prof &&
      !isTempExpired &&
      (prof.is_active === false ||
        ["banned", "suspended", "deleted"].includes(prof.status ?? "active"))
    ) {
      const suspendedUrl = request.nextUrl.clone();
      suspendedUrl.pathname = "/suspended";
      if (prof.suspension_reason) {
        suspendedUrl.searchParams.set("reason", prof.suspension_reason);
      }
      if (prof.banned_until) {
        suspendedUrl.searchParams.set("until", prof.banned_until);
      }
      return NextResponse.redirect(suspendedUrl);
    }

    const roles = ((roleRes.data ?? []) as Array<{ role: UserRole }>).map((r) => r.role);
    const effectiveRoles: UserRole[] = roles.length > 0 ? roles : ["student"];

    const hasAccess = matchedGuard.allowed.some((r) => effectiveRoles.includes(r));
    if (!hasAccess) {
      const redirectUrl = request.nextUrl.clone();
      redirectUrl.pathname = getHomeRouteForRoles(effectiveRoles);
      redirectUrl.searchParams.set("unauthorized", "1");
      return NextResponse.redirect(redirectUrl);
    }

    // Forward already-verified session data to Server Components to avoid repeating
    // auth.getUser() + profiles + user_roles round-trips on every single navigation.
    if (prof) {
      requestHeaders.set("x-ks-verified-uid", user.id);
      requestHeaders.set("x-ks-verified-email", user.email ?? prof.email);
      requestHeaders.set("x-ks-verified-roles", JSON.stringify(effectiveRoles));
      const profileJson = JSON.stringify({
        id: prof.id,
        email: prof.email,
        full_name: prof.full_name,
        phone: prof.phone,
        avatar_url: prof.avatar_url,
        bio: prof.bio,
        learning_goals: prof.learning_goals,
        is_active: prof.is_active ?? true,
        created_at: prof.created_at,
        updated_at: prof.updated_at,
      });
      // Encode safely as UTF-8 base64 (Edge Runtime compatible)
      const encoded = btoa(
        Array.from(new TextEncoder().encode(profileJson), (b) => String.fromCharCode(b)).join(""),
      );
      requestHeaders.set("x-ks-verified-profile", encoded);

      const cookies = response.cookies.getAll();
      response = NextResponse.next({ request: { headers: requestHeaders } });
      for (const c of cookies) {
        response.cookies.set(c);
      }
    }
  }

  return response;
}
