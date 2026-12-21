import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SettingsManager } from "@/components/forms/settings-manager";
import { LandingContentManager } from "@/components/forms/landing-content-manager";
import {
  DEFAULT_FAQS,
  DEFAULT_LEVELS_CONFIG,
  type FaqItem,
  type LandingLevelsConfig,
} from "@/lib/landing-defaults";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase.from("platform_settings").select("*").order("key");

  const rows = (data ?? []) as Array<{
    key: string;
    value: Record<string, unknown>;
    description: string | null;
  }>;

  const faqsRow = rows.find((r) => r.key === "landing_faqs");
  const rawFaqs = (faqsRow?.value as { items?: FaqItem[] } | undefined)?.items;
  const initialFaqs = Array.isArray(rawFaqs) && rawFaqs.length > 0 ? rawFaqs : DEFAULT_FAQS;

  const levelsRow = rows.find((r) => r.key === "landing_levels");
  const initialLevels: LandingLevelsConfig = {
    intermediateComingSoon:
      typeof levelsRow?.value?.intermediateComingSoon === "boolean"
        ? levelsRow.value.intermediateComingSoon
        : DEFAULT_LEVELS_CONFIG.intermediateComingSoon,
    advancedComingSoon:
      typeof levelsRow?.value?.advancedComingSoon === "boolean"
        ? levelsRow.value.advancedComingSoon
        : DEFAULT_LEVELS_CONFIG.advancedComingSoon,
    badgeText:
      typeof levelsRow?.value?.badgeText === "string" && levelsRow.value.badgeText.trim()
        ? levelsRow.value.badgeText
        : DEFAULT_LEVELS_CONFIG.badgeText,
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">Platform Settings</h2>
        <p className="text-sm text-muted-foreground">
          Configure appearance, landing page FAQs &amp; program availability, points rules, and exam defaults.
        </p>
      </div>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Interface Theme</CardTitle>
          <CardDescription>Choose Light, Dark, or follow System Default across every screen.</CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSwitcher variant="segmented" />
        </CardContent>
      </Card>

      <LandingContentManager initialFaqs={initialFaqs} initialLevels={initialLevels} />

      <SettingsManager
        initialSettings={rows}
        isSuperAdmin={session.roles.includes("super_admin")}
      />
    </div>
  );
}
