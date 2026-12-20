import { cn } from "@/lib/utils";

/**
 * Original minimal geometric brand mark for KS-MA-JUNE-FIRST.
 * Adapts automatically to Light and Dark themes via currentColor.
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
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 6.5L12 3L20 6.5L12 10L4 6.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M6.5 11.5V16.5C6.5 16.5 9 18.5 12 18.5C15 18.5 17.5 16.5 17.5 16.5V11.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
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
