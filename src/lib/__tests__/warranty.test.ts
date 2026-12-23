import { describe, expect, it } from "vitest";
import {
  calculateWarrantyEnd,
  formatWarrantySummary,
  isWarrantyActive,
  validateWarrantyMonths,
  warrantyDaysRemaining,
} from "@/lib/warranty";

describe("warranty helpers", () => {
  it("calculates 1-year warranty end date from handover date", () => {
    const start = new Date("2026-03-15T00:00:00.000Z");
    const end = calculateWarrantyEnd(start, 12);
    expect(end.toISOString()).toBe("2027-03-15T00:00:00.000Z");
  });

  it("checks active vs expired warranty accurately", () => {
    const end = new Date("2027-03-15T00:00:00.000Z");
    expect(isWarrantyActive(end, new Date("2027-03-14T23:59:59.000Z"))).toBe(true);
    expect(isWarrantyActive(end, new Date("2027-03-15T00:00:00.000Z"))).toBe(true);
    expect(isWarrantyActive(end, new Date("2027-03-15T00:00:01.000Z"))).toBe(false);
    expect(isWarrantyActive(null)).toBe(false);
  });

  it("formats remaining and expired warranty summary", () => {
    const end = new Date("2026-12-14T00:00:00.000Z");
    const ref = new Date("2026-12-04T00:00:00.000Z");
    expect(warrantyDaysRemaining(end, ref)).toBe(10);
    expect(formatWarrantySummary(end, ref)).toEqual({
      label: "Valid · 10d left",
      valid: true,
      daysLeft: 10,
    });

    const pastRef = new Date("2026-12-20T00:00:00.000Z");
    expect(formatWarrantySummary(end, pastRef)).toEqual({
      label: "Expired · 6d ago",
      valid: false,
      daysLeft: -6,
    });

    expect(formatWarrantySummary(null)).toEqual({
      label: "No warranty",
      valid: false,
      daysLeft: null,
    });
  });

  it("validates warranty months (1–60 whole numbers required)", () => {
    expect(validateWarrantyMonths("1")).toEqual({ valid: true, months: 1 });
    expect(validateWarrantyMonths("12")).toEqual({ valid: true, months: 12 });
    expect(validateWarrantyMonths(" 60 ")).toEqual({ valid: true, months: 60 });

    expect(validateWarrantyMonths("")).toEqual({
      valid: false,
      error: "Warranty must be at least 1 month",
    });
    expect(validateWarrantyMonths("0")).toEqual({
      valid: false,
      error: "Warranty must be at least 1 month",
    });
    expect(validateWarrantyMonths("-3")).toEqual({
      valid: false,
      error: "Warranty must be at least 1 month",
    });
    expect(validateWarrantyMonths("1.5")).toEqual({
      valid: false,
      error: "Enter a whole number (1–60 months)",
    });
    expect(validateWarrantyMonths("abc")).toEqual({
      valid: false,
      error: "Enter a whole number (1–60 months)",
    });
    expect(validateWarrantyMonths("61")).toEqual({
      valid: false,
      error: "Warranty must be 60 months or less",
    });
  });
});
