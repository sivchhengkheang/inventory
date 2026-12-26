import { describe, expect, it } from "vitest";
import {
  buildYearOptions,
  collectAvailableYears,
  extractAvailableYears,
  filterByYear,
  getRecordYear,
  getRecordYearKey,
  groupByYear,
  summarizeDeploymentsByYear,
} from "@/lib/year-group";

describe("year-group helpers", () => {
  it("extracts calendar years safely across date strings, UTC timestamps, and Cambodia timezone", () => {
    expect(getRecordYear("2026-01-15")).toBe(2026);
    expect(getRecordYear("2027-03-01")).toBe(2027);
    // 2026-12-31T18:30:00Z is 2027-01-01 01:30:00 in Asia/Phnom_Penh (+07:00)
    expect(getRecordYear("2026-12-31T18:30:00.000Z")).toBe(2027);
    // 2026-12-31T16:30:00Z is 2026-12-31 23:30:00 in Asia/Phnom_Penh
    expect(getRecordYear(new Date("2026-12-31T16:30:00.000Z"))).toBe(2026);
    expect(getRecordYear(null)).toBeNull();
    expect(getRecordYear("not-a-date")).toBeNull();
    expect(getRecordYearKey(undefined)).toBe("UNKNOWN");
  });

  it("extracts sorted years, builds pill options, filters, and groups newest-first", () => {
    const records = [
      { id: "a", date: "2026-05-01" },
      { id: "b", date: "2027-01-10" },
      { id: "c", date: "2025-11-20" },
      { id: "d", date: "2026-12-15" },
      { id: "e", date: null as string | null },
    ];

    expect(extractAvailableYears(records, (r) => r.date)).toEqual([
      2027, 2026, 2025,
    ]);

    expect(buildYearOptions(records, (r) => r.date)).toEqual([
      { value: "ALL", label: "All Years", count: 5 },
      { value: "2027", label: "2027", count: 1 },
      { value: "2026", label: "2026", count: 2 },
      { value: "2025", label: "2025", count: 1 },
      { value: "UNKNOWN", label: "No Date", count: 1 },
    ]);

    expect(filterByYear(records, "ALL", (r) => r.date)).toHaveLength(5);
    expect(
      filterByYear(records, "2026", (r) => r.date).map((r) => r.id),
    ).toEqual(["a", "d"]);
    expect(
      filterByYear(records, "UNKNOWN", (r) => r.date).map((r) => r.id),
    ).toEqual(["e"]);

    const groups = groupByYear(records, (r) => r.date);
    expect(groups.map((g) => g.label)).toEqual([
      "2027",
      "2026",
      "2025",
      "No Date",
    ]);
    expect(groups[1].items.map((r) => r.id)).toEqual(["a", "d"]);
  });

  it("summarizes non-cancelled deployments by year for KPI tracking", () => {
    const summaries = summarizeDeploymentsByYear([
      {
        handoverDate: "2026-06-01",
        allocationType: "SCHOOL",
        stationCount: 20,
        setCount: 20,
        serverSetCount: 1,
        _count: { components: 40 },
        totalAmount: "12000.50",
        cancelledAt: null,
      },
      {
        handoverDate: "2026-08-15",
        allocationType: "CUSTOMER",
        stationCount: 5,
        _count: { components: 5 },
        totalAmount: "3000",
        cancelledAt: null,
      },
      {
        handoverDate: "2026-09-01",
        allocationType: "SCHOOL",
        stationCount: 10,
        _count: { components: 10 },
        totalAmount: "9999",
        cancelledAt: "2026-09-02",
      },
      {
        handoverDate: "2027-01-20",
        allocationType: "DONATE",
        stationCount: 15,
        componentsCount: 30,
        totalAmount: 5000,
        cancelledAt: null,
      },
    ]);

    expect(summaries).toEqual([
      {
        year: 2027,
        orders: 1,
        schoolOrders: 0,
        saleOrders: 0,
        otherOrders: 1,
        stations: 15,
        miniSets: 0,
        serverSets: 0,
        units: 30,
        totalValue: 5000,
      },
      {
        year: 2026,
        orders: 2,
        schoolOrders: 1,
        saleOrders: 1,
        otherOrders: 0,
        stations: 25,
        miniSets: 20,
        serverSets: 1,
        units: 45,
        totalValue: 15000.5,
      },
    ]);
  });

  it("collectAvailableYears shows only current year and past years with data (hides future years)", () => {
    const now2026 = new Date("2026-12-26T02:00:00.000Z");
    // No data yet: only current year (no empty 2024/2025/2027)
    expect(collectAvailableYears([], now2026)).toEqual([2026]);
    // Only 2026 data: still just [2026]
    expect(collectAvailableYears(["2026-03-10", "2026-11-01"], now2026)).toEqual([
      2026,
    ]);
    // Future 2027 record stays hidden while still in 2026
    expect(collectAvailableYears(["2026-03-10", "2027-01-15"], now2026)).toEqual([
      2026,
    ]);
    // Past 2025 record with real data IS shown
    expect(collectAvailableYears(["2025-09-01", "2026-03-10"], now2026)).toEqual([
      2026,
      2025,
    ]);
    // Moving to 2027 automatically shows 2027 while keeping 2026 (which has data)
    const now2027 = new Date("2027-01-02T02:00:00.000Z");
    expect(collectAvailableYears(["2026-03-10"], now2027)).toEqual([2027, 2026]);
  });
});
