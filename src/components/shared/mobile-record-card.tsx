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
      className={cn("divide-y divide-slate-100 md:hidden", className)}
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
              "h-4 w-4 shrink-0 text-slate-400 transition-transform",
              collapsed && "-rotate-90",
            )}
          />
        ) : null}
        <span className="text-xs font-semibold tracking-tight text-slate-800">
          {label}
        </span>
        {count !== undefined ? (
          <span className="rounded-full bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-slate-500 ring-1 ring-slate-200/80 tabular-nums">
            {count}
            {unitLabel ? ` ${unitLabel}` : ""}
          </span>
        ) : null}
      </div>
      {summary ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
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
          "flex min-h-11 w-full items-center bg-slate-50/90 px-4 py-2 text-left transition-colors active:bg-slate-100",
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
        "bg-slate-50/80 px-4 py-2 text-[11px] font-semibold tracking-wide text-slate-500",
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
    "relative flex w-full min-w-0 items-center gap-3 px-4 py-3.5 text-left text-xs transition-colors",
    selected
      ? "bg-sky-50/90 shadow-[inset_3px_0_0_var(--color-sky-600)]"
      : "bg-white",
    muted && "bg-slate-50/60 opacity-75",
    (href || onClick) &&
      "cursor-pointer active:bg-slate-50 hover:bg-slate-50/70",
    className,
  );

  const body = (
    <>
      <div className="min-w-0 flex-1 space-y-1.5">{children}</div>
      {showChevron ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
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
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500",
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
        "flex flex-wrap items-center justify-end gap-2 pt-1.5",
        className,
      )}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}
