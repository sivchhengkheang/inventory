import { describe, expect, it } from "vitest";
import {
  normalizeScannedSerial,
  validateScannedSerial,
} from "@/lib/barcode-scan";

describe("barcode-scan helpers", () => {
  it("normalizes scanned serials by trimming whitespace and control characters", () => {
    expect(normalizeScannedSerial("  KMPMINI26001\r\n")).toBe("KMPMINI26001");
    expect(normalizeScannedSerial("\u0002ABC-123\u0003 ")).toBe("ABC-123");
    expect(normalizeScannedSerial("   ")).toBe("");
    expect(normalizeScannedSerial(null)).toBe("");
  });

  it("validates scanned serials against empty input, batch queue, and existing stock", () => {
    const existing = new Set(["KMPMINI26001", "KMPMON26010"]);
    const queued = ["KMPMINI26002"];

    expect(
      validateScannedSerial("   ", {
        existingSerials: existing,
        queuedSerials: queued,
      }),
    ).toMatchObject({ status: "EMPTY", canAdd: false });

    expect(
      validateScannedSerial("kmpmini26002", {
        existingSerials: existing,
        queuedSerials: queued,
      }),
    ).toMatchObject({ status: "DUPLICATE_IN_BATCH", canAdd: false });

    expect(
      validateScannedSerial("KMPMINI26001\n", {
        existingSerials: existing,
        queuedSerials: queued,
      }),
    ).toMatchObject({ status: "ALREADY_IN_STOCK", canAdd: false });

    expect(
      validateScannedSerial("  KMPMINI26003  ", {
        existingSerials: existing,
        queuedSerials: queued,
      }),
    ).toEqual({ code: "KMPMINI26003", status: "VALID", canAdd: true });
  });
});
