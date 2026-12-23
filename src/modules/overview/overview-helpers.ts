import {
  endOfDay,
  startOfDay,
  toYmd,
  type ResolvedDateRange,
} from "@/lib/date-range";

export type MovementFeedFilter = "ALL" | "IN" | "OUT" | "COLLECT";

export interface OverviewMovementEntry {
  id: string;
  movementType: string;
  quantity: number;
  note: string | null;
  createdAt: Date | string;
  item: { id?: string; name: string };
  componentUnit: { id: string; serialNumber: string } | null;
  fromLocation: { name: string } | null;
  toLocation: { name: string } | null;
  performedBy: { name: string };
}

export interface CollapsedMovementEntry extends OverviewMovementEntry {
  collapsedCount: number;
  serialNumbers: string[];
}

export interface MovementDateGroup {
  key: string;
  label: string;
  items: CollapsedMovementEntry[];
}

export interface MovementTrendBucket {
  key: string;
  label: string;
  shortLabel: string;
  stockIn: number;
  deployOut: number;
}

export interface MovementTrendSeries {
  buckets: MovementTrendBucket[];
  totalIn: number;
  totalOut: number;
  maxCount: number;
  granularity: "4h" | "day" | "week" | "month";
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

function toDate(value: Date | string): Date {
  return typeof value === "string" ? new Date(value) : value;
}

function toMinuteKey(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${toYmd(date)} ${hh}:${mm}`;
}

export function matchesMovementFilter(
  movementType: string,
  filter: MovementFeedFilter,
): boolean {
  if (filter === "ALL") return true;
  if (filter === "IN") {
    return (
      movementType === "IN" ||
      movementType === "SALVAGE_IN" ||
      movementType === "RETURN_TO_SCHOOL"
    );
  }
  if (filter === "OUT") {
    return (
      movementType === "DEPLOY_OUT" ||
      movementType === "WARRANTY_REPLACE_OUT"
    );
  }
  if (filter === "COLLECT") {
    return movementType === "COLLECT_IN";
  }
  return true;
}

function formatDateHeaderLabel(date: Date, now: Date): string {
  const ymd = toYmd(date);
  const todayYmd = toYmd(now);
  if (ymd === todayYmd) return "Today";

  const yesterday = new Date(now.getTime());
  yesterday.setDate(yesterday.getDate() - 1);
  if (ymd === toYmd(yesterday)) return "Yesterday";

  const base = `${MONTH_SHORT[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === now.getFullYear()
    ? base
    : `${base}, ${date.getFullYear()}`;
}

function canCollapseStockIn(
  prev: CollapsedMovementEntry,
  next: OverviewMovementEntry,
): boolean {
  if (prev.movementType !== "IN" || next.movementType !== "IN") {
    return false;
  }
  const prevItemKey = prev.item.id ?? prev.item.name;
  const nextItemKey = next.item.id ?? next.item.name;
  if (prevItemKey !== nextItemKey) return false;
  if ((prev.fromLocation?.name ?? "Office") !== (next.fromLocation?.name ?? "Office")) {
    return false;
  }
  if ((prev.toLocation?.name ?? "Consumed") !== (next.toLocation?.name ?? "Consumed")) {
    return false;
  }
  if (prev.performedBy.name !== next.performedBy.name) return false;
  if ((prev.note ?? "") !== (next.note ?? "")) return false;
  return toMinuteKey(toDate(prev.createdAt)) === toMinuteKey(toDate(next.createdAt));
}

/**
 * Filters movements by chip, collapses consecutive identical Stock In entries
 * from the same minute, and groups entries under Today / Yesterday / Date headers.
 */
export function groupAndCollapseMovements(
  movements: OverviewMovementEntry[],
  options: {
    filter?: MovementFeedFilter;
    collapseSameMinuteIn?: boolean;
    now?: Date;
  } = {},
): MovementDateGroup[] {
  const filter = options.filter ?? "ALL";
  const collapseSameMinuteIn = options.collapseSameMinuteIn ?? true;
  const now = options.now ?? new Date();

  const filtered = movements.filter((m) =>
    matchesMovementFilter(m.movementType, filter),
  );

  const collapsed: CollapsedMovementEntry[] = [];
  for (const item of filtered) {
    const prev = collapsed[collapsed.length - 1];
    if (collapseSameMinuteIn && prev && canCollapseStockIn(prev, item)) {
      prev.quantity += item.quantity;
      prev.collapsedCount += 1;
      if (item.componentUnit?.serialNumber) {
        prev.serialNumbers.push(item.componentUnit.serialNumber);
      }
      prev.componentUnit = null;
      continue;
    }

    collapsed.push({
      ...item,
      collapsedCount: 1,
      serialNumbers: item.componentUnit?.serialNumber
        ? [item.componentUnit.serialNumber]
        : [],
    });
  }

  const groups: MovementDateGroup[] = [];
  const groupMap = new Map<string, MovementDateGroup>();
  for (const entry of collapsed) {
    const date = toDate(entry.createdAt);
    const key = toYmd(date);
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        label: formatDateHeaderLabel(date, now),
        items: [],
      };
      groupMap.set(key, group);
      groups.push(group);
    }
    group.items.push(entry);
  }

  return groups;
}

/**
 * Aggregates Stock In vs. Deploy Out movements into time buckets matching the active date filter.
 */
export function buildMovementTrendSeries(
  movements: Array<{
    movementType: string;
    quantity: number;
    createdAt: Date | string;
  }>,
  resolvedRange: Pick<ResolvedDateRange, "preset" | "from" | "to">,
  now: Date = new Date(),
): MovementTrendSeries {
  const relevant = movements.map((m) => ({
    ...m,
    date: toDate(m.createdAt),
  }));

  const isIn = (t: string) => t === "IN" || t === "SALVAGE_IN";
  const isOut = (t: string) =>
    t === "DEPLOY_OUT" || t === "WARRANTY_REPLACE_OUT";

  const end = resolvedRange.to ? endOfDay(resolvedRange.to) : endOfDay(now);
  let start = resolvedRange.from ? startOfDay(resolvedRange.from) : undefined;

  if (!start) {
    if (relevant.length > 0) {
      const earliest = relevant.reduce(
        (min, m) => (m.date < min ? m.date : min),
        relevant[0].date,
      );
      const sixMonthsAgo = new Date(end.getFullYear(), end.getMonth() - 5, 1);
      start = startOfDay(earliest < sixMonthsAgo ? earliest : sixMonthsAgo);
    } else {
      start = startOfDay(new Date(end.getFullYear(), end.getMonth() - 5, 1));
    }
  }

  const daySpan =
    Math.max(
      1,
      Math.round(
        (startOfDay(end).getTime() - startOfDay(start).getTime()) / 86_400_000,
      ) + 1,
    );

  const buckets: MovementTrendBucket[] = [];
  const bucketMap = new Map<string, MovementTrendBucket>();
  let granularity: MovementTrendSeries["granularity"] = "day";

  if (
    resolvedRange.preset === "today" ||
    resolvedRange.preset === "yesterday" ||
    daySpan <= 1
  ) {
    granularity = "4h";
    const baseYmd = toYmd(start);
    const slotLabels = [
      { label: "00:00–04:00", shortLabel: "00h" },
      { label: "04:00–08:00", shortLabel: "04h" },
      { label: "08:00–12:00", shortLabel: "08h" },
      { label: "12:00–16:00", shortLabel: "12h" },
      { label: "16:00–20:00", shortLabel: "16h" },
      { label: "20:00–24:00", shortLabel: "20h" },
    ];
    for (let i = 0; i < 6; i++) {
      const bucket: MovementTrendBucket = {
        key: `${baseYmd}-${i}`,
        label: slotLabels[i].label,
        shortLabel: slotLabels[i].shortLabel,
        stockIn: 0,
        deployOut: 0,
      };
      buckets.push(bucket);
      bucketMap.set(bucket.key, bucket);
    }
    for (const m of relevant) {
      if (toYmd(m.date) !== baseYmd) continue;
      const slot = Math.min(5, Math.floor(m.date.getHours() / 4));
      const b = bucketMap.get(`${baseYmd}-${slot}`);
      if (!b) continue;
      if (isIn(m.movementType)) b.stockIn += m.quantity;
      if (isOut(m.movementType)) b.deployOut += m.quantity;
    }
  } else if (daySpan <= 35) {
    granularity = "day";
    const cursor = startOfDay(start);
    const limit = startOfDay(end);
    while (cursor <= limit) {
      const key = toYmd(cursor);
      const label = `${MONTH_SHORT[cursor.getMonth()]} ${cursor.getDate()}`;
      const bucket: MovementTrendBucket = {
        key,
        label,
        shortLabel:
          daySpan <= 10 ? label : `${cursor.getMonth() + 1}/${cursor.getDate()}`,
        stockIn: 0,
        deployOut: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
      cursor.setDate(cursor.getDate() + 1);
    }
    for (const m of relevant) {
      const b = bucketMap.get(toYmd(m.date));
      if (!b) continue;
      if (isIn(m.movementType)) b.stockIn += m.quantity;
      if (isOut(m.movementType)) b.deployOut += m.quantity;
    }
  } else if (daySpan <= 120) {
    granularity = "week";
    const baseMs = startOfDay(start).getTime();
    const weekMs = 7 * 86_400_000;
    const totalWeeks = Math.max(1, Math.ceil(daySpan / 7));
    for (let w = 0; w < totalWeeks; w++) {
      const wStart = new Date(baseMs + w * weekMs);
      const key = `w-${w}`;
      const short = `${MONTH_SHORT[wStart.getMonth()]} ${wStart.getDate()}`;
      const bucket: MovementTrendBucket = {
        key,
        label: `Week of ${short}`,
        shortLabel: short,
        stockIn: 0,
        deployOut: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }
    for (const m of relevant) {
      const idx = Math.floor((startOfDay(m.date).getTime() - baseMs) / weekMs);
      const b = bucketMap.get(`w-${Math.max(0, Math.min(totalWeeks - 1, idx))}`);
      if (!b) continue;
      if (isIn(m.movementType)) b.stockIn += m.quantity;
      if (isOut(m.movementType)) b.deployOut += m.quantity;
    }
  } else {
    granularity = "month";
    const startMonth = new Date(start.getFullYear(), start.getMonth(), 1);
    const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
    const monthDiff =
      (endMonth.getFullYear() - startMonth.getFullYear()) * 12 +
      (endMonth.getMonth() - startMonth.getMonth());
    const clampedStart =
      monthDiff > 11
        ? new Date(endMonth.getFullYear(), endMonth.getMonth() - 11, 1)
        : startMonth;
    const cursor = new Date(clampedStart.getTime());
    while (cursor <= endMonth) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
      const monthName = MONTH_SHORT[cursor.getMonth()];
      const bucket: MovementTrendBucket = {
        key,
        label: `${monthName} ${cursor.getFullYear()}`,
        shortLabel: monthName,
        stockIn: 0,
        deployOut: 0,
      };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
      cursor.setMonth(cursor.getMonth() + 1);
    }
    for (const m of relevant) {
      const key = `${m.date.getFullYear()}-${String(m.date.getMonth() + 1).padStart(2, "0")}`;
      const b = bucketMap.get(key);
      if (!b) continue;
      if (isIn(m.movementType)) b.stockIn += m.quantity;
      if (isOut(m.movementType)) b.deployOut += m.quantity;
    }
  }

  let totalIn = 0;
  let totalOut = 0;
  let maxCount = 0;
  for (const b of buckets) {
    totalIn += b.stockIn;
    totalOut += b.deployOut;
    if (b.stockIn > maxCount) maxCount = b.stockIn;
    if (b.deployOut > maxCount) maxCount = b.deployOut;
  }

  return {
    buckets,
    totalIn,
    totalOut,
    maxCount,
    granularity,
  };
}

export function computeStockProgress(
  current: number,
  min: number,
): { percent: number; tone: "rose" | "amber" } {
  const safeMin = Math.max(1, min);
  const percent = Math.max(0, Math.min(100, Math.round((current / safeMin) * 100)));
  return {
    percent,
    tone: current <= 0 || percent <= 30 ? "rose" : "amber",
  };
}
