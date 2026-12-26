import { normalizeScannedSerial } from "@/lib/barcode-scan";

export interface DetectorLike {
  detect: (
    image: ImageBitmapSource,
  ) => Promise<Array<{ rawValue?: string }>>;
}

export interface TrackCapabilitiesWithExtras extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
}

export const TARGET_FORMATS = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "qr_code",
] as const;

export const MAX_DECODE_WIDTH = 1280;
export const DECODE_INTERVAL_MS = 80;
export const MAX_IMAGE_DECODE_SIDE = 2000;

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name)
  );
}

/**
 * Selects the fastest reliable barcode/QR detector available:
 * - Native hardware-accelerated BarcodeDetector when it supports 1D formats
 * - Self-hosted ZXing-CPP WebAssembly (/wasm/zxing_reader.wasm) otherwise
 *   (safe on iOS Safari / Brave without external CDN requests).
 */
export async function createBestBarcodeDetector(): Promise<{
  detector: DetectorLike;
  engine: "native" | "wasm";
}> {
  const nativeCtor = (
    window as unknown as {
      BarcodeDetector?: {
        getSupportedFormats?: () => Promise<string[]>;
        new (opts?: { formats?: string[] }): DetectorLike;
      };
    }
  ).BarcodeDetector;

  if (nativeCtor && typeof nativeCtor.getSupportedFormats === "function") {
    try {
      const supported = await nativeCtor.getSupportedFormats();
      if (supported.includes("code_128") && supported.includes("ean_13")) {
        const usable = TARGET_FORMATS.filter((fmt) => supported.includes(fmt));
        return {
          detector: new nativeCtor({ formats: usable }),
          engine: "native",
        };
      }
    } catch {
      // Fall through to self-hosted ZXing-CPP WASM
    }
  }

  const { BarcodeDetector, prepareZXingModule } = await import(
    "barcode-detector/ponyfill"
  );
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith(".wasm") ? "/wasm/zxing_reader.wasm" : prefix + path,
    },
  });

  return {
    detector: new BarcodeDetector({ formats: [...TARGET_FORMATS] }),
    engine: "wasm",
  };
}

/**
 * Decodes all unique barcode / QR values found inside an uploaded image file.
 */
export async function decodeCodesFromImageFile(
  file: File,
  detector: DetectorLike,
): Promise<string[]> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  let width = 0;
  let height = 0;
  let drawSource: CanvasImageSource | null = null;
  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      drawSource = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not load selected image"));
        img.src = objectUrl!;
      });
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!drawSource || width <= 0 || height <= 0) return [];

    const maxSide = Math.max(width, height);
    const scale =
      maxSide > MAX_IMAGE_DECODE_SIDE ? MAX_IMAGE_DECODE_SIDE / maxSide : 1;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    ctx.drawImage(drawSource, 0, 0, canvas.width, canvas.height);

    const results = await detector.detect(canvas);
    const seen = new Set<string>();
    const codes: string[] = [];
    for (const item of results) {
      const clean = normalizeScannedSerial(item.rawValue);
      if (!clean) continue;
      const key = clean.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      codes.push(clean);
    }
    return codes;
  } finally {
    bitmap?.close();
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function formatCameraError(err: unknown): string {
  const message =
    err instanceof Error ? err.message : "Check browser camera permissions.";
  if (/permission|notallowed|denied/i.test(message)) {
    return "Camera permission denied.";
  }
  if (/notfound|no camera|device/i.test(message)) {
    return "No camera detected on this device.";
  }
  return message;
}
