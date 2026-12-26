import { describe, expect, it } from "vitest";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";

describe("date range helpers", () => {
  const ref = new Date(2026, 11, 4, 15, 30, 0); // 2026-12-04 15:30 local

  it("resolves today and yesterday presets", () => {
    const today = resolveDateRange({ range: "today" }, ref);
    expect(today.preset).toBe("today");
    expect(today.fromParam).toBe("2026-12-04");
    expect(today.toParam).toBe("2026-12-04");
    expect(today.displayRange).toBe("Dec 4, 2026");

    const yest = resolveDateRange({ range: "yesterday" }, ref);
    expect(yest.fromParam).toBe("2026-12-03");
    expect(yest.toParam).toBe("2026-12-03");
    expect(yest.displayRange).toBe("Dec 3, 2026");
  });

  it("resolves 7d, 30d, this_month, last_month, this_year, and 12m presets", () => {
    const r7 = resolveDateRange({ range: "7d" }, ref);
    expect(r7.fromParam).toBe("2026-11-28");
    expect(r7.toParam).toBe("2026-12-04");
    expect(r7.displayRange).toBe("Nov 28 – Dec 4, 2026");

    const tm = resolveDateRange({ range: "this_month" }, ref);
    expect(tm.fromParam).toBe("2026-12-01");
    expect(tm.toParam).toBe("2026-12-04");

    const lm = resolveDateRange({ range: "last_month" }, ref);
    expect(lm.fromParam).toBe("2026-11-01");
    expect(lm.toParam).toBe("2026-11-30");

    const ty = resolveDateRange({ range: "this_year" }, ref);
    expect(ty.fromParam).toBe("2026-01-01");
    expect(ty.toParam).toBe("2026-12-04");

    const m12 = resolveDateRange({ range: "12m" }, ref);
    expect(m12.fromParam).toBe("2026-01-01");
    expect(m12.toParam).toBe("2026-12-04");
  });

  it("resolves custom range and swaps inverted bounds", () => {
    const res = resolveDateRange({
      range: "custom",
      from: "2026-12-04",
      to: "2026-12-01",
    });
    expect(res.preset).toBe("custom");
    expect(res.fromParam).toBe("2026-12-01");
    expect(res.toParam).toBe("2026-12-04");
    expect(res.displayRange).toBe("Dec 1 – Dec 4, 2026");

    const filter = toPrismaDateFilter(res);
    expect(filter?.gte).toBeInstanceOf(Date);
    expect(filter?.lte).toBeInstanceOf(Date);
  });

  it("returns undefined Prisma filter for all time", () => {
    const res = resolveDateRange({ range: "all" }, ref);
    expect(res.displayRange).toBe("All time");
    expect(toPrismaDateFilter(res)).toBeUndefined();
  });

  it("resolves last_year and dynamic year_YYYY presets", () => {
    const ly = resolveDateRange({ range: "last_year" }, ref);
    expect(ly.preset).toBe("last_year");
    expect(ly.label).toBe("Last year");
    expect(ly.fromParam).toBe("2025-01-01");
    expect(ly.toParam).toBe("2025-12-31");

    const y2027 = resolveDateRange({ range: "year_2027" }, ref);
    expect(y2027.preset).toBe("year_2027");
    expect(y2027.label).toBe("2027");
    expect(y2027.fromParam).toBe("2027-01-01");
    expect(y2027.toParam).toBe("2027-12-31");
  });
});
