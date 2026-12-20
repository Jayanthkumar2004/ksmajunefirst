import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";

interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: "purple" | "green" | "blue" | "amber" | "red";
}

const ACCENT_ICON: Record<NonNullable<StatCardProps["accent"]>, string> = {
  purple: "text-primary",
  green: "text-success",
  blue: "text-sky-600 dark:text-sky-400",
  amber: "text-warning",
  red: "text-destructive",
};

/**
 * Calm, enterprise-grade KPI card inspired by Linear & Stripe.
 * Neutral surface with hairline border; semantic tint applied sparingly to icon only.
 */
export function StatCard({
  label,
  value,
  subtext,
  icon,
  accent = "purple",
}: StatCardProps) {
  return (
    <Card className="transition-colors hover:border-primary/30">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">{label}</span>
          <span className={cn("shrink-0 opacity-80", ACCENT_ICON[accent])}>{icon}</span>
        </div>
        <div className="mt-2 font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </div>
        {subtext && <p className="mt-1 text-[11px] text-muted-foreground">{subtext}</p>}
      </CardContent>
    </Card>
  );
}
