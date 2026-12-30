import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft } from "lucide-react";
import { InlineCopyIcon } from "@/components/shared/copy-button";
import { SpecTagsPopover } from "@/components/shared/spec-tags-popover";
import { buttonVariants } from "@/components/ui/button";
import { parseSpecLines } from "@/lib/spec-lines";
import { cn, formatSignedCurrency } from "@/lib/utils";

/** Shared action link styling for table row actions (clean text View >). */
export const rowActionClassName =
  "inline-flex cursor-pointer items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50";

/** Full-width proportional CSS-table grid for 3-8 column tables (lg+ fits 100%, smaller viewports scroll horizontally). */
export const gridTableClassName =
  "w-full min-w-[760px] lg:min-w-0 lg:table-fixed [&_td]:min-w-0 [&_td]:px-2 xl:[&_td]:px-3.5 [&_td:first-child]:pl-4 xl:[&_td:first-child]:pl-5 [&_td:last-child]:pr-4 xl:[&_td:last-child]:pr-5 [&_th]:px-2 xl:[&_th]:px-3.5 [&_th:first-child]:pl-4 xl:[&_th:first-child]:pl-5 [&_th:last-child]:pr-4 xl:[&_th:last-child]:pr-5";

/** Full-width proportional CSS-table grid for dense 9-10 column tables (2xl+ fits 100%, smaller viewports scroll cleanly). */
export const gridTableDenseClassName =
  "w-full min-w-[1040px] 2xl:min-w-0 2xl:table-fixed [&_td]:min-w-0 [&_td]:px-2.5 2xl:[&_td]:px-3 [&_td:first-child]:pl-4 2xl:[&_td:first-child]:pl-5 [&_td:last-child]:pr-4 2xl:[&_td:last-child]:pr-5 [&_th]:px-2.5 2xl:[&_th]:px-3 [&_th:first-child]:pl-4 2xl:[&_th:first-child]:pl-5 [&_th:last-child]:pr-4 2xl:[&_th:last-child]:pr-5";

/** Shared category/tab filter pill class matching the clean hairline aesthetic. */
export function filterPillClassName(active: boolean): string {
  return active
    ? "inline-flex h-7.5 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white whitespace-nowrap transition-all"
    : "inline-flex h-7.5 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap";
}

/** Clean segmented tab track container for plain-text filter tabs. */
export const filterTabTrackClassName =
  "inline-flex flex-wrap items-center gap-0.5 rounded-[10px] bg-[#767680]/[0.12] p-[2px] sm:gap-1 sm:rounded-xl sm:border sm:border-slate-200/80 sm:bg-slate-100/85 sm:p-1";

/** Segmented tab item inside `filterTabTrackClassName` (plain text, crisp active state). */
export function filterTabClassName(active: boolean): string {
  return active
    ? "inline-flex h-7 items-center justify-center rounded-[8px] bg-white px-3 text-xs font-semibold text-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.06)] whitespace-nowrap transition-all duration-150 select-none sm:rounded-lg sm:text-sky-700 sm:shadow-xs sm:ring-1 sm:ring-slate-200/70"
    : "inline-flex h-7 items-center justify-center rounded-[8px] px-3 text-xs font-medium text-slate-600 whitespace-nowrap transition-all duration-150 select-none active:opacity-60 hover:bg-white/60 hover:text-slate-900 sm:rounded-lg";
}

/** Shared compact monospace text + inline copy icon for serials, SKUs, and order codes. */
export function CodePill({
  children,
  href,
  copyText,
  copyable = true,
  className,
}: {
  children: ReactNode;
  href?: string;
  copyText?: string;
  copyable?: boolean;
  className?: string;
}) {
  const resolvedCopyText =
    copyText ?? (typeof children === "string" ? children.trim() : undefined);
  const showCopy = copyable && Boolean(resolvedCopyText);

  const base = cn(
    "inline-flex items-center gap-1 font-mono text-[12px] font-semibold tracking-tight tabular-nums text-slate-800 whitespace-nowrap",
    href && "text-sky-700 hover:text-sky-800",
    className,
  );
  if (href) {
    return (
      <span className={base}>
        <Link href={href} className="hover:underline">
          {children}
        </Link>
        {showCopy && resolvedCopyText ? (
          <InlineCopyIcon
            value={resolvedCopyText}
            className="text-slate-400 opacity-50 transition-opacity group-hover/row:opacity-100 hover:bg-slate-100 hover:text-slate-700"
          />
        ) : null}
      </span>
    );
  }
  return (
    <span className={base}>
      <span>{children}</span>
      {showCopy && resolvedCopyText ? (
        <InlineCopyIcon
          value={resolvedCopyText}
          className="text-slate-400 opacity-50 transition-opacity group-hover/row:opacity-100 hover:bg-slate-100 hover:text-slate-700"
        />
      ) : null}
    </span>
  );
}

/** Split specs fields or slash/dot-separated spec string into compact tag tokens. */
export function buildSpecTags(
  parts: Array<string | null | undefined>,
  fallbackSpecs?: string | null,
): string[] {
  const direct = parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  if (direct.length > 0) return direct;

  if (!fallbackSpecs) return [];
  if (/[\r\n]|\s+-\s+/.test(fallbackSpecs)) {
    return parseSpecLines(fallbackSpecs);
  }
  return fallbackSpecs
    .split(/\s*(?:\/|·|\|)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Specification preview button with dropdown popover (or inline tags inside detail panels). */
export function SpecTags({
  tags,
  inline = false,
  className,
}: {
  tags: string[];
  inline?: boolean;
  className?: string;
}) {
  if (tags.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  if (inline) {
    return (
      <div
        className={cn(
          "flex flex-wrap items-center justify-start gap-1.5",
          className,
        )}
      >
        {tags.map((tag, idx) => (
          <span
            key={`${tag}-${idx}`}
            className="rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 font-mono text-[11px] leading-tight font-medium text-slate-700"
          >
            {tag}
          </span>
        ))}
      </div>
    );
  }
  return <SpecTagsPopover tags={tags} className={className} />;
}

/** Compact Profit / Loss pill (Sale Cost - Get-in Price). Shows em dash when not comparable. */
export function ProfitLossPill({
  diff,
  className,
}: {
  diff: number | null | undefined;
  className?: string;
}) {
  if (diff === null || diff === undefined || !Number.isFinite(diff)) {
    return <span className={cn("text-slate-400", className)}>—</span>;
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        diff > 0
          ? "bg-emerald-50 text-emerald-700"
          : diff < 0
            ? "bg-rose-50 text-rose-700"
            : "bg-slate-100 text-slate-600",
        className,
      )}
    >
      {formatSignedCurrency(diff)}
    </span>
  );
}

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  badge?: ReactNode;
  backHref?: string;
  /** When true, only renders the circular `<` back button on mobile (desktop uses its own outer Back link). */
  mobileBackOnly?: boolean;
  actions?: ReactNode;
  monoTitle?: boolean;
  className?: string;
}

/** Consistent top title header for every dashboard page. */
export function PageHeader({
  title,
  subtitle,
  badge,
  backHref,
  mobileBackOnly = false,
  actions,
  monoTitle = false,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 md:flex-wrap md:gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col items-start">
        {backHref && !mobileBackOnly ? (
          <Link
            href={backHref}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "mb-1.5 -ml-2 hidden text-slate-600 md:inline-flex",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        ) : null}
        <div className="flex w-full min-w-0 max-w-full items-center gap-2.5 md:block">
          {backHref ? (
            <Link
              href={backHref}
              aria-label="Back"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/[0.06] bg-white text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-150 select-none active:scale-95 active:bg-slate-100 md:hidden"
            >
              <ChevronLeft className="h-5 w-5 -ml-0.5" strokeWidth={2.2} />
            </Link>
          ) : null}
          <div className="min-w-0 max-w-full flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className={cn(
                  "truncate text-[17px] font-semibold tracking-[0.02em] text-slate-900 uppercase sm:text-xl",
                  monoTitle && "font-mono",
                )}
              >
                {title}
              </h2>
              {badge}
            </div>
            {subtitle ? (
              <p className="mt-0.5 truncate text-[12.5px] text-slate-500 md:text-[13px]">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {actions ? (
        <div className="flex shrink-0 items-center gap-1.5 md:flex-wrap md:gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

interface PageToolbarProps {
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
}

/** Shared horizontal toolbar container for standalone filter bars. */
export function PageToolbar({ left, right, className }: PageToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/85 bg-white px-4 py-2.5",
        className,
      )}
    >
      {left ? (
        <div className="flex flex-wrap items-center gap-1.5">{left}</div>
      ) : (
        <div />
      )}
      {right ? (
        <div className="flex flex-wrap items-center gap-2">{right}</div>
      ) : null}
    </div>
  );
}

export interface OverviewStripItem {
  label: string;
  mobileLabel?: string;
  value: ReactNode;
  sublabel?: ReactNode;
  icon: ReactNode;
  tone?: "slate" | "sky" | "emerald" | "amber" | "rose";
  href?: string;
  alert?: boolean;
}

const OVERVIEW_TONE_CLASSES = {
  slate: "bg-slate-100/80 text-slate-500",
  sky: "bg-sky-50 text-sky-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  rose: "bg-rose-50 text-rose-600",
} as const;

/** Unified hairline 4-metric overview strip matching the `/deployments` design system. */
export function OverviewStrip({
  items,
  columns = 4,
  className,
}: {
  items: OverviewStripItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid grid-cols-2 divide-y divide-slate-200/55 overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0 lg:divide-x lg:divide-y-0 lg:divide-slate-200/75",
        columns === 4 && "lg:grid-cols-4",
        columns === 3 && "lg:grid-cols-3",
        columns === 2 && "lg:grid-cols-2",
        className,
      )}
    >
      {items.map((item, idx) => {
        const iconTone = item.alert
          ? OVERVIEW_TONE_CLASSES.rose
          : OVERVIEW_TONE_CLASSES[item.tone ?? "slate"];
        const inner = (
          <>
            <div className="min-w-0">
              <p className="truncate text-[10.5px] font-medium text-slate-500 md:text-[11px]">
                {item.mobileLabel ? (
                  <>
                    <span className="md:hidden">{item.mobileLabel}</span>
                    <span className="hidden md:inline">{item.label}</span>
                  </>
                ) : (
                  item.label
                )}
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-1 md:gap-1.5">
                <span
                  className={cn(
                    "text-[17px] leading-tight font-bold tracking-[-0.025em] tabular-nums md:text-lg md:font-semibold md:tracking-tight",
                    item.alert ? "text-rose-600" : "text-slate-900",
                  )}
                >
                  {item.value}
                </span>
                {item.sublabel ? (
                  <span className="text-[10px] text-slate-400 md:text-[11px]">
                    {item.sublabel}
                  </span>
                ) : null}
              </div>
            </div>
            <span
              className={cn(
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-7.5 sm:w-7.5",
                iconTone,
              )}
            >
              {item.icon}
            </span>
          </>
        );

        const cellClass = cn(
          "flex items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-3 sm:px-4 sm:py-3",
          items.length === 3 && idx === 2 && "col-span-2 lg:col-span-1",
          idx % 2 === 1 && "border-l border-slate-200/60 lg:border-l-0",
          item.href && "transition-colors active:bg-slate-50 hover:bg-slate-50/70",
        );

        return item.href ? (
          <Link key={item.label} href={item.href} className={cellClass}>
            {inner}
          </Link>
        ) : (
          <div key={item.label} className={cellClass}>
            {inner}
          </div>
        );
      })}
    </section>
  );
}

interface TableSectionProps {
  title?: string;
  icon?: ReactNode;
  count?: number | string;
  description?: string;
  actions?: ReactNode;
  commandBar?: ReactNode;
  filterBar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Unified hairline card container for tables (toolbar + table + summary footer). */
export function TableSection({
  title,
  icon,
  count,
  description,
  actions,
  commandBar,
  filterBar,
  footer,
  children,
  className,
}: TableSectionProps) {
  const showHeader = Boolean(title || actions || description);

  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0",
        className,
      )}
    >
      {commandBar ? (
        <div className="flex flex-col gap-1.5 border-b border-slate-200/60 px-2.5 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5 sm:border-slate-100 sm:px-4 sm:py-2.5">
          {commandBar}
        </div>
      ) : null}

      {filterBar ? (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/60 bg-slate-50/45 px-2.5 py-1.5 sm:gap-2.5 sm:border-slate-100 sm:px-4 sm:py-2.5">
          {filterBar}
        </div>
      ) : null}

      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            {icon ? <span className="text-slate-400">{icon}</span> : null}
            {title ? (
              <h3 className="text-xs font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                {count}
              </span>
            ) : null}
            {description ? (
              <span className="truncate text-xs text-slate-500">
                · {description}
              </span>
            ) : null}
          </div>
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      {children}
      {footer ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] text-slate-500">
          {footer}
        </div>
      ) : null}
    </section>
  );
}

interface SurfaceSectionProps {
  title?: string;
  icon?: ReactNode;
  count?: number | string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

/** Unified hairline bordered card container for summaries, forms, notes, and panels. */
export function SurfaceSection({
  title,
  icon,
  count,
  actions,
  children,
  className,
  bodyClassName,
}: SurfaceSectionProps) {
  const showHeader = Boolean(title || actions);

  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0",
        className,
      )}
    >
      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 px-3.5 py-2 sm:border-slate-100 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2">
            {icon ? <span className="text-slate-400">{icon}</span> : null}
            {title ? (
              <h3 className="text-xs font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                {count}
              </span>
            ) : null}
          </div>
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
