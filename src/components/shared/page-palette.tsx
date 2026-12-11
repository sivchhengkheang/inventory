import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { InlineCopyIcon } from "@/components/shared/copy-button";
import { buttonVariants } from "@/components/ui/button";
import { cn, formatSignedCurrency } from "@/lib/utils";

/** Shared action pill styling for table row actions. */
export const rowActionClassName =
  "clay-pill ui-row-action inline-flex h-8 items-center gap-1.5 rounded-full border border-sky-200/75 bg-gradient-to-br from-white to-sky-50/85 px-3.5 text-xs font-semibold text-sky-700 hover:from-sky-50 hover:to-sky-100/85 hover:text-sky-800 active:scale-[0.98] whitespace-nowrap";

/** Shared category/tab filter pill class matching the active layout style. */
export function filterPillClassName(active: boolean): string {
  return active
    ? "clay-btn-primary ui-btn-primary inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold whitespace-nowrap transition-all"
    : "inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] whitespace-nowrap";
}

/** Clean segmented tab track container for plain-text filter tabs. */
export const filterTabTrackClassName =
  "inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/85 p-1";

/** Segmented tab item inside `filterTabTrackClassName` (plain text, crisp active state). */
export function filterTabClassName(active: boolean): string {
  return active
    ? "inline-flex h-7 items-center justify-center rounded-lg bg-white px-3 text-xs font-semibold text-sky-700 shadow-xs ring-1 ring-slate-200/70 whitespace-nowrap transition-all"
    : "inline-flex h-7 items-center justify-center rounded-lg px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-white/60 hover:text-slate-900 whitespace-nowrap";
}

/** Shared compact monospace badge pill for serial numbers, SKUs, codes, and batch IDs. */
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
    "clay-pill ui-code-pill inline-flex items-center gap-1 rounded-lg border border-slate-200/80 bg-slate-50/90 px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-slate-700 whitespace-nowrap",
    href && "border-sky-200/75 bg-sky-50/75 text-sky-700",
    className
  );
  if (href) {
    return (
      <span className={base}>
        <Link href={href} className="hover:underline">
          {children}
        </Link>
        {showCopy && resolvedCopyText ? (
          <InlineCopyIcon value={resolvedCopyText} />
        ) : null}
      </span>
    );
  }
  return (
    <span className={base}>
      <span>{children}</span>
      {showCopy && resolvedCopyText ? (
        <InlineCopyIcon value={resolvedCopyText} />
      ) : null}
    </span>
  );
}

/** Split specs fields or slash/dot-separated spec string into compact tag tokens. */
export function buildSpecTags(
  parts: Array<string | null | undefined>,
  fallbackSpecs?: string | null
): string[] {
  const direct = parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  if (direct.length > 0) return direct;

  if (!fallbackSpecs) return [];
  return fallbackSpecs
    .split(/\s*(?:\/|·|\|)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Light-gray inline specification pills so hardware specs read cleanly without truncation. */
export function SpecTags({
  tags,
  className,
}: {
  tags: string[];
  className?: string;
}) {
  if (tags.length === 0) {
    return <span className="text-muted-foreground">—</span>;
  }
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {tags.map((tag, idx) => (
        <span
          key={`${tag}-${idx}`}
          className="inline-flex max-w-[155px] truncate rounded border border-slate-200/80 bg-slate-100/90 px-1.5 py-0.5 font-mono text-[10.5px] leading-tight font-medium text-slate-700"
          title={tag}
        >
          {tag}
        </span>
      ))}
    </div>
  );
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
    return <span className={cn("font-mono text-slate-400", className)}>—</span>;
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
        diff > 0
          ? "bg-emerald-50 text-emerald-700"
          : diff < 0
            ? "bg-rose-50 text-rose-700"
            : "bg-slate-100 text-slate-600",
        className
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
  actions,
  monoTitle = false,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {backHref ? (
          <Link
            href={backHref}
            className={cn(
              buttonVariants({ variant: "outline", size: "icon-sm" }),
              "shrink-0 rounded-full"
            )}
            aria-label="Go back"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        ) : null}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={cn(
                "truncate text-[22px] font-bold tracking-tight text-slate-900",
                monoTitle && "font-mono"
              )}
            >
              {title}
            </h2>
            {badge}
          </div>
          {subtitle ? (
            <p className="mt-1 truncate text-[13px] text-slate-500">
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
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
        "clay-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/80 px-5 py-3.5",
        className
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

interface TableSectionProps {
  title?: string;
  icon?: ReactNode;
  count?: number | string;
  description?: string;
  actions?: ReactNode;
  commandBar?: ReactNode;
  filterBar?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Unified card container inspired by the reference table layout (command bar + filter bar + table). */
export function TableSection({
  title,
  icon,
  count,
  description,
  actions,
  commandBar,
  filterBar,
  children,
  className,
}: TableSectionProps) {
  const showHeader = Boolean(title || actions || description);

  return (
    <section
      className={cn(
        "clay-surface overflow-hidden rounded-2xl border border-white/80",
        className
      )}
    >
      {commandBar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/60 px-5 py-3.5">
          {commandBar}
        </div>
      ) : null}

      {filterBar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/60 bg-slate-50/40 px-5 py-3.5">
          {filterBar}
        </div>
      ) : null}

      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            {icon ? <span className="text-slate-500">{icon}</span> : null}
            {title ? (
              <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="ui-count-chip rounded-full bg-slate-100/90 px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-600 shadow-[inset_0_1px_2px_rgba(148,163,184,0.2)]">
                {count}
              </span>
            ) : null}
            {description ? (
              <span className="truncate text-[13px] text-slate-500">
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

/** Unified bordered card container for summaries, forms, notes, and panels. */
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
        "clay-surface overflow-hidden rounded-2xl border border-white/80",
        className
      )}
    >
      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 px-5 py-3.5">
          <div className="flex items-center gap-2">
            {icon ? <span className="text-slate-500">{icon}</span> : null}
            {title ? (
              <h3 className="text-[13px] font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="ui-count-chip rounded-full bg-slate-100/90 px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-slate-600 shadow-[inset_0_1px_2px_rgba(148,163,184,0.2)]">
                {count}
              </span>
            ) : null}
          </div>
          {actions ? (
            <div className="flex items-center gap-2">{actions}</div>
          ) : null}
        </div>
      ) : null}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}
