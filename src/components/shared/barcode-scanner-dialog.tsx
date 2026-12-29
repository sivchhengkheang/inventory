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
  CameraOff,
  Check,
  ChevronLeft,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Info,
  Loader2,
  RefreshCw,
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
  createBestBarcodeDetector,
  decodeCodesFromImageFile,
  DECODE_INTERVAL_MS,
  detectCameraAvailability,
  extractImageFilesFromClipboard,
  formatCameraError,
  getPreferredScannerMode,
  isImageFile,
  MAX_DECODE_WIDTH,
  openCameraStream,
  type CameraAvailability,
  type DetectorLike,
  type ScannerMode,
  type TrackCapabilitiesWithExtras,
} from "@/lib/barcode-detector";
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
  onClearAll?: () => void;
  onFinalAddAll: () => void;
  submitting?: boolean;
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
  onClearAll,
  onFinalAddAll,
  submitting = false,
}: BarcodeScannerDialogProps) {
  const [mode, setMode] = useState<ScannerMode | null>(null);
  const [cameraAvailability, setCameraAvailability] =
    useState<CameraAvailability>("unknown");
  const [cameraState, setCameraState] = useState<
    "starting" | "ready" | "error"
  >("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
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
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const scanImageFilesRef = useRef<(files: File[]) => Promise<void>>(
    async () => {},
  );
  const queueEndRef = useRef<HTMLDivElement | null>(null);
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

  // Keep the latest scanned serial visible in the compact batch list
  useEffect(() => {
    if (!open || queuedSerials.length === 0) return;
    queueEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, queuedSerials.length]);

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setMode(null);
      setCameraAvailability("unknown");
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

  // Pick smart default mode on open (mobile -> camera, desktop -> upload/paste)
  // and silently probe camera availability without triggering a permission prompt.
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    async function initMode() {
      await Promise.resolve();
      if (cancelled) return;
      const preferred = getPreferredScannerMode();
      const availability = await detectCameraAvailability();
      if (cancelled) return;
      setCameraAvailability(availability);
      if (preferred === "camera" && availability === "unavailable") {
        setMode("upload");
      } else {
        setMode(preferred);
      }
    }
    void initMode();

    return () => {
      cancelled = true;
    };
  }, [open]);

  // Support Ctrl+V / Cmd+V pasting barcode images while dialog is open
  // (plain text paste continues to work normally inside inputs).
  useEffect(() => {
    if (!open) return;

    function handlePaste(e: ClipboardEvent) {
      const images = extractImageFilesFromClipboard(e.clipboardData);
      if (images.length === 0) return;
      e.preventDefault();
      void scanImageFilesRef.current(images);
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [open]);

  useEffect(() => {
    if (!open || mode !== "camera") return;

    let cancelled = false;
    let timerId: number | null = null;
    let detecting = false;
    let mountedVideo: HTMLVideoElement | null = null;

    async function startCameraAndScanner() {
      await Promise.resolve();
      if (cancelled) return;
      setCameraState("starting");
      setCameraError(null);

      try {
        // Load WASM/native detector in parallel with camera permission prompt
        const [stream, { detector }] = await Promise.all([
          openCameraStream(),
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
        setCameraError(formatCameraError(err));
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
  }, [open, mode, cameraRetryKey]);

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
      toast.error("Flash unavailable");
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
      toast.error("Zoom unavailable");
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
      toast.error(check.message ?? "Invalid serial");
      return;
    }
    onQueueSerial(check.code);
    toast.success(`Queued ${check.code}`);
    setPendingCode(null);
    setDraftCode("");
    lastCodeRef.current = { code: "", at: 0 };
    pausedRef.current = false;
  }

  async function handleScanImageFiles(files: File[]) {
    const imageFiles = files.filter(isImageFile);
    if (imageFiles.length === 0) {
      toast.error("Select an image file (JPG, PNG, HEIC, WebP)");
      return;
    }

    setUploadingImage(true);
    pausedRef.current = true;
    try {
      const seen = new Set<string>();
      const found: string[] = [];
      for (const file of imageFiles) {
        const codes = await decodeCodesFromImageFile(
          file,
          detectorRef.current ?? undefined,
        );
        for (const code of codes) {
          const key = code.toUpperCase();
          if (seen.has(key)) continue;
          seen.add(key);
          found.push(code);
        }
      }

      if (found.length === 0) {
        toast.error("No barcode or QR code found");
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
        err instanceof Error ? err.message : "Could not read image",
      );
    } finally {
      setUploadingImage(false);
    }
  }

  useEffect(() => {
    scanImageFilesRef.current = handleScanImageFiles;
  });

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
      `Queued ${toAdd.length} ${toAdd.length === 1 ? "serial" : "serials"}`,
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

  const existingSerialsUpper = useMemo(() => {
    const set = new Set<string>();
    for (const sn of existingSerials) {
      const clean = sn.trim().toUpperCase();
      if (clean) set.add(clean);
    }
    return set;
  }, [existingSerials]);

  const hasStockConflict = useMemo(
    () =>
      queuedSerials.some((sn) =>
        existingSerialsUpper.has(sn.trim().toUpperCase()),
      ),
    [queuedSerials, existingSerialsUpper],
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

  const validMultiEntries = useMemo(
    () => multiCodeEntries.filter((entry) => entry.status.canAdd),
    [multiCodeEntries],
  );

  const selectedValidMultiCount = useMemo(
    () =>
      validMultiEntries.filter((entry) => selectedMultiCodes.has(entry.code))
        .length,
    [validMultiEntries, selectedMultiCodes],
  );

  const allValidSelected =
    validMultiEntries.length > 0 &&
    selectedValidMultiCount === validMultiEntries.length;

  function handleToggleSelectAllMulti() {
    if (allValidSelected) {
      setSelectedMultiCodes(new Set());
    } else {
      setSelectedMultiCodes(new Set(validMultiEntries.map((e) => e.code)));
    }
  }

  function openImagePicker() {
    fileInputRef.current?.click();
  }

  function openCameraCapture() {
    cameraInputRef.current?.click();
  }

  const singleStatusText = !draftCode.trim()
    ? "Enter serial number"
    : check.status === "DUPLICATE_IN_BATCH"
      ? "Already in batch"
      : check.status === "ALREADY_IN_STOCK"
        ? "Already in stock"
        : check.canAdd
          ? "Ready"
          : (check.message ?? "Invalid serial");

  const isCameraMode = mode === "camera";
  const showModeToggle =
    mode !== null && (cameraAvailability === "available" || isCameraMode);

  function switchMode(next: ScannerMode) {
    if (next === mode) return;
    setDragActive(false);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomSupported(false);
    setZoomLevel(1);
    setFocusPulse(null);
    if (next === "camera") {
      setCameraError(null);
      setCameraState("starting");
    }
    setMode(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        showMobileGrabber={!isCameraMode}
        unstyledSurface={isCameraMode}
        className={cn(
          "w-full gap-0 overflow-hidden p-0 shadow-2xl sm:max-w-[440px] sm:border sm:p-0",
          isCameraMode
            ? "rounded-t-[24px] border-0 bg-[#0B1623] pt-0 text-white sm:rounded-3xl sm:border-white/10"
            : "bg-white sm:rounded-2xl sm:border-slate-200/90",
        )}
        showCloseButton={false}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="Upload image"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="Take barcode photo"
        />

        {/* 1. Header — Item identity, mode toggle & dismiss */}
        {isCameraMode ? (
          <div className="mx-3 mt-3 rounded-2xl border border-white/[0.07] bg-[#162332]/95 p-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleDialogOpenChange(false)}
                aria-label="Close scanner"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#243752] text-white transition-colors hover:bg-[#2d4465] active:scale-95"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <DialogTitle className="flex-1 truncate text-center text-[15px] font-semibold tracking-tight text-white">
                Barcode Scanner
              </DialogTitle>
              {showModeToggle ? (
                <button
                  type="button"
                  onClick={() => switchMode("upload")}
                  aria-label="Switch to image upload"
                  title="Upload image"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#243752] text-slate-200 transition-colors hover:bg-[#2d4465] hover:text-white active:scale-95"
                >
                  <ImageUp className="h-4 w-4" />
                </button>
              ) : (
                <span className="h-9 w-9 shrink-0" aria-hidden="true" />
              )}
            </div>
            <div className="mt-2.5 truncate rounded-xl bg-[#0B1623]/75 px-3 py-2 text-[12.5px] font-medium text-white/90">
              {itemName}
              {locationName ? ` · ${locationName}` : ""}
            </div>
          </div>
        ) : (
          <DialogHeader className="flex-row items-center justify-between gap-2.5 border-b border-slate-100 bg-white px-4 pt-2 pb-3 sm:border-slate-200/80 sm:py-3">
            <div className="flex min-w-0 items-center gap-2.5 text-left">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#021C3C] sm:h-8 sm:w-8 sm:rounded-lg sm:bg-slate-100">
                <ScanBarcode className="h-4.5 w-4.5 text-[#38A7C8] sm:h-4 sm:w-4 sm:text-[#021C3C]" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-semibold leading-tight text-slate-900">
                  {itemName}
                </DialogTitle>
                <p className="truncate text-[11px] leading-snug text-slate-500">
                  Stock In{locationName ? ` · ${locationName}` : ""}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {showModeToggle ? (
                <div
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5"
                  role="tablist"
                  aria-label="Scan mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === "upload"}
                    onClick={() => switchMode("upload")}
                    title="Upload or paste image"
                    className={cn(
                      "inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors",
                      mode === "upload"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800",
                    )}
                  >
                    <ImageUp className="h-3 w-3" />
                    <span className="hidden sm:inline">Image</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isCameraMode}
                    onClick={() => switchMode("camera")}
                    title="Use camera"
                    className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-800"
                  >
                    <Camera className="h-3 w-3" />
                    <span className="hidden sm:inline">Camera</span>
                  </button>
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => handleDialogOpenChange(false)}
                aria-label="Close scanner"
                className="h-8 w-8 shrink-0 rounded-full bg-slate-100/90 text-slate-500 hover:bg-slate-200 hover:text-slate-800 sm:h-7 sm:w-7 sm:bg-transparent"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>
        )}

        {/* 2. Viewfinder / Upload dropzone */}
        <div
          className={cn(
            "relative overflow-hidden",
            isCameraMode
              ? "mx-3 mt-3 h-[300px] rounded-3xl bg-black sm:h-[280px]"
              : "bg-slate-50/70 p-3.5 sm:h-[268px] sm:p-4",
          )}
          onClick={isCameraMode ? handleTapToFocus : undefined}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDropImages}
        >
          {isCameraMode ? (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                className="h-full w-full object-cover"
              />

              {/* Signature Teal Rounded Corner Brackets */}
              {cameraState === "ready" && !hasConfirmOverlay ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-9">
                  <div className="relative h-44 w-full max-w-[230px]">
                    <span className="absolute top-0 left-0 h-9 w-9 rounded-tl-2xl border-t-[3.5px] border-l-[3.5px] border-[#38A7C8]" />
                    <span className="absolute top-0 right-0 h-9 w-9 rounded-tr-2xl border-t-[3.5px] border-r-[3.5px] border-[#38A7C8]" />
                    <span className="absolute bottom-0 left-0 h-9 w-9 rounded-bl-2xl border-b-[3.5px] border-l-[3.5px] border-[#38A7C8]" />
                    <span className="absolute right-0 bottom-0 h-9 w-9 rounded-br-2xl border-r-[3.5px] border-b-[3.5px] border-[#38A7C8]" />
                  </div>
                </div>
              ) : null}

              {focusPulse ? (
                <span
                  className="pointer-events-none absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-[#FDE24A]"
                  style={{ left: focusPulse.x, top: focusPulse.y }}
                />
              ) : null}

              {/* Floating Top-Right Flash & Zoom Pills (matching reference) */}
              {cameraState === "ready" && !hasConfirmOverlay && (zoomSupported || torchSupported) ? (
                <div
                  className="absolute top-3 right-3 flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {zoomSupported ? (
                    <button
                      type="button"
                      onClick={handleToggleZoom}
                      aria-label={`Zoom ${zoomLevel}x`}
                      className={cn(
                        "flex h-10 min-w-10 items-center justify-center rounded-full border border-white/15 px-2.5 font-mono text-[12px] font-semibold tabular-nums backdrop-blur-md transition-colors",
                        zoomLevel === 2
                          ? "bg-white text-[#0B1623]"
                          : "bg-black/55 text-white hover:bg-black/70",
                      )}
                    >
                      {zoomLevel}×
                    </button>
                  ) : null}
                  {torchSupported ? (
                    <button
                      type="button"
                      onClick={handleToggleTorch}
                      aria-label={torchOn ? "Flash off" : "Flash on"}
                      className={cn(
                        "flex h-10 w-10 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition-colors",
                        torchOn
                          ? "bg-[#FDE24A] text-[#0B1623]"
                          : "bg-black/55 text-white hover:bg-black/70",
                      )}
                    >
                      {torchOn ? (
                        <FlashlightOff className="h-4.5 w-4.5" />
                      ) : (
                        <Flashlight className="h-4.5 w-4.5" />
                      )}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Camera Starting State */}
              {cameraState === "starting" && !hasConfirmOverlay ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#021C3C]/95 text-xs text-slate-200">
                  <Loader2 className="h-5 w-5 animate-spin text-[#38A7C8]" />
                  <span>Starting camera…</span>
                </div>
              ) : null}

              {/* Camera Unavailable State */}
              {cameraState === "error" && !hasConfirmOverlay ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#021C3C] p-6 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 text-slate-200">
                    <CameraOff className="h-5 w-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-white">
                      Camera unavailable
                    </p>
                    <p className="max-w-[260px] text-xs text-slate-300">
                      {cameraError ?? "Check camera permissions."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 gap-1.5 bg-white px-3 text-xs font-medium text-[#021C3C] hover:bg-slate-100"
                      onClick={() => {
                        switchMode("upload");
                        openImagePicker();
                      }}
                      disabled={uploadingImage || submitting}
                    >
                      <ImageUp className="h-3.5 w-3.5" />
                      Upload image
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 border-white/25 bg-transparent px-3 text-xs text-white hover:bg-white/10 hover:text-white"
                      onClick={() => setCameraRetryKey((k) => k + 1)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : mode === "upload" ? (
            <div className="sm:h-full">
              {/* Mobile: Instant rear-camera photo + Photo Library */}
              <div className="rounded-2xl border border-slate-200/85 bg-white p-4 text-center sm:hidden">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#185E74]">
                  <Camera className="h-5 w-5" />
                </div>
                <p className="text-[14px] font-semibold text-slate-900">
                  Scan barcode sticker(s)
                </p>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  Take a sharp photo or select one or more images
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    disabled={uploadingImage || submitting}
                    onClick={openCameraCapture}
                    className="h-10 gap-1.5 rounded-xl bg-[#021C3C] text-[13px] font-medium text-white shadow-xs hover:bg-[#021C3C]/90"
                  >
                    <Camera className="h-4 w-4" />
                    Take Photo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploadingImage || submitting}
                    onClick={openImagePicker}
                    className="h-10 gap-1.5 rounded-xl border-slate-200 bg-white text-[13px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ImageUp className="h-4 w-4 text-[#185E74]" />
                    Library
                  </Button>
                </div>
              </div>

              {/* Desktop: Full drag-and-drop & paste zone */}
              <button
                type="button"
                onClick={openImagePicker}
                disabled={uploadingImage || submitting}
                className="hidden h-full w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300/90 bg-white px-6 text-center transition-colors hover:border-[#38A7C8] hover:bg-sky-50/30 disabled:opacity-60 sm:flex"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-[#185E74]">
                  <ImageUp className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Upload barcode image(s)
                  </p>
                  <p className="text-xs text-slate-500">
                    Drop files, paste with{" "}
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-px font-sans text-[10px] font-medium text-slate-600">
                      Ctrl V
                    </kbd>
                    , or click to browse
                  </p>
                </div>
                <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#021C3C] px-3.5 text-xs font-medium text-white shadow-xs">
                  <ImageUp className="h-3.5 w-3.5" />
                  Choose image
                </span>
              </button>
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#38A7C8]" />
            </div>
          )}

          {/* Drag-and-drop Highlight Overlay */}
          {dragActive ? (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-[#38A7C8] bg-[#021C3C]/85 text-xs font-medium text-white backdrop-blur-xs">
              <ImageUp className="h-6 w-6 text-[#38A7C8]" />
              <span>Drop image to scan</span>
            </div>
          ) : null}

          {/* Single Serial Confirm Overlay */}
          {pendingCode !== null ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#021C3C]/70 p-4 backdrop-blur-xs">
              <div className="w-full max-w-[340px] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Confirm serial
                  </p>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                      check.canAdd
                        ? "bg-emerald-50 text-emerald-700"
                        : draftCode.trim()
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-500",
                    )}
                  >
                    {check.canAdd ? (
                      <Check className="h-3 w-3" />
                    ) : draftCode.trim() ? (
                      <AlertCircle className="h-3 w-3" />
                    ) : null}
                    {singleStatusText}
                  </span>
                </div>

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
                    "h-10 font-mono text-sm font-semibold tracking-wide",
                    !check.canAdd &&
                      draftCode.trim() &&
                      "border-rose-300 bg-rose-50/40 focus-visible:ring-rose-200",
                  )}
                />

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={handleRescan}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Rescan
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 px-3.5 text-xs"
                    disabled={!check.canAdd}
                    onClick={handleConfirmAddToBatch}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Add to batch
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Multiple Serials Confirm Overlay */}
          {pendingMultiCodes.length > 0 ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#021C3C]/75 p-3 backdrop-blur-xs">
              <div className="flex max-h-full w-full max-w-[360px] flex-col space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Select serials
                    </p>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700 tabular-nums">
                      {pendingMultiCodes.length}
                    </span>
                  </div>
                  {validMultiEntries.length > 1 ? (
                    <button
                      type="button"
                      onClick={handleToggleSelectAllMulti}
                      className="text-[11px] font-medium text-[#185E74] hover:underline"
                    >
                      {allValidSelected ? "None" : "Select all"}
                    </button>
                  ) : null}
                </div>

                <div className="max-h-[128px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {multiCodeEntries.map(({ code, status }) => {
                    const checked =
                      status.canAdd && selectedMultiCodes.has(code);
                    return (
                      <label
                        key={code}
                        className={cn(
                          "flex items-center gap-2.5 px-2.5 py-1.5 text-xs transition-colors",
                          status.canAdd
                            ? checked
                              ? "cursor-pointer bg-sky-50/60"
                              : "cursor-pointer bg-white hover:bg-slate-50"
                            : "cursor-not-allowed bg-rose-50/40 opacity-80",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-5 w-5 shrink-0 rounded border-slate-300 text-[#021C3C] focus:ring-[#38A7C8] md:h-3.5 md:w-3.5"
                          disabled={!status.canAdd}
                          checked={checked}
                          onChange={() => toggleMultiCodeSelection(code)}
                        />
                        <span className="min-w-0 flex-1 truncate font-mono font-medium text-slate-900">
                          {code}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                            status.canAdd
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700",
                          )}
                          title={status.message}
                        >
                          {status.canAdd
                            ? "Ready"
                            : status.status === "DUPLICATE_IN_BATCH"
                              ? "In batch"
                              : status.status === "ALREADY_IN_STOCK"
                                ? "In stock"
                                : "Invalid"}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={handleCancelMultiOverlay}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 px-3.5 text-xs"
                    disabled={selectedValidMultiCount === 0}
                    onClick={handleConfirmMultiAddToBatch}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Add selected ({selectedValidMultiCount})
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Image Decoding Spinner */}
          {uploadingImage ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#021C3C]/75 backdrop-blur-xs">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/75 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38A7C8]" />
                Scanning image…
              </span>
            </div>
          ) : null}
        </div>

        {/* 3. Source & Queue Summary Bar */}
        <div
          className={cn(
            "flex items-center justify-between gap-2 px-4 py-2",
            isCameraMode
              ? "mt-3 mx-3 rounded-t-2xl border border-b-0 border-white/[0.07] bg-[#162332]/95"
              : "border-b border-slate-200/70 bg-slate-50/80",
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            {isCameraMode ? (
              <button
                type="button"
                onClick={openImagePicker}
                disabled={uploadingImage || submitting}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B1623]/80 px-2.5 text-[11.5px] font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ImageUp className="h-3.5 w-3.5 text-[#38A7C8]" />
                Upload
              </button>
            ) : (
              <span className="hidden truncate text-[11px] text-slate-500 sm:inline">
                USB scanners work directly in S/N input
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-[11px] font-medium",
                isCameraMode ? "text-slate-300" : "text-slate-600",
              )}
            >
              Batch
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                  queuedSerials.length > 0
                    ? isCameraMode
                      ? "bg-[#38A7C8] text-[#0B1623]"
                      : "bg-[#021C3C] text-white"
                    : isCameraMode
                      ? "bg-white/10 text-slate-300"
                      : "bg-slate-200/80 text-slate-600",
                )}
              >
                {queuedSerials.length}
              </span>
            </span>
            {queuedSerials.length > 0 && onClearAll ? (
              <button
                type="button"
                disabled={submitting}
                onClick={onClearAll}
                className={cn(
                  "text-[11px] font-medium hover:underline disabled:opacity-50",
                  isCameraMode ? "text-rose-400" : "text-rose-600",
                )}
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {/* 4. Structured Scanned Serial List / Scan Instructions */}
        <div
          className={cn(
            "px-4 py-2.5",
            isCameraMode
              ? "mx-3 rounded-b-2xl border border-t-0 border-white/[0.07] bg-[#162332]/95"
              : "bg-white",
          )}
        >
          {queuedSerials.length > 0 ? (
            <div className="space-y-2">
              {hasStockConflict ? (
                <div
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium",
                    isCameraMode
                      ? "border-rose-400/30 bg-rose-500/15 text-rose-200"
                      : "border-rose-200 bg-rose-50 text-rose-700",
                  )}
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>Remove duplicates already in stock</span>
                </div>
              ) : null}

              <div
                className={cn(
                  "max-h-[120px] divide-y overflow-y-auto rounded-lg border",
                  isCameraMode
                    ? "divide-white/[0.06] border-white/10"
                    : "divide-slate-100 border-slate-200/90",
                )}
              >
                {queuedSerials.map((sn, index) => {
                  const exists = existingSerialsUpper.has(
                    sn.trim().toUpperCase(),
                  );
                  return (
                    <div
                      key={sn}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-1.5 text-xs",
                        isCameraMode
                          ? exists
                            ? "bg-rose-500/15"
                            : "bg-[#0B1623]/60"
                          : exists
                            ? "bg-rose-50/60"
                            : "bg-white",
                      )}
                    >
                      <span
                        className={cn(
                          "w-5 shrink-0 font-mono text-[10.5px] tabular-nums",
                          isCameraMode ? "text-slate-500" : "text-slate-400",
                        )}
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate font-mono font-medium",
                          isCameraMode ? "text-white" : "text-slate-900",
                        )}
                      >
                        {sn}
                      </span>
                      {exists ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                            isCameraMode
                              ? "bg-rose-500/25 text-rose-200"
                              : "bg-rose-100 text-rose-700",
                          )}
                        >
                          In stock
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onRemoveSerial(sn)}
                        aria-label={`Remove ${sn}`}
                        className={cn(
                          "shrink-0 rounded p-0.5 transition-colors",
                          isCameraMode
                            ? "text-slate-400 hover:bg-white/10 hover:text-rose-300"
                            : "text-slate-400 hover:bg-slate-100 hover:text-rose-600",
                        )}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
                <div ref={queueEndRef} />
              </div>
            </div>
          ) : isCameraMode ? (
            <div className="flex items-center gap-3 py-1">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C384D] text-[#38A7C8]">
                <Info className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold leading-tight text-white">
                  Scan Instructions
                </p>
                <p className="mt-0.5 text-[11.5px] leading-snug text-slate-400">
                  Position the barcode or QR code within the frame for automatic
                  scanning
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-3 py-3 text-center">
              <p className="text-[11.5px] text-slate-500">
                No serials queued yet
              </p>
            </div>
          )}
        </div>

        {/* 5. Footer — Commit Batch or Close */}
        <div
          className={cn(
            "flex items-center justify-between gap-2 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:py-3",
            isCameraMode
              ? "mt-2 bg-[#0B1623]"
              : "border-t border-slate-100 bg-white sm:border-slate-200/80 sm:bg-slate-50/80",
          )}
        >
          {isCameraMode ? (
            <>
              <button
                type="button"
                className="h-10 rounded-xl border border-white/15 bg-[#162332] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#243752] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:rounded-lg sm:px-3.5 sm:text-xs"
                disabled={submitting}
                onClick={() => handleDialogOpenChange(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#38A7C8] px-4 text-[13px] font-semibold text-[#0B1623] transition-colors hover:bg-[#38A7C8]/90 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-400 sm:h-9 sm:flex-none sm:rounded-lg sm:text-xs"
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
                Add to stock ({queuedSerials.length})
              </button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 rounded-xl border-slate-200 bg-white px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-50 sm:h-9 sm:rounded-lg sm:px-3.5 sm:text-xs"
                disabled={submitting}
                onClick={() => handleDialogOpenChange(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-10 flex-1 gap-1.5 rounded-xl px-4 text-[13px] font-medium sm:h-9 sm:flex-none sm:rounded-lg sm:text-xs"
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
                Add to stock ({queuedSerials.length})
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
