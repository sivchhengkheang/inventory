import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Mobile-only stacked list container paired with a `hidden md:block` desktop `<Table>`. */
export function MobileCardList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="mobile-card-list"
      className={cn("divide-y divide-slate-200/65 md:hidden", className)}
    >
      {children}
    </div>
  );
}

/** Compact section/year group header for grouped mobile card lists. */
export function MobileGroupHeader({
  label,
  count,
  unitLabel,
  summary,
  collapsed,
  onToggle,
  className,
}: {
  label: ReactNode;
  count?: number;
  unitLabel?: string;
  summary?: ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
  className?: string;
}) {
  const inner = (
    <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {onToggle ? (
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform",
              collapsed && "-rotate-90",
            )}
          />
        ) : null}
        <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
          {label}
        </span>
        {count !== undefined ? (
          <span className="rounded-full bg-white/90 px-1.5 py-px text-[10px] font-semibold text-slate-500 ring-1 ring-black/[0.05] tabular-nums">
            {count}
            {unitLabel ? ` ${unitLabel}` : ""}
          </span>
        ) : null}
      </div>
      {summary ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-medium tabular-nums">
          {summary}
        </div>
      ) : null}
    </div>
  );

  if (onToggle) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className={cn(
          "flex min-h-8 w-full items-center bg-[#f2f2f7]/90 px-3 py-1 text-left transition-colors active:bg-slate-200/70",
          className,
        )}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      className={cn(
        "bg-[#f2f2f7]/80 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-slate-500",
        className,
      )}
    >
      {inner}
    </div>
  );
}

/** Tappable scannable record card replacing a dense desktop table row on `< 768px`. */
export function MobileRecordCard({
  href,
  onClick,
  selected = false,
  muted = false,
  showChevron = false,
  children,
  className,
}: {
  href?: string;
  onClick?: () => void;
  selected?: boolean;
  muted?: boolean;
  showChevron?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const baseClass = cn(
    "relative flex min-h-[48px] w-full min-w-0 items-center gap-2 px-3.5 py-2.5 text-left text-xs transition-all duration-150 select-none md:px-3 md:py-2",
    selected
      ? "bg-[#EBF6FA] shadow-[inset_3px_0_0_#0E7490]"
      : "bg-white",
    muted && "bg-slate-50/60 opacity-75",
    (href || onClick) &&
      "cursor-pointer active:bg-[#F2F2F7] active:scale-[0.996] hover:bg-slate-50/70",
    className,
  );

  const body = (
    <>
      <div className="min-w-0 flex-1 space-y-0.5">{children}</div>
      {showChevron ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-[#C7C7CC]" strokeWidth={2.2} />
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={baseClass}>
        {body}
      </Link>
    );
  }

  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
          }
        }}
        className={baseClass}
      >
        {body}
      </div>
    );
  }

  return <div className={baseClass}>{body}</div>;
}

/** Single key-value pill or metadata fragment inside a `MobileRecordCard`. */
export function MobileCardMeta({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] leading-snug text-slate-500",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Optional footer row of touch-friendly actions inside a `MobileRecordCard`. */
export function MobileCardActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-end gap-1 pt-1",
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}
