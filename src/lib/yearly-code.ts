/** Resolve the 4-digit calendar year in Asia/Phnom_Penh timezone cleanly. */
export function getPhnomPenhYear(date: Date): string {
  try {
    const year = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Phnom_Penh",
      year: "numeric",
    }).format(date);
    if (/^\d{4}$/.test(year)) {
      return year;
    }
  } catch {
    // Fallback to UTC year below
  }
  return date.toISOString().slice(0, 4);
}

/** Compute the next sequential `<PREFIX>0001` code given existing codes for that prefix. */
export function computeNextYearlyCode(
  prefix: string,
  existingCodes: string[],
): string {
  let maxSeq = 0;
  for (const code of existingCodes) {
    if (!code.startsWith(prefix)) continue;
    const suffix = code.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const n = Number.parseInt(suffix, 10);
      if (Number.isSafeInteger(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function getFixYearPrefix(collectedDate: Date): string {
  return `FIX${getPhnomPenhYear(collectedDate)}_`;
}

export function getPurchaseOrderYearPrefix(orderDate: Date): string {
  return `PO${getPhnomPenhYear(orderDate)}_`;
}
