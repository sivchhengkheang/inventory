import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { InlineCopyIcon } from "@/components/shared/copy-button";
import { SpecTagsPopover } from "@/components/shared/spec-tags-popover";
import { buttonVariants } from "@/components/ui/button";
import { parseSpecLines } from "@/lib/spec-lines";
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
    "clay-pill ui-code-pill inline-flex items-center gap-1 px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-slate-700 whitespace-nowrap",
    href && "border-sky-200/75 bg-sky-50/75 text-sky-700",
    className,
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
        className,
      )}
    >
      <div className="flex min-w-0 flex-col items-start">
        {backHref ? (
          <Link
            href={backHref}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "mb-1.5 -ml-2 text-slate-600",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        ) : null}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              className={cn(
                "truncate text-xl font-semibold tracking-tight text-slate-900",
                monoTitle && "font-mono",
              )}
            >
              {title}
            </h2>
            {badge}
          </div>
          {subtitle ? (
            <p className="mt-0.5 truncate text-[13px] text-slate-500">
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
        "clay-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/80 px-4 py-3",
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
        className,
      )}
    >
      {commandBar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          {commandBar}
        </div>
      ) : null}

      {filterBar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/40 px-5 py-3">
          {filterBar}
        </div>
      ) : null}

      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <div className="flex min-w-0 items-center gap-2">
            {icon ? <span className="text-slate-400">{icon}</span> : null}
            {title ? (
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="ui-count-chip rounded-full bg-slate-100/90 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600">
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
        className,
      )}
    >
      {showHeader ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <div className="flex items-center gap-2">
            {icon ? <span className="text-slate-400">{icon}</span> : null}
            {title ? (
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            ) : null}
            {count !== undefined ? (
              <span className="ui-count-chip rounded-full bg-slate-100/90 px-2 py-0.5 text-xs font-medium tabular-nums text-slate-600">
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
