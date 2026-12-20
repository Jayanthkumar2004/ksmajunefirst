import "server-only";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types/domain";

export interface ApiAuthContext {
  userId: string;
  email: string;
  roles: UserRole[];
}

export async function requireApiRoles(
  allowedRoles: UserRole[],
): Promise<{ ctx: ApiAuthContext } | { response: NextResponse }> {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      response: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  const [roleRes, profileRes] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.from("profiles").select("is_active, status").eq("id", user.id).single(),
  ]);

  if (
    !profileRes.data ||
    profileRes.data.is_active === false ||
    ["banned", "suspended", "deleted"].includes(String(profileRes.data.status ?? "active"))
  ) {
    return {
      response: NextResponse.json(
        { error: "Your account is currently suspended or inactive." },
        { status: 403 },
      ),
    };
  }

  const roles = ((roleRes.data ?? []) as Array<{ role: UserRole }>).map((r) => r.role);
  const effectiveRoles: UserRole[] = roles.length > 0 ? roles : ["student"];

  if (!allowedRoles.some((r) => effectiveRoles.includes(r))) {
    return {
      response: NextResponse.json({ error: "Forbidden: insufficient permissions" }, { status: 403 }),
    };
  }

  return {
    ctx: {
      userId: user.id,
      email: user.email ?? "",
      roles: effectiveRoles,
    },
  };
}

export async function writeAuditLog(params: {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: params.actorId,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      previous_values: params.previousValues ?? null,
      new_values: params.newValues ?? null,
      metadata: params.metadata ?? {},
      ip_address: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error("Audit log insert failed:", err);
  }
}
