import { requireRole } from "@/lib/auth/session";
import { ProfileFormClient } from "@/components/forms/student-profile-support";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function StudentProfilePage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-semibold tracking-tight text-foreground">Profile & Settings</h2>
        <p className="text-sm text-muted-foreground">Manage your account details and interface appearance.</p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Choose Light, Dark, or match your system preference. Saved automatically.</CardDescription>
        </CardHeader>
        <CardContent>
          <ThemeSwitcher variant="segmented" />
        </CardContent>
      </Card>

      <ProfileFormClient
        userId={session.userId}
        email={session.email}
        initialFullName={session.profile.full_name}
        initialPhone={session.profile.phone ?? ""}
        initialBio={session.profile.bio ?? ""}
        initialGoals={session.profile.learning_goals ?? ""}
        initialAvatarUrl={session.profile.avatar_url ?? null}
      />
    </div>
  );
}
