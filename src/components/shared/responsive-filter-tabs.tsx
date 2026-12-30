"use client";

import type { ReactNode } from "react";
import {
  filterTabClassName,
  filterTabTrackClassName,
} from "@/components/shared/page-palette";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface FilterTabOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  icon?: ReactNode;
}

interface ResponsiveFilterTabsProps<T extends string = string> {
  value: T;
  onValueChange: (next: T) => void;
  options: ReadonlyArray<FilterTabOption<T>>;
  /** Optional prefix shown inside mobile dropdown trigger (e.g. "Status"). */
  mobilePrefix?: string;
  /** Minimum option count before collapsing to a mobile dropdown (default 3). */
  collapseAt?: number;
  ariaLabel?: string;
  className?: string;
  triggerClassName?: string;
}

/**
 * Renders pill tabs on sm+ viewports and automatically collapses into a clean
 * single-row dropdown Select on small mobile screens when tabs would wrap or overflow.
 */
export function ResponsiveFilterTabs<T extends string = string>({
  value,
  onValueChange,
  options,
  mobilePrefix,
  collapseAt = 3,
  ariaLabel = "Filter options",
  className,
  triggerClassName,
}: ResponsiveFilterTabsProps<T>) {
  if (options.length === 0) return null;

  const shouldCollapseMobile = options.length >= collapseAt;
  const activeOption = options.find((opt) => opt.value === value) ?? options[0];
  const activeText = activeOption
    ? activeOption.count !== undefined
      ? `${activeOption.label} (${activeOption.count})`
      : activeOption.label
    : "Select";

  return (
    <>
      {shouldCollapseMobile ? (
        <div className={cn("w-full sm:hidden", className)}>
          <Select
            value={value}
            onValueChange={(next) => {
              if (next !== null) onValueChange(next as T);
            }}
          >
            <SelectTrigger
              aria-label={ariaLabel}
              className={cn(
                "!h-9 w-full rounded-[11px] border-0 bg-[#767680]/[0.09] px-3 text-[13px] font-medium text-slate-900 shadow-none md:!h-8.5 md:rounded-lg md:border md:border-slate-200/90 md:bg-slate-50/75 md:px-3 md:text-xs md:text-slate-800",
                triggerClassName,
              )}
            >
              <SelectValue>
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  {mobilePrefix ? (
                    <span className="text-slate-400">{mobilePrefix}:</span>
                  ) : null}
                  {activeOption?.icon ? (
                    <span className="shrink-0 text-slate-500">
                      {activeOption.icon}
                    </span>
                  ) : null}
                  <span className="truncate">{activeText}</span>
                </span>
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="start">
              {options.map((opt) => (
                <SelectItem
                  key={opt.value}
                  value={opt.value}
                  className="text-xs"
                >
                  <span className="flex items-center gap-1.5">
                    {opt.icon ? (
                      <span className="text-slate-500">{opt.icon}</span>
                    ) : null}
                    <span>{opt.label}</span>
                    {opt.count !== undefined ? (
                      <span className="font-mono text-[11px] text-slate-400">
                        ({opt.count})
                      </span>
                    ) : null}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label={ariaLabel}
        className={cn(
          filterTabTrackClassName,
          shouldCollapseMobile ? "hidden sm:inline-flex" : "inline-flex",
          className,
        )}
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onValueChange(opt.value)}
              className={cn(
                filterTabClassName(active),
                opt.icon || opt.count !== undefined ? "gap-1.5" : undefined,
              )}
            >
              {opt.icon ? (
                <span className="shrink-0 text-current">{opt.icon}</span>
              ) : null}
              <span>{opt.label}</span>
              {opt.count !== undefined ? (
                <span
                  className={cn(
                    "font-mono text-[10.5px] tabular-nums",
                    active ? "text-[#0E7490] sm:text-sky-600/80" : "text-slate-400",
                  )}
                >
                  {opt.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </>
  );
}
