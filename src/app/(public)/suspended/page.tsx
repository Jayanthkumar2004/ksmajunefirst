import Link from "next/link";
import { ShieldBan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function SuspendedPage({
  searchParams,
}: {
  searchParams: { reason?: string; until?: string };
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md border-destructive/30 bg-surface p-8 text-center shadow-card">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldBan className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <h1 className="mt-4 font-heading text-xl font-semibold text-foreground">
          Account Suspended
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your KS-MA-JUNE-FIRST account has been temporarily or permanently suspended from accessing protected platform features.
        </p>
        {searchParams.reason && (
          <div className="mt-4 rounded-md border border-destructive/20 bg-destructive/10 p-3 text-left text-xs text-foreground">
            <strong>Reason:</strong> {searchParams.reason}
          </div>
        )}
        {searchParams.until && (
          <p className="mt-2 text-xs text-muted-foreground">
            Suspension ends: {new Date(searchParams.until).toLocaleString()}
          </p>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          If you believe this is a mistake, contact your administrator at{" "}
          <span className="font-medium text-foreground">support@ks-ma-june-first.example</span>.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button variant="outline" asChild>
            <Link href="/login">Return to Login</Link>
          </Button>
          <Button variant="royal" asChild>
            <Link href="/">Home</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
