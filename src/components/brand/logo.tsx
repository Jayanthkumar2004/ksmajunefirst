import { cn } from "@/lib/utils";

/**
 * Brand logo for KS-MA-JUNE-FIRST using the official uploaded artwork.
 */
export function BrandLogo({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.jpg"
        alt="KS-MA-JUNE-FIRST"
        width={compact ? 28 : 40}
        height={compact ? 28 : 32}
        decoding="async"
        className={cn(
          "shrink-0 rounded-md border border-border/60 bg-black object-contain",
          compact ? "h-7 w-7" : "h-8 w-10",
        )}
      />
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-heading text-[13px] font-semibold tracking-tight text-foreground">
            KS-MA-JUNE-FIRST
          </span>
          <span className="mt-0.5 text-[10px] font-medium tracking-wide text-muted-foreground">
            Learning Platform
          </span>
        </div>
      )}
    </div>
  );
}
