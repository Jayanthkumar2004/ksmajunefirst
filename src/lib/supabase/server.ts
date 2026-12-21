import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "@/lib/env";

export function createSupabaseServerClient() {
  const cookieStore = cookies();
  const { url, anonKey } = getPublicSupabaseEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            const isDeleting = value === "" || options?.maxAge === 0;
            const cookieOptions: CookieOptions = { ...options, path: options?.path ?? "/" };
            if (!isDeleting) {
              delete cookieOptions.maxAge;
              delete cookieOptions.expires;
            }
            cookieStore.set(name, value, cookieOptions);
          });
        } catch {
          // Called from a Server Component where setting cookies is ignored.
          // Middleware handles refreshing auth session cookies.
        }
      },
    },
  });
}
