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
  const letter = name.trim().charAt(0).toUpperCase() || "?";
  if (src) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={src}
        alt={name}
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
