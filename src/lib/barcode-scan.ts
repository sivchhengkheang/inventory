export type ScannedSerialStatus =
  | "VALID"
  | "EMPTY"
  | "DUPLICATE_IN_BATCH"
  | "ALREADY_IN_STOCK";

export interface ScannedSerialCheck {
  code: string;
  status: ScannedSerialStatus;
  canAdd: boolean;
  message?: string;
}

/**
 * Normalizes a scanned barcode / serial text by trimming whitespace and
 * stripping invisible control characters emitted by some scanners.
 */
export function normalizeScannedSerial(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, "")
    .trim();
}

/**
 * Validates a scanned serial number against both the existing database serials
 * and the current pending Stock In batch queue.
 */
export function validateScannedSerial(
  raw: string,
  options: {
    existingSerials: ReadonlySet<string>;
    queuedSerials: ReadonlyArray<string>;
  },
): ScannedSerialCheck {
  const code = normalizeScannedSerial(raw);
  if (!code) {
    return {
      code: "",
      status: "EMPTY",
      canAdd: false,
      message: "Enter or scan a valid serial number",
    };
  }

  const normalizedUpper = code.toUpperCase();
  const inBatch = options.queuedSerials.some(
    (item) => normalizeScannedSerial(item).toUpperCase() === normalizedUpper,
  );
  if (inBatch) {
    return {
      code,
      status: "DUPLICATE_IN_BATCH",
      canAdd: false,
      message: "Already added in this batch",
    };
  }

  let alreadyExists = options.existingSerials.has(code);
  if (!alreadyExists) {
    for (const existing of options.existingSerials) {
      if (existing.trim().toUpperCase() === normalizedUpper) {
        alreadyExists = true;
        break;
      }
    }
  }

  if (alreadyExists) {
    return {
      code,
      status: "ALREADY_IN_STOCK",
      canAdd: false,
      message: "Already exists in stock",
    };
  }

  return {
    code,
    status: "VALID",
    canAdd: true,
  };
}
