import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared action pill styling for table row actions. */
export const rowActionClassName =
  "clay-pill ui-row-action inline-flex h-8 items-center gap-1.5 rounded-full border border-sky-200/75 bg-gradient-to-br from-white to-sky-50/85 px-3.5 text-xs font-semibold text-sky-700 hover:from-sky-50 hover:to-sky-100/85 hover:text-sky-800 active:scale-[0.98] whitespace-nowrap";

/** Shared category/tab filter pill class matching the active layout style. */
export function filterPillClassName(active: boolean): string {
  return active
    ? "clay-btn-primary ui-btn-primary inline-flex h-8.5 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium whitespace-nowrap"
    : "clay-pill inline-flex h-8.5 items-center gap-1.5 rounded-full border border-white/80 px-3.5 text-[13px] font-medium text-slate-600 hover:text-slate-900 active:scale-[0.98] whitespace-nowrap";
}

/** Shared compact monospace badge pill for serial numbers, SKUs, codes, and batch IDs. */
export function CodePill({
  children,
  href,
  className,
}: {
  children: ReactNode;
  href?: string;
  className?: string;
}) {
  const base = cn(
    "clay-pill ui-code-pill inline-flex items-center rounded-lg border border-white/80 bg-gradient-to-br from-slate-50 to-slate-100/90 px-2.5 py-1 font-mono text-xs font-medium text-slate-700 whitespace-nowrap",
    href && "from-sky-50/90 to-sky-100/70 text-sky-700 hover:brightness-[0.98]",
    className
  );
  if (href) {
    return (
      <Link href={href} className={base}>
        {children}
      </Link>
    );
  }
  return <span className={base}>{children}</span>;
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
