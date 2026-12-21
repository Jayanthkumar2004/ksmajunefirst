"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { CookieOptions } from "@supabase/ssr";
import { getPublicSupabaseEnv } from "@/lib/env";

function toSessionCookieOptions(value: string, options?: CookieOptions): CookieOptions {
  const isDeleting = value === "" || options?.maxAge === 0;
  if (isDeleting) {
    return { ...options, path: options?.path ?? "/", maxAge: 0 };
  }
  // Omit maxAge and expires so the auth cookie expires when the browser/app closes.
  const next: CookieOptions = { ...options, path: options?.path ?? "/" };
  delete next.maxAge;
  delete next.expires;
  return next;
}

function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path ?? "/"}`);
  if (options.domain) parts.push(`Domain=${options.domain}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  parts.push(`SameSite=${options.sameSite ?? "Lax"}`);
  if (options.secure || (typeof window !== "undefined" && window.location.protocol === "https:")) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function createSupabaseBrowserClient() {
  const { url, anonKey } = getPublicSupabaseEnv();
  return createBrowserClient(url, anonKey, {
    cookies: {
      getAll() {
        if (typeof document === "undefined" || !document.cookie) return [];
        return document.cookie.split(";").map((part) => {
          const idx = part.indexOf("=");
          const name = (idx === -1 ? part : part.slice(0, idx)).trim();
          const rawVal = idx === -1 ? "" : part.slice(idx + 1).trim();
          try {
            return { name, value: decodeURIComponent(rawVal) };
          } catch {
            return { name, value: rawVal };
          }
        });
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        if (typeof document === "undefined") return;
        cookiesToSet.forEach(({ name, value, options }) => {
          document.cookie = serializeCookie(name, value, toSessionCookieOptions(value, options));
        });
      },
    },
  });
}
