import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface p-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-elevated text-muted-foreground">
        <Inbox className="h-5 w-5" strokeWidth={1.75} />
      </div>
      <h3 className="mt-3.5 font-heading text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
