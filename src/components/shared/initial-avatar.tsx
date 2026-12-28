"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export function InitialAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const letter = name.trim().charAt(0).toUpperCase() || "?";
  const showImage = Boolean(src) && failedSrc !== src;

  if (showImage && src) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={name}
        onError={() => setFailedSrc(src)}
        className={cn(
          "h-8 w-8 shrink-0 rounded-full border border-border object-cover",
          className,
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-slate-100 text-xs font-semibold text-slate-700",
        className,
      )}
    >
      {letter}
    </span>
  );
}
