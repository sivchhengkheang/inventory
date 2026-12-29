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
export const FALLBACK_IMAGE_DECODE_SIDE = 1200;

export type ScannerMode = "camera" | "upload";
export type CameraAvailability = "unknown" | "available" | "unavailable" | "insecure";
export type CameraPermissionRecord = "unknown" | "granted" | "dismissed" | "denied";

const CAMERA_PERMISSION_STORAGE_KEY = "koompi:camera-permission-state";

export function getCameraPermissionStatus(
  userId?: string,
): CameraPermissionRecord {
  if (typeof window === "undefined") return "unknown";
  try {
    const raw = window.localStorage.getItem(CAMERA_PERMISSION_STORAGE_KEY);
    if (!raw) return "unknown";
    const parsed = JSON.parse(raw) as {
      userId?: string;
      status?: CameraPermissionRecord;
    };
    const expectedUser = userId ?? "default";
    if (parsed.userId !== expectedUser) return "unknown";
    if (
      parsed.status === "granted" ||
      parsed.status === "dismissed" ||
      parsed.status === "denied"
    ) {
      return parsed.status;
    }
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function setCameraPermissionStatus(
  userId: string | undefined,
  status: Exclude<CameraPermissionRecord, "unknown">,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CAMERA_PERMISSION_STORAGE_KEY,
      JSON.stringify({ userId: userId ?? "default", status }),
    );
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function clearCameraPermissionStatus(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CAMERA_PERMISSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function queryBrowserCameraPermission(): Promise<
  "granted" | "denied" | "prompt" | "unknown"
> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const res = await navigator.permissions.query({
      name: "camera" as PermissionName,
    });
    return res.state;
  } catch {
    return "unknown";
  }
}

let cachedWasmDetectorPromise: Promise<DetectorLike> | null = null;

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name)
  );
}

/**
 * Picks the best initial scanner mode for the current device:
 * - Mobile / touch-primary devices start with the live rear camera.
 * - Desktop / fine-pointer devices start with Upload / Drop / Paste image
 *   so users never hit webcam permission prompts or fixed-focus failures.
 */
export function getPreferredScannerMode(): ScannerMode {
  if (typeof window === "undefined") return "upload";
  if (typeof window.matchMedia === "function") {
    if (window.matchMedia("(pointer: coarse)").matches) {
      return "camera";
    }
    if (
      window.matchMedia("(hover: none)").matches &&
      typeof navigator !== "undefined" &&
      navigator.maxTouchPoints > 0
    ) {
      return "camera";
    }
  }
  return "upload";
}

/**
 * Checks whether the current browser context supports camera capture and
 * appears to have at least one video input device.
 */
export async function detectCameraAvailability(): Promise<CameraAvailability> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return "insecure";
  }

  if (typeof navigator.mediaDevices.enumerateDevices === "function") {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const hasVideoInput = devices.some((d) => d.kind === "videoinput");
      return hasVideoInput ? "available" : "unavailable";
    } catch {
      return "available";
    }
  }

  return "available";
}

/**
 * Opens a camera stream with rear-camera HD preference on mobile and safe
 * fallback to any default webcam on desktop.
 */
export async function openCameraStream(): Promise<MediaStream> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error("Open this page over HTTPS to use the camera.");
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (
      name === "OverconstrainedError" ||
      name === "NotReadableError" ||
      name === "TypeError"
    ) {
      return navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

/**
 * Extracts image files from a ClipboardEvent's DataTransfer (e.g. Ctrl+V screenshots).
 * Returns an empty array when the clipboard contains only text.
 */
export function extractImageFilesFromClipboard(
  clipboardData: DataTransfer | null | undefined,
): File[] {
  if (!clipboardData) return [];

  const images: File[] = [];
  if (clipboardData.items && clipboardData.items.length > 0) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) images.push(file);
      }
    }
  }

  if (images.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (const file of Array.from(clipboardData.files)) {
      if (isImageFile(file)) images.push(file);
    }
  }

  return images;
}

/**
 * Deduplicates and normalizes raw detector results preserving first-seen order.
 */
export function dedupeDetectedCodes(
  results: ReadonlyArray<{ rawValue?: string | null }>,
): string[] {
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
}

/**
 * Always returns the self-hosted ZXing-CPP WASM detector (cached across calls).
 * Used directly for reliable desktop still-image decoding and as a fallback
 * when native BarcodeDetector misses a barcode.
 */
export async function getWasmBarcodeDetector(): Promise<DetectorLike> {
  if (!cachedWasmDetectorPromise) {
    cachedWasmDetectorPromise = (async () => {
      const { BarcodeDetector, prepareZXingModule } = await import(
        "barcode-detector/ponyfill"
      );
      prepareZXingModule({
        overrides: {
          locateFile: (path: string, prefix: string) =>
            path.endsWith(".wasm") ? "/wasm/zxing_reader.wasm" : prefix + path,
        },
      });
      return new BarcodeDetector({ formats: [...TARGET_FORMATS] });
    })().catch((err) => {
      cachedWasmDetectorPromise = null;
      throw err;
    });
  }
  return cachedWasmDetectorPromise;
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

  const detector = await getWasmBarcodeDetector();
  return {
    detector,
    engine: "wasm",
  };
}

function drawImageWithQuietZone(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxSideLimit: number,
  rotationDeg: 0 | 90 | 180 | 270,
): void {
  const rawMaxSide = Math.max(sourceWidth, sourceHeight);
  const scale = rawMaxSide > maxSideLimit ? maxSideLimit / rawMaxSide : 1;
  const drawW = Math.max(1, Math.round(sourceWidth * scale));
  const drawH = Math.max(1, Math.round(sourceHeight * scale));
  const pad = Math.max(16, Math.round(Math.max(drawW, drawH) * 0.04));

  const rotated = rotationDeg === 90 || rotationDeg === 270;
  canvas.width = (rotated ? drawH : drawW) + pad * 2;
  canvas.height = (rotated ? drawW : drawH) + pad * 2;

  // Fill white so transparent PNG screenshots and tight crops have a proper quiet zone
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  if (rotationDeg !== 0) {
    ctx.rotate((rotationDeg * Math.PI) / 180);
  }
  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      } catch {
        // Fall through to HTMLImageElement loader
      }
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not load selected image"));
      img.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

/**
 * Decodes all unique barcode / QR values found inside an uploaded, dropped,
 * or pasted image file using white quiet-zone padding and multi-pass fallback
 * (ZXing-CPP WASM + rotations + gentler downscale for huge photos).
 */
export async function decodeCodesFromImageFile(
  file: File,
  preferredDetector?: DetectorLike,
): Promise<string[]> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  const loaded = await loadImageSource(file);
  try {
    if (loaded.width <= 0 || loaded.height <= 0) return [];

    // Pass 1: Upright with white background & quiet-zone margin using preferred detector
    const wasmDetector = await getWasmBarcodeDetector().catch(() => null);
    const primaryDetector = preferredDetector ?? wasmDetector;
    if (!primaryDetector) return [];

    drawImageWithQuietZone(
      canvas,
      ctx,
      loaded.source,
      loaded.width,
      loaded.height,
      MAX_IMAGE_DECODE_SIDE,
      0,
    );
    let codes = dedupeDetectedCodes(await primaryDetector.detect(canvas));
    if (codes.length > 0) return codes;

    // Pass 2: If caller supplied a different detector (e.g. native desktop Chrome),
    // retry upright with ZXing-CPP WASM which handles dense 1D barcodes far better.
    if (wasmDetector && wasmDetector !== primaryDetector) {
      codes = dedupeDetectedCodes(await wasmDetector.detect(canvas));
      if (codes.length > 0) return codes;
    }

    const fallbackDetector = wasmDetector ?? primaryDetector;

    // Pass 3: Rotate for sideways or upside-down label photos
    for (const angle of [90, 180, 270] as const) {
      drawImageWithQuietZone(
        canvas,
        ctx,
        loaded.source,
        loaded.width,
        loaded.height,
        MAX_IMAGE_DECODE_SIDE,
        angle,
      );
      codes = dedupeDetectedCodes(await fallbackDetector.detect(canvas));
      if (codes.length > 0) return codes;
    }

    // Pass 4: Gentler downscale for very high-res photos with moiré/noise
    if (Math.max(loaded.width, loaded.height) > FALLBACK_IMAGE_DECODE_SIDE) {
      drawImageWithQuietZone(
        canvas,
        ctx,
        loaded.source,
        loaded.width,
        loaded.height,
        FALLBACK_IMAGE_DECODE_SIDE,
        0,
      );
      codes = dedupeDetectedCodes(await fallbackDetector.detect(canvas));
      if (codes.length > 0) return codes;
    }

    return [];
  } finally {
    loaded.cleanup();
  }
}

export function formatCameraError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const message =
    err instanceof Error ? err.message : "Check browser camera permissions.";
  if (name === "NotAllowedError" || /permission|notallowed|denied/i.test(message)) {
    return "Camera permission denied.";
  }
  if (name === "NotFoundError" || /notfound|no camera|device not found/i.test(message)) {
    return "No camera detected on this device.";
  }
  if (name === "NotReadableError" || /could not start video|in use|busy/i.test(message)) {
    return "Camera is already in use by another app.";
  }
  if (name === "OverconstrainedError") {
    return "Camera settings not supported by this device.";
  }
  return message;
}
