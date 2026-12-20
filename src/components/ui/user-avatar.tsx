"use client";

import { useEffect, useState } from "react";
import { cn, getInitials } from "@/lib/utils";

const SIZE_MAP = {
  xs: "h-6 w-6 text-[11px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-lg",
  xl: "h-20 w-20 text-xl",
} as const;

export function UserAvatar({
  src,
  name,
  size = "sm",
  shape = "circle",
  className,
}: {
  src?: string | null;
  name: string;
  size?: keyof typeof SIZE_MAP;
  shape?: "circle" | "rounded";
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const shapeClass = shape === "circle" ? "rounded-full" : "rounded";

  if (src && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        onError={() => setImgError(true)}
        className={cn(
          "shrink-0 object-cover border border-border/60 bg-elevated",
          SIZE_MAP[size],
          shapeClass,
          className,
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center bg-accent font-semibold text-accent-foreground",
        SIZE_MAP[size],
        shapeClass,
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
}
