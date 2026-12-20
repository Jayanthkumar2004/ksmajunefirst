import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import type { Profile, UserRole } from "@/types/domain";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  profile: Profile;
  roles: UserRole[];
}

export function getDashboardPathForRoles(roles: UserRole[]): string {
  if (roles.includes("super_admin") || roles.includes("admin")) return "/admin";
  if (roles.includes("instructor")) return "/instructor";
  if (roles.includes("mentor")) return "/mentor";
  return "/student";
}

/**
 * Per-request memoized session lookup via React cache().
 * Eliminates duplicate Supabase auth.getUser() / profiles / user_roles
 * round-trips when both layout.tsx and page.tsx call requireRole().
 */
export const getCurrentSession = cache(async (): Promise<AuthenticatedContext | null> => {
  if (!isSupabaseConfigured()) return null;

  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const [profileRes, rolesRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
  ]);

  if (!profileRes.data) return null;

  const roles = ((rolesRes.data ?? []) as Array<{ role: UserRole }>).map((r) => r.role);
  return {
    userId: user.id,
    email: user.email ?? "",
    profile: profileRes.data as Profile,
    roles: roles.length > 0 ? roles : ["student"],
  };
});

export async function requireAuth(): Promise<AuthenticatedContext> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function requireRole(allowed: UserRole[]): Promise<AuthenticatedContext> {
  const session = await requireAuth();
  const permitted = allowed.some((role) => session.roles.includes(role));
  if (!permitted) {
    redirect(getDashboardPathForRoles(session.roles));
  }
  return session;
}
