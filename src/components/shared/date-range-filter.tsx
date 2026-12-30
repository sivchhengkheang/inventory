"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Popover } from "@base-ui/react/popover";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGlobalYear } from "@/components/layout/global-year-provider";
import {
  DATE_RANGE_PRESETS,
  endOfDay,
  formatDisplayRange,
  resolveDateRange,
  startOfDay,
  toYmd,
  type DateRangePreset,
} from "@/lib/date-range";
import { cn } from "@/lib/utils";

interface DateRangeFilterProps {
  preserveParams?: Record<string, string | undefined>;
  align?: "start" | "end";
  className?: string;
  compactMobile?: boolean;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function buildMonthCells(year: number, month: number): Array<Date | null> {
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(year, month, day));
  }
  return cells;
}

function sameDay(a: Date | undefined, b: Date | undefined): boolean {
  if (!a || !b) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function DateRangeFilter({
  preserveParams,
  align = "start",
  className,
  compactMobile = false,
}: DateRangeFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { setSelectedYear, yearChoices } = useGlobalYear();

  const active = resolveDateRange({
    range: searchParams.get("range") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
  });

  const [open, setOpen] = useState(false);
  const [draftPreset, setDraftPreset] = useState<DateRangePreset>(active.preset);
  const [draftFrom, setDraftFrom] = useState<Date | undefined>(active.from);
  const [draftTo, setDraftTo] = useState<Date | undefined>(active.to);

  // Right calendar month (left shows rightMonth - 1)
  const [rightMonth, setRightMonth] = useState<{ year: number; month: number }>(
    () => {
      const ref = active.to ?? new Date();
      return { year: ref.getFullYear(), month: ref.getMonth() };
    }
  );

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setDraftPreset(active.preset);
      setDraftFrom(active.from);
      setDraftTo(active.to);
      const ref = active.to ?? new Date();
      setRightMonth({ year: ref.getFullYear(), month: ref.getMonth() });
    }
    setOpen(nextOpen);
  }

  function shiftMonths(delta: number) {
    setRightMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  function selectPreset(preset: Exclude<DateRangePreset, "custom">) {
    const resolved = resolveDateRange({ range: preset });
    setDraftPreset(preset);
    setDraftFrom(resolved.from);
    setDraftTo(resolved.to);
    if (resolved.to) {
      setRightMonth({
        year: resolved.to.getFullYear(),
        month: resolved.to.getMonth(),
      });
    }
  }

  function handleDayClick(day: Date) {
    const todayEnd = endOfDay(new Date());
    if (day.getTime() > todayEnd.getTime()) return;

    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftPreset("custom");
      setDraftFrom(startOfDay(day));
      setDraftTo(undefined);
      return;
    }

    const from = startOfDay(day.getTime() < draftFrom.getTime() ? day : draftFrom);
    const to = endOfDay(day.getTime() < draftFrom.getTime() ? draftFrom : day);
    setDraftPreset("custom");
    setDraftFrom(from);
    setDraftTo(to);
  }

  function handleApply() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    if (preserveParams) {
      for (const [k, v] of Object.entries(preserveParams)) {
        if (v) params.set(k, v);
      }
    }

    const yearMatch = /^year_(\d{4})$/.exec(draftPreset);
    if (yearMatch) {
      setSelectedYear(yearMatch[1]);
    } else if (draftPreset === "this_year") {
      setSelectedYear(String(new Date().getFullYear()));
    } else if (draftPreset === "last_year") {
      setSelectedYear(String(new Date().getFullYear() - 1));
    } else {
      setSelectedYear("ALL");
    }

    if (draftPreset === "all") {
      params.delete("range");
      params.delete("from");
      params.delete("to");
    } else if (draftPreset === "custom") {
      if (!draftFrom && !draftTo) {
        params.delete("range");
        params.delete("from");
        params.delete("to");
      } else {
        const finalFrom = draftFrom ?? draftTo;
        const finalTo = draftTo ?? draftFrom;
        params.set("range", "custom");
        if (finalFrom) params.set("from", toYmd(finalFrom));
        if (finalTo) params.set("to", toYmd(finalTo));
      }
    } else {
      params.set("range", draftPreset);
      params.delete("from");
      params.delete("to");
    }

    setOpen(false);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const today = startOfDay(new Date());
  const leftMonthDate = new Date(rightMonth.year, rightMonth.month - 1, 1);
  const months = [
    {
      year: leftMonthDate.getFullYear(),
      month: leftMonthDate.getMonth(),
      side: "left" as const,
    },
    {
      year: rightMonth.year,
      month: rightMonth.month,
      side: "right" as const,
    },
  ];

  const draftSummary =
    draftPreset === "all"
      ? "All time"
      : formatDisplayRange(draftFrom, draftTo ?? draftFrom);

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        aria-label="Filter by date or year"
        data-compact-mobile={compactMobile ? "true" : undefined}
        className={cn(
          "clay-pill relative inline-flex h-8.5 items-center justify-center gap-1.5 rounded-full border border-white/85 px-2.5 text-xs text-slate-700 transition-all hover:text-slate-900 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2 sm:px-3",
          compactMobile && "size-11 rounded-full border-transparent bg-transparent p-0 shadow-none hover:bg-slate-100/80 sm:h-8.5 sm:w-auto sm:rounded-full sm:border-white/85 sm:px-3",
          active.preset !== "all" && "border-sky-200 bg-sky-50/90 text-sky-900",
          className
        )}
      >
        <CalendarDays
          className={cn(
            compactMobile ? "h-4.5 w-4.5 sm:h-3.5 sm:w-3.5" : "h-3.5 w-3.5",
            "shrink-0",
            active.preset !== "all" ? "text-sky-600" : "text-zinc-500"
          )}
        />
        {compactMobile && active.preset !== "all" ? (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-sky-600 sm:hidden"
          />
        ) : null}
        <span
          className={cn(
            "font-medium whitespace-nowrap",
            compactMobile && "hidden sm:inline",
            active.preset !== "all" ? "text-sky-900" : "text-zinc-900"
          )}
        >
          {active.preset === "custom"
            ? "Custom"
            : active.preset === "this_year"
              ? String(today.getFullYear())
              : active.preset === "last_year"
                ? String(today.getFullYear() - 1)
                : active.label}
        </span>
        {active.preset !== "all" && !active.preset.startsWith("year_") ? (
          <>
            <span className="hidden h-3.5 w-px bg-sky-200/80 xl:inline-block" />
            <span className="hidden font-mono text-[11px] whitespace-nowrap text-sky-700/85 xl:inline-block">
              {active.displayRange}
            </span>
          </>
        ) : null}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-zinc-400",
            compactMobile && "hidden sm:block",
          )}
        />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner
          align={align}
          side="bottom"
          sideOffset={6}
          className="z-50"
        >
          <Popover.Popup className="clay-surface max-h-[85dvh] w-[min(94vw,660px)] overflow-y-auto rounded-2xl border border-white/85 outline-none sm:overflow-hidden">
            <div className="flex flex-col sm:flex-row">
              {/* Left Preset Sidebar */}
              <div className="flex shrink-0 flex-wrap gap-1 border-b border-slate-200/60 bg-slate-50/50 p-2.5 sm:w-44 sm:flex-col sm:border-r sm:border-b-0">
                {DATE_RANGE_PRESETS.map((preset) => {
                  const isSelected = draftPreset === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => selectPreset(preset.value)}
                      className={cn(
                        "flex min-h-10 items-center justify-between rounded-xl px-3 text-left text-xs transition-all sm:h-7.5 sm:min-h-0 sm:px-2.5",
                        isSelected
                          ? "clay-pill ui-nav-active rounded-xl border border-white/85 font-semibold text-slate-900"
                          : "text-slate-600 hover:bg-slate-200/50 hover:text-slate-900"
                      )}
                    >
                      <span>{preset.label}</span>
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 text-sky-600" />
                      ) : null}
                    </button>
                  );
                })}
                {(() => {
                  const visibleYears = yearChoices.filter(
                    (y) => y <= today.getFullYear(),
                  );
                  if (visibleYears.length === 0) return null;
                  return (
                    <div className="flex w-full flex-wrap items-center gap-1 border-t border-slate-200/70 pt-1.5 sm:mt-1 sm:block sm:pt-2">
                      <p className="hidden px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 sm:block">
                        Year
                      </p>
                      <div className="flex flex-wrap gap-1 sm:px-1">
                        {visibleYears.map((y) => {
                          const presetKey = `year_${y}` as Exclude<
                            DateRangePreset,
                            "custom"
                          >;
                          const isSelected = draftPreset === presetKey;
                          return (
                            <button
                              key={y}
                              type="button"
                              onClick={() => selectPreset(presetKey)}
                              className={cn(
                                "flex h-7.5 min-w-14 items-center justify-center rounded-xl px-2.5 font-mono text-xs font-medium tabular-nums transition-all sm:h-7 sm:flex-1 sm:rounded-lg sm:text-[11px]",
                                isSelected
                                  ? "clay-pill ui-nav-active border border-white/85 font-semibold text-slate-900"
                                  : "text-slate-600 hover:bg-slate-200/50 hover:text-slate-900"
                              )}
                            >
                              {y}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Right Dual-Month Calendar + Footer */}
              <div className="flex flex-1 flex-col justify-between">
                <div className="grid grid-cols-1 gap-4 p-3 sm:grid-cols-2 sm:gap-5 sm:p-4">
                  {months.map((m) => {
                    const cells = buildMonthCells(m.year, m.month);
                    const isAtCurrentMonth =
                      m.year > today.getFullYear() ||
                      (m.year === today.getFullYear() &&
                        m.month >= today.getMonth());
                    return (
                      <div key={`${m.year}-${m.month}`} className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          {m.side === "left" ? (
                            <button
                              type="button"
                              onClick={() => shiftMonths(-1)}
                              aria-label="Previous month"
                              className="flex h-6 w-6 items-center justify-center rounded text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                            >
                              <ChevronLeft className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="w-6" />
                          )}

                          <span className="text-xs font-semibold text-zinc-900">
                            {MONTH_NAMES[m.month]} {m.year}
                          </span>

                          {m.side === "right" ? (
                            <button
                              type="button"
                              disabled={isAtCurrentMonth}
                              onClick={() => shiftMonths(1)}
                              aria-label="Next month"
                              className="flex h-6 w-6 items-center justify-center rounded text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                            >
                              <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="w-6" />
                          )}
                        </div>

                        <div className="grid grid-cols-7 text-center">
                          {WEEKDAYS.map((w) => (
                            <span
                              key={w}
                              className="py-1 text-[10px] font-medium text-zinc-400"
                            >
                              {w}
                            </span>
                          ))}

                          {cells.map((cell, idx) => {
                            if (!cell) {
                              return (
                                <div
                                  key={`empty-${m.year}-${m.month}-${idx}`}
                                  className="h-7"
                                />
                              );
                            }

                            const dayStart = startOfDay(cell);
                            const isFuture =
                              dayStart.getTime() > today.getTime();
                            const rangeStart = draftFrom
                              ? startOfDay(draftFrom)
                              : undefined;
                            const rangeEnd = draftTo
                              ? startOfDay(draftTo)
                              : rangeStart;

                            const isStart = sameDay(dayStart, rangeStart);
                            const isEnd = sameDay(dayStart, rangeEnd);
                            const isEdge = isStart || isEnd;
                            const inRange =
                              Boolean(rangeStart && rangeEnd) &&
                              dayStart.getTime() > rangeStart!.getTime() &&
                              dayStart.getTime() < rangeEnd!.getTime();

                            return (
                              <div
                                key={dayStart.toISOString()}
                                className={cn(
                                  "relative flex h-9 items-center justify-center sm:h-7",
                                  inRange && "bg-blue-50",
                                  isStart &&
                                    rangeEnd &&
                                    !sameDay(rangeStart, rangeEnd) &&
                                    "rounded-l-full bg-blue-50",
                                  isEnd &&
                                    rangeStart &&
                                    !sameDay(rangeStart, rangeEnd) &&
                                    "rounded-r-full bg-blue-50"
                                )}
                              >
                                <button
                                  type="button"
                                  disabled={isFuture}
                                  onClick={() => handleDayClick(cell)}
                                  className={cn(
                                    "relative z-10 flex h-9 w-9 items-center justify-center rounded-full font-mono text-xs tabular-nums transition-colors sm:h-7 sm:w-7 sm:text-[11px]",
                                    isEdge
                                      ? "bg-blue-600 font-semibold text-white"
                                      : isFuture
                                        ? "cursor-not-allowed text-zinc-300"
                                        : inRange
                                          ? "font-medium text-blue-900 hover:bg-blue-100"
                                          : "text-zinc-800 hover:bg-zinc-100"
                                  )}
                                >
                                  {cell.getDate()}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50/50 px-4 py-2.5">
                  <span className="font-mono text-[11px] text-zinc-500">
                    {draftSummary}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="button" size="xs" onClick={handleApply}>
                      Apply
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
