/**
 * 1-Year Warranty calculation and status helpers anchored to deployment handover date.
 */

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
