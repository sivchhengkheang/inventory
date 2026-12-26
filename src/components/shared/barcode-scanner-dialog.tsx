"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Loader2,
  RotateCcw,
  ScanBarcode,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  normalizeScannedSerial,
  validateScannedSerial,
} from "@/lib/barcode-scan";
import { cn } from "@/lib/utils";

interface BarcodeScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemName: string;
  locationName?: string;
  existingSerials: ReadonlySet<string>;
  queuedSerials: string[];
  onQueueSerial: (serial: string) => void;
  onRemoveSerial: (serial: string) => void;
  onFinalAddAll: () => void;
  submitting?: boolean;
}

interface DetectorLike {
  detect: (
    image: ImageBitmapSource,
  ) => Promise<Array<{ rawValue?: string }>>;
}

interface TrackCapabilitiesWithExtras extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
}

const TARGET_FORMATS = [
  "code_128",
  "code_39",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "qr_code",
] as const;

const MAX_DECODE_WIDTH = 1280;
const DECODE_INTERVAL_MS = 80;

async function createBestBarcodeDetector(): Promise<{
  detector: DetectorLike;
  engine: "native" | "wasm";
}> {
  // Prefer hardware-accelerated native BarcodeDetector when it supports 1D barcodes (e.g. Android Chrome)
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

  // Self-hosted C++ ZXing-CPP WebAssembly (works on iOS Safari / Brave without CDN blocks)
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

const MAX_IMAGE_DECODE_SIDE = 2000;

async function decodeCodesFromImageFile(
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
    const scale = maxSide > MAX_IMAGE_DECODE_SIDE ? MAX_IMAGE_DECODE_SIDE / maxSide : 1;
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

export function BarcodeScannerDialog({
  open,
  onOpenChange,
  itemName,
  locationName,
  existingSerials,
  queuedSerials,
  onQueueSerial,
  onRemoveSerial,
  onFinalAddAll,
  submitting = false,
}: BarcodeScannerDialogProps) {
  const [cameraState, setCameraState] = useState<
    "starting" | "ready" | "error"
  >("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [draftCode, setDraftCode] = useState("");
  const [pendingMultiCodes, setPendingMultiCodes] = useState<string[]>([]);
  const [selectedMultiCodes, setSelectedMultiCodes] = useState<Set<string>>(
    () => new Set(),
  );
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<1 | 2>(1);
  const [zoomTarget, setZoomTarget] = useState(2);
  const [focusPulse, setFocusPulse] = useState<{ x: number; y: number } | null>(
    null,
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<DetectorLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pausedRef = useRef(false);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  const hasConfirmOverlay =
    pendingCode !== null || pendingMultiCodes.length > 0 || uploadingImage;

  // Pause decoding while confirm overlay or image scan is active (camera stream stays live)
  useEffect(() => {
    pausedRef.current = hasConfirmOverlay;
    if (pendingCode !== null) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [hasConfirmOverlay, pendingCode]);

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setPendingCode(null);
      setDraftCode("");
      setPendingMultiCodes([]);
      setSelectedMultiCodes(new Set());
      setUploadingImage(false);
      setDragActive(false);
      setTorchOn(false);
      setTorchSupported(false);
      setZoomSupported(false);
      setZoomLevel(1);
      setFocusPulse(null);
      setCameraError(null);
      setCameraState("starting");
      lastCodeRef.current = { code: "", at: 0 };
      pausedRef.current = false;
    }
    onOpenChange(nextOpen);
  }

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let timerId: number | null = null;
    let detecting = false;
    let mountedVideo: HTMLVideoElement | null = null;

    async function startCameraAndScanner() {
      await Promise.resolve();
      if (cancelled) return;
      setCameraState("starting");
      setCameraError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          "Camera API unavailable. Make sure you opened this page over HTTPS.",
        );
        setCameraState("error");
        return;
      }

      try {
        // Load WASM/native detector in parallel with camera permission prompt
        const [stream, { detector }] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          }),
          createBestBarcodeDetector(),
        ]);

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        detectorRef.current = detector;
        streamRef.current = stream;
        const [track] = stream.getVideoTracks();
        trackRef.current = track ?? null;

        // Wait a frame so Dialog portal mounts the video element
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        const video = videoRef.current;
        if (!video) {
          throw new Error("Scanner video element failed to mount");
        }
        mountedVideo = video;
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        // Request continuous autofocus + probe torch/zoom capabilities
        if (track) {
          try {
            const caps = (track.getCapabilities?.() ??
              {}) as TrackCapabilitiesWithExtras;
            if (caps.focusMode?.includes("continuous")) {
              await track
                .applyConstraints({
                  advanced: [
                    {
                      focusMode: "continuous",
                    } as unknown as MediaTrackConstraintSet,
                  ],
                })
                .catch(() => {});
            }
            setTorchSupported(Boolean(caps.torch));
            if (caps.zoom && caps.zoom.max >= 1.5) {
              setZoomSupported(true);
              setZoomTarget(Math.min(2, caps.zoom.max));
            }
          } catch {
            setTorchSupported(false);
            setZoomSupported(false);
          }
        }

        setCameraState("ready");

        if (!canvasRef.current) {
          canvasRef.current = document.createElement("canvas");
        }
        const canvas = canvasRef.current;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        const tick = async () => {
          if (cancelled) return;
          if (
            !pausedRef.current &&
            !detecting &&
            video.readyState >= 2 &&
            video.videoWidth > 0 &&
            video.videoHeight > 0 &&
            ctx
          ) {
            detecting = true;
            try {
              const scale = Math.min(1, MAX_DECODE_WIDTH / video.videoWidth);
              const w = Math.max(1, Math.round(video.videoWidth * scale));
              const h = Math.max(1, Math.round(video.videoHeight * scale));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              ctx.drawImage(video, 0, 0, w, h);

              const results = await detector.detect(canvas);
              if (!cancelled && !pausedRef.current && results.length > 0) {
                const raw = results[0]?.rawValue ?? "";
                const clean = normalizeScannedSerial(raw);
                const now = Date.now();
                if (
                  clean &&
                  !(
                    clean === lastCodeRef.current.code &&
                    now - lastCodeRef.current.at < 1200
                  )
                ) {
                  lastCodeRef.current = { code: clean, at: now };
                  pausedRef.current = true;
                  if (
                    typeof navigator !== "undefined" &&
                    "vibrate" in navigator
                  ) {
                    try {
                      navigator.vibrate(50);
                    } catch {
                      // Ignore unsupported vibration
                    }
                  }
                  setPendingCode(clean);
                  setDraftCode(clean);
                }
              }
            } catch {
              // Ignore transient frame decode errors
            } finally {
              detecting = false;
            }
          }

          if (!cancelled) {
            timerId = window.setTimeout(() => {
              void tick();
            }, DECODE_INTERVAL_MS);
          }
        };

        void tick();
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error
            ? err.message
            : "Could not access camera. Check browser permissions.";
        setCameraError(
          /permission|notallowed|denied/i.test(message)
            ? "Camera permission denied. Allow camera access in your browser settings and try again."
            : /notfound|no camera|device/i.test(message)
              ? "No rear camera found on this device."
              : message,
        );
        setCameraState("error");
      }
    }

    void startCameraAndScanner();

    return () => {
      cancelled = true;
      pausedRef.current = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      const stream = streamRef.current;
      streamRef.current = null;
      trackRef.current = null;
      if (stream) {
        for (const t of stream.getTracks()) {
          t.stop();
        }
      }
      if (mountedVideo) {
        mountedVideo.srcObject = null;
      }
    };
  }, [open]);

  const check = useMemo(
    () =>
      validateScannedSerial(draftCode, {
        existingSerials,
        queuedSerials,
      }),
    [draftCode, existingSerials, queuedSerials],
  );

  async function handleToggleTorch() {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      toast.error("Flashlight is not available on this camera");
    }
  }

  async function handleToggleZoom() {
    const track = trackRef.current;
    if (!track) return;
    const next: 1 | 2 = zoomLevel === 1 ? 2 : 1;
    const value = next === 2 ? zoomTarget : 1;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: value } as unknown as MediaTrackConstraintSet],
      });
      setZoomLevel(next);
    } catch {
      toast.error("Zoom is not supported on this camera");
    }
  }

  async function handleTapToFocus(e: React.MouseEvent<HTMLDivElement>) {
    if (cameraState !== "ready" || hasConfirmOverlay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setFocusPulse({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    window.setTimeout(() => {
      setFocusPulse(null);
    }, 600);

    const track = trackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [
          { focusMode: "single-shot" } as unknown as MediaTrackConstraintSet,
        ],
      });
      window.setTimeout(() => {
        void track
          .applyConstraints({
            advanced: [
              { focusMode: "continuous" } as unknown as MediaTrackConstraintSet,
            ],
          })
          .catch(() => {});
      }, 300);
    } catch {
      // Ignore on browsers that don't expose manual focus control
    }
  }

  function handleRescan() {
    setPendingCode(null);
    setDraftCode("");
    lastCodeRef.current = { code: "", at: 0 };
    pausedRef.current = false;
  }

  function handleConfirmAddToBatch() {
    if (!check.canAdd) {
      toast.error(check.message ?? "Cannot add serial");
      return;
    }
    onQueueSerial(check.code);
    toast.success(`Queued ${check.code} (${queuedSerials.length + 1} ready)`);
    setPendingCode(null);
    setDraftCode("");
    lastCodeRef.current = { code: "", at: 0 };
    pausedRef.current = false;
  }

  async function handleScanImageFiles(files: File[]) {
    const imageFiles = files.filter(
      (f) =>
        f.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name),
    );
    if (imageFiles.length === 0) {
      toast.error("Select an image file (JPG, PNG, HEIC, WebP)");
      return;
    }

    setUploadingImage(true);
    pausedRef.current = true;
    try {
      let detector = detectorRef.current;
      if (!detector) {
        const created = await createBestBarcodeDetector();
        detector = created.detector;
        detectorRef.current = detector;
      }

      const seen = new Set<string>();
      const found: string[] = [];
      for (const file of imageFiles) {
        const codes = await decodeCodesFromImageFile(file, detector);
        for (const code of codes) {
          const key = code.toUpperCase();
          if (seen.has(key)) continue;
          seen.add(key);
          found.push(code);
        }
      }

      if (found.length === 0) {
        toast.error("No barcode or QR code found in the selected image");
        return;
      }

      if (found.length === 1) {
        setPendingMultiCodes([]);
        setSelectedMultiCodes(new Set());
        setPendingCode(found[0]);
        setDraftCode(found[0]);
        return;
      }

      // Multiple codes found: pre-select all valid (non-duplicate) serials
      const initialSelected = new Set<string>();
      for (const code of found) {
        const status = validateScannedSerial(code, {
          existingSerials,
          queuedSerials,
        });
        if (status.canAdd) {
          initialSelected.add(code);
        }
      }
      setPendingCode(null);
      setDraftCode("");
      setPendingMultiCodes(found);
      setSelectedMultiCodes(initialSelected);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not scan the uploaded image",
      );
    } finally {
      setUploadingImage(false);
    }
  }

  function handleFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    // Reset input so re-selecting the same image triggers onChange again
    e.target.value = "";
    if (files.length === 0) return;
    void handleScanImageFiles(files);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragActive(false);
  }

  function handleDropImages(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length === 0) return;
    void handleScanImageFiles(files);
  }

  function toggleMultiCodeSelection(code: string) {
    setSelectedMultiCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  function handleConfirmMultiAddToBatch() {
    const toAdd = pendingMultiCodes.filter((code) => {
      if (!selectedMultiCodes.has(code)) return false;
      return validateScannedSerial(code, { existingSerials, queuedSerials })
        .canAdd;
    });
    if (toAdd.length === 0) {
      toast.error("No valid serials selected");
      return;
    }
    for (const code of toAdd) {
      onQueueSerial(code);
    }
    toast.success(
      `Queued ${toAdd.length} ${toAdd.length === 1 ? "serial" : "serials"} (${queuedSerials.length + toAdd.length} ready)`,
    );
    setPendingMultiCodes([]);
    setSelectedMultiCodes(new Set());
    lastCodeRef.current = { code: "", at: 0 };
    pausedRef.current = false;
  }

  function handleCancelMultiOverlay() {
    setPendingMultiCodes([]);
    setSelectedMultiCodes(new Set());
    lastCodeRef.current = { code: "", at: 0 };
    pausedRef.current = false;
  }

  const hasStockConflict = useMemo(
    () => queuedSerials.some((sn) => existingSerials.has(sn.trim())),
    [queuedSerials, existingSerials],
  );

  const multiCodeEntries = useMemo(
    () =>
      pendingMultiCodes.map((code) => ({
        code,
        status: validateScannedSerial(code, {
          existingSerials,
          queuedSerials,
        }),
      })),
    [pendingMultiCodes, existingSerials, queuedSerials],
  );

  const selectedValidMultiCount = useMemo(
    () =>
      multiCodeEntries.filter(
        (entry) => entry.status.canAdd && selectedMultiCodes.has(entry.code),
      ).length,
    [multiCodeEntries, selectedMultiCodes],
  );

  function openImagePicker() {
    fileInputRef.current?.click();
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="max-w-lg gap-0 overflow-hidden p-0 sm:max-w-md"
        showCloseButton={false}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="Upload barcode or QR image"
        />

        {/* Header */}
        <DialogHeader className="flex-row items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-3">
          <div className="min-w-0 space-y-0.5 text-left">
            <DialogTitle className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
              <ScanBarcode className="h-4 w-4 shrink-0 text-sky-600" />
              <span className="truncate">{itemName}</span>
            </DialogTitle>
            <p className="truncate text-[11px] text-slate-500">
              {locationName ? `To ${locationName} · ` : ""}
              Queued:{" "}
              <strong className="font-mono text-slate-800">
                {queuedSerials.length}
              </strong>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {zoomSupported && cameraState === "ready" ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleToggleZoom}
                aria-label={`Zoom ${zoomLevel}x`}
                className={cn(
                  "h-7 rounded-md px-2 font-mono text-[11px] font-semibold tabular-nums",
                  zoomLevel === 2
                    ? "border-sky-300 bg-sky-50 text-sky-700"
                    : "text-slate-700",
                )}
              >
                {zoomLevel}×
              </Button>
            ) : null}
            {torchSupported && cameraState === "ready" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleToggleTorch}
                aria-label={torchOn ? "Turn off flash" : "Turn on flash"}
                className="text-slate-600"
              >
                {torchOn ? (
                  <FlashlightOff className="h-4 w-4 text-amber-600" />
                ) : (
                  <Flashlight className="h-4 w-4" />
                )}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={openImagePicker}
              disabled={uploadingImage || submitting}
              aria-label="Upload image to scan"
              title="Upload barcode or QR image"
              className="text-slate-600"
            >
              {uploadingImage ? (
                <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
              ) : (
                <ImageUp className="h-4 w-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => handleDialogOpenChange(false)}
              aria-label="Close scanner"
              className="text-slate-500"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Camera Viewport */}
        <div
          className="relative h-[320px] overflow-hidden bg-slate-950 sm:h-[360px]"
          onClick={handleTapToFocus}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDropImages}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
          />

          {/* Crisp Visual Aim Frame (decoding scans the full sharp frame so nothing is missed) */}
          {cameraState === "ready" && !hasConfirmOverlay ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="relative h-28 w-full max-w-[320px] rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.42)]">
                <span className="absolute top-0 left-0 h-5 w-5 rounded-tl-xl border-t-[3px] border-l-[3px] border-white" />
                <span className="absolute top-0 right-0 h-5 w-5 rounded-tr-xl border-t-[3px] border-r-[3px] border-white" />
                <span className="absolute bottom-0 left-0 h-5 w-5 rounded-bl-xl border-b-[3px] border-l-[3px] border-white" />
                <span className="absolute right-0 bottom-0 h-5 w-5 rounded-br-xl border-r-[3px] border-b-[3px] border-white" />
                <span className="absolute inset-x-4 top-1/2 h-px -translate-y-1/2 bg-sky-400/75 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
              </div>
            </div>
          ) : null}

          {focusPulse ? (
            <span
              className="pointer-events-none absolute h-12 w-12 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-amber-300/90"
              style={{ left: focusPulse.x, top: focusPulse.y }}
            />
          ) : null}

          {cameraState === "starting" && !hasConfirmOverlay ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs text-slate-200">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
              <span>Starting camera…</span>
            </div>
          ) : null}

          {cameraState === "error" && !hasConfirmOverlay ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950 p-6 text-center text-xs text-slate-200">
              <AlertCircle className="h-6 w-6 text-rose-400" />
              <p className="max-w-xs leading-relaxed">
                {cameraError ?? "Camera unavailable."}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  onClick={openImagePicker}
                  disabled={uploadingImage || submitting}
                >
                  <ImageUp className="h-3.5 w-3.5" />
                  Upload Image
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 border-slate-700 bg-slate-900 text-xs text-white hover:bg-slate-800 hover:text-white"
                  onClick={() => handleDialogOpenChange(false)}
                >
                  Close & Type Manually
                </Button>
              </div>
            </div>
          ) : null}

          {cameraState === "ready" && !hasConfirmOverlay ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center px-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                <Camera className="h-3 w-3 text-sky-400" />
                Hold barcode inside frame · Tap to focus
              </span>
            </div>
          ) : null}

          {/* Drag-and-drop highlight overlay */}
          {dragActive ? (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 border-2 border-dashed border-sky-400 bg-sky-950/80 text-xs font-medium text-sky-100 backdrop-blur-[2px]">
              <ImageUp className="h-7 w-7 text-sky-300" />
              <span>Drop image to scan barcode or QR</span>
            </div>
          ) : null}

          {/* Confirm Pop-up Overlay (single code — keeps camera stream live underneath) */}
          {pendingCode !== null ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]">
              <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/80 bg-white p-4 shadow-xl">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                    Confirm Scanned Serial
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    Adds to batch queue — nothing saved to stock yet
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Input
                    ref={inputRef}
                    value={draftCode}
                    onChange={(e) => setDraftCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleConfirmAddToBatch();
                      }
                    }}
                    placeholder="Serial number"
                    className={cn(
                      "h-10 font-mono text-sm font-semibold",
                      !check.canAdd &&
                        draftCode.trim() &&
                        "border-rose-300 bg-rose-50/50 focus-visible:ring-rose-200",
                    )}
                  />
                  {!check.canAdd && check.message ? (
                    <p className="flex items-center gap-1 text-[11px] font-medium text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {check.message}
                    </p>
                  ) : (
                    <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      Ready to add to batch
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1 text-xs"
                    onClick={handleRescan}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Rescan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 gap-1 px-4 text-xs"
                    disabled={!check.canAdd}
                    onClick={handleConfirmAddToBatch}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Add & Keep Scanning
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Multi-code Confirm Checklist Overlay (multiple barcodes or multiple uploaded images) */}
          {pendingMultiCodes.length > 0 ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]">
              <div className="flex max-h-full w-full max-w-sm flex-col space-y-3 rounded-2xl border border-white/80 bg-white p-4 shadow-xl">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                    Confirm Detected Serials ({pendingMultiCodes.length})
                  </p>
                  <p className="text-xs text-slate-500">
                    Select which serials to queue into this batch
                  </p>
                </div>

                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                  {multiCodeEntries.map(({ code, status }) => {
                    const checked =
                      status.canAdd && selectedMultiCodes.has(code);
                    return (
                      <label
                        key={code}
                        className={cn(
                          "flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition-colors",
                          status.canAdd
                            ? checked
                              ? "cursor-pointer border-sky-200 bg-sky-50/70"
                              : "cursor-pointer border-slate-200 bg-white hover:bg-slate-50"
                            : "cursor-not-allowed border-rose-200 bg-rose-50/60 opacity-80",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                          disabled={!status.canAdd}
                          checked={checked}
                          onChange={() => toggleMultiCodeSelection(code)}
                        />
                        <span className="min-w-0 flex-1 truncate font-mono font-semibold text-slate-900">
                          {code}
                        </span>
                        {status.canAdd ? (
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                            Ready
                          </span>
                        ) : (
                          <span
                            className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700"
                            title={status.message}
                          >
                            {status.status === "DUPLICATE_IN_BATCH"
                              ? "In batch"
                              : status.status === "ALREADY_IN_STOCK"
                                ? "In stock"
                                : "Invalid"}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs"
                    onClick={handleCancelMultiOverlay}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 gap-1 px-4 text-xs"
                    disabled={selectedValidMultiCount === 0}
                    onClick={handleConfirmMultiAddToBatch}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Add Selected ({selectedValidMultiCount})
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Image Upload Scanning Spinner Overlay */}
          {uploadingImage ? (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-xs font-medium text-slate-100 backdrop-blur-[2px]">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
              <span>Scanning image…</span>
            </div>
          ) : null}
        </div>

        {/* Queued Batch Tray + Final Add Action */}
        <div className="space-y-3 border-t border-slate-100 bg-white px-4 py-3">
          {queuedSerials.length > 0 ? (
            <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {queuedSerials.map((sn) => {
                const exists = existingSerials.has(sn.trim());
                return (
                  <span
                    key={sn}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-medium",
                      exists
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-slate-200 bg-slate-50 text-slate-800",
                    )}
                  >
                    {sn}
                    <button
                      type="button"
                      onClick={() => onRemoveSerial(sn)}
                      aria-label={`Remove ${sn}`}
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-center text-[11px] text-slate-400">
              No items queued yet. Scan barcodes or upload images to group them
              into one Stock In.
            </p>
          )}

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              disabled={submitting}
              onClick={() => handleDialogOpenChange(false)}
            >
              Done
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-xs"
              disabled={
                submitting || queuedSerials.length === 0 || hasStockConflict
              }
              onClick={onFinalAddAll}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Final Add ({queuedSerials.length})
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
