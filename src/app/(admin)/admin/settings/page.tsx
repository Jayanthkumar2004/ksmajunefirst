import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SettingsManager } from "@/components/forms/settings-manager";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const session = await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();
  const { data } = await supabase.from("platform_settings").select("*").order("key");

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">Platform Settings</h2>
        <p className="text-sm text-muted-foreground">
          Configure appearance, branding, points rules, leaderboard privacy, weak-area thresholds, and exam defaults.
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

      <SettingsManager
        initialSettings={
          (data ?? []) as Array<{ key: string; value: Record<string, unknown>; description: string | null }>
        }
        isSuperAdmin={session.roles.includes("super_admin")}
      />
    </div>
  );
}
