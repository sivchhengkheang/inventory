/**
 * 1-Year Warranty calculation and status helpers anchored to deployment handover date.
 */

export const MIN_WARRANTY_MONTHS = 1;
export const MAX_WARRANTY_MONTHS = 60;

export type WarrantyValidationResult =
  | { valid: true; months: number }
  | { valid: false; error: string };

/**
 * Validates user-entered warranty months (must be a whole number from 1 to 60).
 */
export function validateWarrantyMonths(raw: string): WarrantyValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Warranty must be at least 1 month" };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return {
      valid: false,
      error: "Enter a whole number (1–60 months)",
    };
  }
  if (parsed < MIN_WARRANTY_MONTHS) {
    return {
      valid: false,
      error: "Warranty must be at least 1 month",
    };
  }
  if (parsed > MAX_WARRANTY_MONTHS) {
    return {
      valid: false,
      error: `Warranty must be ${MAX_WARRANTY_MONTHS} months or less`,
    };
  }
  return { valid: true, months: parsed };
}

export function calculateWarrantyEnd(
  handoverDate: Date,
  warrantyMonths = 12
): Date {
  const end = new Date(handoverDate.getTime());
  end.setUTCMonth(end.getUTCMonth() + warrantyMonths);
  return end;
}

export function isWarrantyActive(
  warrantyEnd: Date | null | undefined,
  referenceDate: Date = new Date()
): boolean {
  if (!warrantyEnd) return false;
  return warrantyEnd.getTime() >= referenceDate.getTime();
}

export function warrantyDaysRemaining(
  warrantyEnd: Date | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!warrantyEnd) return null;
  const diffMs = warrantyEnd.getTime() - referenceDate.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function formatWarrantySummary(
  warrantyEnd: Date | null | undefined,
  referenceDate: Date = new Date()
): { label: string; valid: boolean; daysLeft: number | null } {
  const daysLeft = warrantyDaysRemaining(warrantyEnd, referenceDate);
  if (daysLeft === null) {
    return { label: "No warranty", valid: false, daysLeft: null };
  }
  if (daysLeft >= 0) {
    return { label: `Valid · ${daysLeft}d left`, valid: true, daysLeft };
  }
  return {
    label: `Expired · ${Math.abs(daysLeft)}d ago`,
    valid: false,
    daysLeft,
  };
}
