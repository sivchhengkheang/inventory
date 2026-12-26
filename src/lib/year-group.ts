export const APP_TIMEZONE = "Asia/Phnom_Penh";

const YEAR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
});

export interface YearGroup<T> {
  key: string;
  year: number | null;
  label: string;
  items: T[];
}

export interface YearOption {
  value: string;
  label: string;
  count: number;
}

/**
 * Extract the calendar year for a record date using Cambodia timezone
 * for timestamps, or the literal YYYY prefix for date-only strings.
 */
export function getRecordYear(
  value: Date | string | null | undefined,
): number | null {
  if (!value) return null;

  if (typeof value === "string") {
    const trimmed = value.trim();
    const dateOnlyMatch = /^(\d{4})-\d{2}-\d{2}$/.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      return Number.isInteger(year) ? year : null;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    const year = Number(YEAR_FORMATTER.format(parsed));
    return Number.isInteger(year) ? year : null;
  }

  if (Number.isNaN(value.getTime())) return null;
  const year = Number(YEAR_FORMATTER.format(value));
  return Number.isInteger(year) ? year : null;
}

export function getRecordYearKey(
  value: Date | string | null | undefined,
): string {
  const year = getRecordYear(value);
  return year !== null ? String(year) : "UNKNOWN";
}

/**
 * Returns distinct years found in a collection, sorted newest-first.
 */
export function extractAvailableYears<T>(
  items: readonly T[],
  getDate: (item: T) => Date | string | null | undefined,
): number[] {
  const years = new Set<number>();
  for (const item of items) {
    const year = getRecordYear(getDate(item));
    if (year !== null) years.add(year);
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Returns sorted descending list containing the current calendar year (Cambodia timezone)
 * plus past years that actually appear in the provided record dates.
 * Future years are hidden until the calendar reaches them.
 */
export function collectAvailableYears(
  dates: ReadonlyArray<Date | string | null | undefined>,
  now: Date = new Date(),
): number[] {
  const years = new Set<number>();
  const currentYear = getRecordYear(now);
  if (currentYear !== null) {
    years.add(currentYear);
  }
  for (const date of dates) {
    const year = getRecordYear(date);
    if (year !== null && (currentYear === null || year <= currentYear)) {
      years.add(year);
    }
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Builds pill filter options (`All Years`, `2027`, `2026`, ...) with counts.
 */
export function buildYearOptions<T>(
  items: readonly T[],
  getDate: (item: T) => Date | string | null | undefined,
): YearOption[] {
  const counts = new Map<number, number>();
  let unknownCount = 0;

  for (const item of items) {
    const year = getRecordYear(getDate(item));
    if (year === null) {
      unknownCount += 1;
    } else {
      counts.set(year, (counts.get(year) ?? 0) + 1);
    }
  }

  const years = Array.from(counts.keys()).sort((a, b) => b - a);
  const options: YearOption[] = [
    { value: "ALL", label: "All Years", count: items.length },
    ...years.map((year) => ({
      value: String(year),
      label: String(year),
      count: counts.get(year) ?? 0,
    })),
  ];

  if (unknownCount > 0) {
    options.push({ value: "UNKNOWN", label: "No Date", count: unknownCount });
  }

  return options;
}

/**
 * Filters items by selected year key (`"ALL"`, `"2026"`, `"UNKNOWN"`, etc.).
 */
export function filterByYear<T>(
  items: readonly T[],
  selectedYear: string,
  getDate: (item: T) => Date | string | null | undefined,
): T[] {
  if (!selectedYear || selectedYear === "ALL") return [...items];
  return items.filter((item) => getRecordYearKey(getDate(item)) === selectedYear);
}

/**
 * Groups items by calendar year (newest-first), keeping relative order inside each group.
 * Undated items (if any) are placed last under "No Date".
 */
export function groupByYear<T>(
  items: readonly T[],
  getDate: (item: T) => Date | string | null | undefined,
): YearGroup<T>[] {
  const buckets = new Map<string, YearGroup<T>>();

  for (const item of items) {
    const year = getRecordYear(getDate(item));
    const key = year !== null ? String(year) : "UNKNOWN";
    let group = buckets.get(key);
    if (!group) {
      group = {
        key,
        year,
        label: year !== null ? String(year) : "No Date",
        items: [],
      };
      buckets.set(key, group);
    }
    group.items.push(item);
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.year === null && b.year === null) return 0;
    if (a.year === null) return 1;
    if (b.year === null) return -1;
    return b.year - a.year;
  });
}

export interface DeploymentSummaryInput {
  handoverDate: Date | string;
  allocationType: string;
  stationCount: number;
  setCount?: number | null;
  serverSetCount?: number | null;
  activeUnitsOut?: number;
  totalAmount?: unknown;
  cancelledAt?: Date | string | null;
  _count?: { components: number; stations?: number };
  componentsCount?: number;
}

export interface YearlyDeploymentSummary {
  year: number;
  orders: number;
  schoolOrders: number;
  saleOrders: number;
  otherOrders: number;
  stations: number;
  miniSets: number;
  serverSets: number;
  units: number;
  totalValue: number;
}

/**
 * Aggregates non-cancelled deployments by handover calendar year for KPI summaries.
 */
export function summarizeDeploymentsByYear(
  deployments: readonly DeploymentSummaryInput[],
): YearlyDeploymentSummary[] {
  const map = new Map<number, YearlyDeploymentSummary>();

  for (const d of deployments) {
    if (d.cancelledAt) continue;
    const year = getRecordYear(d.handoverDate);
    if (year === null) continue;

    let entry = map.get(year);
    if (!entry) {
      entry = {
        year,
        orders: 0,
        schoolOrders: 0,
        saleOrders: 0,
        otherOrders: 0,
        stations: 0,
        miniSets: 0,
        serverSets: 0,
        units: 0,
        totalValue: 0,
      };
      map.set(year, entry);
    }

    entry.orders += 1;
    const type = d.allocationType.toUpperCase();
    if (type === "SCHOOL") entry.schoolOrders += 1;
    else if (type === "CUSTOMER") entry.saleOrders += 1;
    else entry.otherOrders += 1;

    entry.stations += d.stationCount || 0;
    entry.miniSets += d.setCount || 0;
    entry.serverSets += d.serverSetCount || 0;
    entry.units +=
      d.activeUnitsOut ??
      d.componentsCount ??
      d._count?.components ??
      d.stationCount ??
      0;

    if (d.totalAmount !== null && d.totalAmount !== undefined) {
      const numeric = Number(d.totalAmount);
      if (Number.isFinite(numeric)) entry.totalValue += numeric;
    }
  }

  return Array.from(map.values()).sort((a, b) => b.year - a.year);
}
