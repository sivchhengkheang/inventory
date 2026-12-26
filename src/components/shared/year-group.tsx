"use client";

import type { ReactNode } from "react";
import { CalendarRange, ChevronDown, ChevronRight } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import type { YearOption } from "@/lib/year-group";
import { cn } from "@/lib/utils";

export function YearFilterPills({
  value,
  onValueChange,
  options,
  className,
}: {
  value: string;
  onValueChange: (next: string) => void;
  options: YearOption[];
  className?: string;
}) {
  // Hide when there are no dated records
  if (options.length <= 1) return null;

  return (
    <div
      role="group"
      aria-label="Filter by year"
      className={cn(
        "flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/70 p-1",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-medium text-slate-500">
        <CalendarRange className="h-3 w-3 text-slate-400" />
        <span className="hidden sm:inline">Year</span>
      </span>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onValueChange(opt.value)}
            className={cn(
              "inline-flex h-6.5 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-all",
              active
                ? "bg-white font-semibold text-sky-700 shadow-xs ring-1 ring-slate-200/80"
                : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
            )}
          >
            <span className="tabular-nums">{opt.label}</span>
            <span
              className={cn(
                "rounded px-1 py-px font-mono text-[10px] tabular-nums",
                active
                  ? "bg-sky-50 text-sky-700"
                  : "bg-slate-200/70 text-slate-500",
              )}
            >
              {opt.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function YearGroupHeaderRow({
  colSpan,
  yearLabel,
  count,
  unitLabel = "records",
  summary,
  collapsed = false,
  onToggle,
}: {
  colSpan: number;
  yearLabel: string;
  count: number;
  unitLabel?: string;
  summary?: ReactNode;
  collapsed?: boolean;
  onToggle?: () => void;
}) {
  return (
    <TableRow className="border-y border-slate-200/80 bg-slate-50/90 hover:bg-slate-100/80">
      <TableCell colSpan={colSpan} className="px-4 py-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {onToggle ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={!collapsed}
              className="inline-flex items-center gap-2 text-left text-xs font-semibold text-slate-800 hover:text-sky-700"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span className="font-mono text-[12px] tracking-tight tabular-nums">
                {yearLabel}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-slate-600 ring-1 ring-inset ring-slate-200/80">
                {count} {count === 1 ? unitLabel.replace(/s$/, "") : unitLabel}
              </span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
              <span className="font-mono text-[12px] tracking-tight tabular-nums">
                {yearLabel}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-slate-600 ring-1 ring-inset ring-slate-200/80">
                {count} {count === 1 ? unitLabel.replace(/s$/, "") : unitLabel}
              </span>
            </div>
          )}

          {summary ? (
            <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-slate-600">
              {summary}
            </div>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
}
