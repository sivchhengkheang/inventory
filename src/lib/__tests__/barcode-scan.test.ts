import { describe, expect, it } from "vitest";
import {
  dedupeDetectedCodes,
  extractImageFilesFromClipboard,
  formatCameraError,
} from "@/lib/barcode-detector";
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

  it("deduplicates and normalizes detected barcode results", () => {
    expect(
      dedupeDetectedCodes([
        { rawValue: "  KMP-001\r\n" },
        { rawValue: "kmp-001" },
        { rawValue: "   " },
        { rawValue: null },
        { rawValue: "\u0002KMP-002\u0003" },
      ]),
    ).toEqual(["KMP-001", "KMP-002"]);
  });

  it("extracts only image files from clipboard data", () => {
    const imageFile = { name: "label.png", type: "image/png" } as File;
    const textFile = { name: "notes.txt", type: "text/plain" } as File;

    expect(
      extractImageFilesFromClipboard({
        items: [
          {
            kind: "string",
            type: "text/plain",
            getAsFile: () => null,
          },
          {
            kind: "file",
            type: "image/png",
            getAsFile: () => imageFile,
          },
        ],
        files: [],
      } as unknown as DataTransfer),
    ).toEqual([imageFile]);

    expect(
      extractImageFilesFromClipboard({
        items: [],
        files: [textFile, imageFile],
      } as unknown as DataTransfer),
    ).toEqual([imageFile]);

    expect(extractImageFilesFromClipboard(null)).toEqual([]);
  });

  it("formats desktop camera errors concisely", () => {
    const notAllowed = Object.assign(new Error("Permission denied"), {
      name: "NotAllowedError",
    });
    const notFound = Object.assign(new Error("Requested device not found"), {
      name: "NotFoundError",
    });
    const busy = Object.assign(new Error("Could not start video source"), {
      name: "NotReadableError",
    });
    const overconstrained = Object.assign(new Error("Constraints failed"), {
      name: "OverconstrainedError",
    });

    expect(formatCameraError(notAllowed)).toBe("Camera permission denied.");
    expect(formatCameraError(notFound)).toBe(
      "No camera detected on this device.",
    );
    expect(formatCameraError(busy)).toBe(
      "Camera is already in use by another app.",
    );
    expect(formatCameraError(overconstrained)).toBe(
      "Camera settings not supported by this device.",
    );
  });
});
