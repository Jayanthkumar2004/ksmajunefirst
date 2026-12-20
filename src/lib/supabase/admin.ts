import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Privileged server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * NEVER import this file in any Client Component or browser bundle.
 * Always verify caller authorization explicitly before invoking.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_URL is not configured on the server.",
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
