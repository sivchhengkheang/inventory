export type DateRangePreset =
  | "all"
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "this_month"
  | "last_month"
  | "this_year"
  | "last_year"
  | "12m"
  | `year_${number}`
  | "custom";

export interface DateRangeInput {
  range?: string;
  from?: string;
  to?: string;
}

export interface ResolvedDateRange {
  preset: DateRangePreset;
  from?: Date;
  to?: Date;
  fromParam: string;
  toParam: string;
  label: string;
  displayRange: string;
}

export const DATE_RANGE_PRESETS: Array<{
  value: Exclude<DateRangePreset, "custom" | `year_${number}`>;
  label: string;
}> = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_year", label: "This year" },
  { value: "last_year", label: "Last year" },
  { value: "12m", label: "Last 12 months" },
];

export function startOfDay(date: Date): Date {
  const d = new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date: Date): Date {
  const d = new Date(date.getTime());
  d.setHours(23, 59, 59, 999);
  return d;
}

export function parseYmd(value: string | undefined): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(y, m - 1, d);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== y ||
    parsed.getMonth() !== m - 1 ||
    parsed.getDate() !== d
  ) {
    return undefined;
  }
  return parsed;
}

export function toYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatDisplayRange(
  from: Date | undefined,
  to: Date | undefined
): string {
  if (!from && !to) return "All time";
  if (from && !to) {
    return `From ${MONTH_SHORT[from.getMonth()]} ${from.getDate()}, ${from.getFullYear()}`;
  }
  if (!from && to) {
    return `Until ${MONTH_SHORT[to.getMonth()]} ${to.getDate()}, ${to.getFullYear()}`;
  }
  if (!from || !to) return "All time";

  const sameYear = from.getFullYear() === to.getFullYear();
  const sameMonth = sameYear && from.getMonth() === to.getMonth();
  const sameDay = sameMonth && from.getDate() === to.getDate();

  if (sameDay) {
    return `${MONTH_SHORT[from.getMonth()]} ${from.getDate()}, ${from.getFullYear()}`;
  }
  if (sameYear) {
    return `${MONTH_SHORT[from.getMonth()]} ${from.getDate()} – ${MONTH_SHORT[to.getMonth()]} ${to.getDate()}, ${to.getFullYear()}`;
  }
  return `${MONTH_SHORT[from.getMonth()]} ${from.getDate()}, ${from.getFullYear()} – ${MONTH_SHORT[to.getMonth()]} ${to.getDate()}, ${to.getFullYear()}`;
}

export function resolveDateRange(
  input: DateRangeInput,
  now: Date = new Date()
): ResolvedDateRange {
  const raw = (input.range ?? "all").toLowerCase();

  function build(
    preset: DateRangePreset,
    label: string,
    from?: Date,
    to?: Date
  ): ResolvedDateRange {
    return {
      preset,
      from,
      to,
      fromParam: from ? toYmd(from) : "",
      toParam: to ? toYmd(to) : "",
      label,
      displayRange: formatDisplayRange(from, to),
    };
  }

  if (raw === "today") {
    return build("today", "Today", startOfDay(now), endOfDay(now));
  }

  if (raw === "yesterday") {
    const y = new Date(now.getTime());
    y.setDate(y.getDate() - 1);
    return build("yesterday", "Yesterday", startOfDay(y), endOfDay(y));
  }

  const daysMap: Record<string, { days: number; label: string }> = {
    "7d": { days: 7, label: "Last 7 days" },
    "30d": { days: 30, label: "Last 30 days" },
    "90d": { days: 90, label: "Last 90 days" },
  };

  if (raw in daysMap) {
    const { days, label } = daysMap[raw];
    const fromDate = new Date(now.getTime());
    fromDate.setDate(fromDate.getDate() - (days - 1));
    return build(
      raw as DateRangePreset,
      label,
      startOfDay(fromDate),
      endOfDay(now)
    );
  }

  if (raw === "this_month") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return build("this_month", "This month", startOfDay(first), endOfDay(now));
  }

  if (raw === "last_month") {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return build("last_month", "Last month", startOfDay(first), endOfDay(last));
  }

  if (raw === "this_year") {
    const first = new Date(now.getFullYear(), 0, 1);
    return build("this_year", "This year", startOfDay(first), endOfDay(now));
  }

  if (raw === "last_year") {
    const y = now.getFullYear() - 1;
    const first = new Date(y, 0, 1);
    const last = new Date(y, 11, 31);
    return build("last_year", "Last year", startOfDay(first), endOfDay(last));
  }

  const yearMatch = /^year_(\d{4})$/.exec(raw);
  if (yearMatch) {
    const y = Number(yearMatch[1]);
    if (y >= 2000 && y <= 2100) {
      const first = new Date(y, 0, 1);
      const last = new Date(y, 11, 31);
      return build(
        `year_${y}` as DateRangePreset,
        String(y),
        startOfDay(first),
        endOfDay(last),
      );
    }
  }

  if (raw === "12m") {
    const first = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    return build("12m", "Last 12 months", startOfDay(first), endOfDay(now));
  }

  if (raw === "custom") {
    const parsedFrom = parseYmd(input.from);
    const parsedTo = parseYmd(input.to);
    if (parsedFrom || parsedTo) {
      let from = parsedFrom ? startOfDay(parsedFrom) : undefined;
      let to = parsedTo ? endOfDay(parsedTo) : undefined;
      if (from && to && from.getTime() > to.getTime()) {
        const tmp = from;
        from = startOfDay(to);
        to = endOfDay(tmp);
      }
      const res = build("custom", "Custom", from, to);
      return { ...res, label: res.displayRange };
    }
  }

  return build("all", "All time");
}

export function toPrismaDateFilter(
  resolved: ResolvedDateRange
): { gte?: Date; lte?: Date } | undefined {
  if (!resolved.from && !resolved.to) return undefined;
  return {
    ...(resolved.from ? { gte: resolved.from } : {}),
    ...(resolved.to ? { lte: resolved.to } : {}),
  };
}
