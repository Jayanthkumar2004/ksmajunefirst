export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      key &&
      url.startsWith("http") &&
      !url.includes("YOUR_PROJECT_REF") &&
      !key.includes("YOUR_SUPABASE_ANON_KEY"),
  );
}

export function isSupabaseAdminConfigured(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    isSupabaseConfigured() &&
      key &&
      key.length > 20 &&
      !key.includes("YOUR_SUPABASE_SERVICE_ROLE_KEY"),
  );
}

export function getPublicSupabaseEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local and configure Supabase.",
    );
  }
  return { url, anonKey };
}

export function isGoogleOAuthEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_GOOGLE_OAUTH === "true";
}

export function isCodeExecutionConfigured(): boolean {
  const provider = process.env.CODE_EXECUTION_PROVIDER;
  if (!provider || provider === "disabled") return false;
  const baseUrl = process.env.JUDGE0_BASE_URL;
  if (!baseUrl) return false;
  if (provider === "rapidapi-judge0") {
    return Boolean(process.env.JUDGE0_API_KEY && process.env.JUDGE0_API_HOST);
  }
  return true;
}

export function getPlatformName(): string {
  return process.env.NEXT_PUBLIC_PLATFORM_NAME || "KS-MA-JUNE-FIRST";
}
