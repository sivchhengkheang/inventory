"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Info,
  Loader2,
  RefreshCw,
  ScanBarcode,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { normalizeScannedSerial } from "@/lib/barcode-scan";
import { cn } from "@/lib/utils";

interface QuickScanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
  title?: string;
  subtitle?: string;
}

export function QuickScanDialog({
  open,
  onOpenChange,
  onDetected,
  title = "Scan to search",
  subtitle = "Barcode or QR code",
}: QuickScanDialogProps) {
  const [mode, setMode] = useState<ScannerMode | null>(null);
  const [cameraAvailability, setCameraAvailability] =
    useState<CameraAvailability>("unknown");
  const [cameraState, setCameraState] = useState<
    "starting" | "ready" | "error"
  >("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [multiCodes, setMultiCodes] = useState<string[]>([]);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomLevel, setZoomLevel] = useState<1 | 2>(1);
  const [zoomTarget, setZoomTarget] = useState(2);
  const [focusPulse, setFocusPulse] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [manualCode, setManualCode] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<DetectorLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const scanImageFileRef = useRef<(file: File | undefined) => Promise<void>>(
    async () => {},
  );
  const onDetectedRef = useRef(onDetected);
  const onOpenChangeRef = useRef(onOpenChange);
  const pausedRef = useRef(false);
  const handledRef = useRef(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
    onOpenChangeRef.current = onOpenChange;
  }, [onDetected, onOpenChange]);

  const hasOverlay = multiCodes.length > 0 || uploadingImage;

  useEffect(() => {
    pausedRef.current = hasOverlay;
  }, [hasOverlay]);

  function resetState() {
    setMode(null);
    setCameraAvailability("unknown");
    setMultiCodes([]);
    setUploadingImage(false);
    setDragActive(false);
    setTorchOn(false);
    setManualCode("");
    setTorchSupported(false);
    setZoomSupported(false);
    setZoomLevel(1);
    setFocusPulse(null);
    setCameraError(null);
    setCameraState("starting");
    pausedRef.current = false;
    handledRef.current = false;
  }

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  }

  function finishWithCode(code: string) {
    if (handledRef.current) return;
    handledRef.current = true;
    pausedRef.current = true;
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(40);
      } catch {
        // Ignore unsupported vibration
      }
    }
    resetState();
    onOpenChangeRef.current(false);
    onDetectedRef.current(code);
  }

  // Pick smart default mode on open (mobile -> camera, desktop -> upload/paste)
  // and silently probe camera availability without triggering a permission prompt.
  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    async function initMode() {
      await Promise.resolve();
      if (cancelled) return;
      handledRef.current = false;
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

  // Support Ctrl+V / Cmd+V pasting barcode screenshots while dialog is open
  useEffect(() => {
    if (!open) return;

    function handlePaste(e: ClipboardEvent) {
      const images = extractImageFilesFromClipboard(e.clipboardData);
      if (images.length === 0) return;
      e.preventDefault();
      void scanImageFileRef.current(images[0]);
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
      handledRef.current = false;
      setCameraState("starting");
      setCameraError(null);

      try {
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
          if (cancelled || handledRef.current) return;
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
                const clean = normalizeScannedSerial(results[0]?.rawValue);
                if (clean) {
                  finishWithCode(clean);
                  return;
                }
              }
            } catch {
              // Ignore transient frame decode errors
            } finally {
              detecting = false;
            }
          }

          if (!cancelled && !handledRef.current) {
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
    // finishWithCode only reads refs and triggers props via refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, cameraRetryKey]);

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
    if (cameraState !== "ready" || hasOverlay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setFocusPulse({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    window.setTimeout(() => setFocusPulse(null), 600);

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
      // Ignore unsupported manual focus
    }
  }

  async function handleScanImageFile(file: File | undefined) {
    if (!file) return;
    if (!isImageFile(file)) {
      toast.error("Select an image file (JPG, PNG, HEIC, WebP)");
      return;
    }

    setUploadingImage(true);
    pausedRef.current = true;
    try {
      const codes = await decodeCodesFromImageFile(
        file,
        detectorRef.current ?? undefined,
      );
      if (codes.length === 0) {
        toast.error("No barcode or QR code found");
        return;
      }
      if (codes.length === 1) {
        finishWithCode(codes[0]);
        return;
      }
      setMultiCodes(codes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read image");
    } finally {
      setUploadingImage(false);
    }
  }

  useEffect(() => {
    scanImageFileRef.current = handleScanImageFile;
  });

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    void handleScanImageFile(file);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragActive(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    void handleScanImageFile(e.dataTransfer.files?.[0]);
  }

  function openImagePicker() {
    fileInputRef.current?.click();
  }

  function openCameraCapture() {
    cameraInputRef.current?.click();
  }

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    finishWithCode(cleaned);
  }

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
          "w-full gap-0 overflow-hidden p-0 shadow-2xl sm:max-w-[420px] sm:border sm:p-0",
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
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload image"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Take barcode photo"
        />

        {/* Header */}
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
                {title}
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
              {subtitle}
            </div>
          </div>
        ) : (
          <DialogHeader className="flex-row items-center justify-between gap-2.5 border-b border-slate-100 bg-white px-4 pt-2 pb-3 sm:border-slate-200/80 sm:py-3">
            <div className="flex min-w-0 items-center gap-2.5 text-left">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#021C3C] sm:h-8 sm:w-8 sm:rounded-lg sm:bg-slate-100">
                <ScanBarcode className="h-4.5 w-4.5 text-[#38A7C8] sm:h-4 sm:w-4 sm:text-[#021C3C]" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="truncate text-[15px] font-semibold leading-tight text-slate-900 sm:text-sm">
                  {title}
                </DialogTitle>
                <p className="truncate text-[11.5px] leading-snug text-slate-500 sm:text-[11px]">
                  {subtitle}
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
                      "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors sm:h-6 sm:px-2",
                      mode === "upload"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800",
                    )}
                  >
                    <ImageUp className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                    <span className="hidden sm:inline">Image</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isCameraMode}
                    onClick={() => switchMode("camera")}
                    title="Use camera"
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-800 sm:h-6 sm:px-2"
                  >
                    <Camera className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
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

        {/* Viewfinder / Upload dropzone */}
        <div
          className={cn(
            "relative overflow-hidden",
            isCameraMode
              ? "mx-3 mt-3 h-[330px] rounded-3xl bg-black sm:h-[310px]"
              : "bg-slate-50/70 p-3.5 sm:h-[280px] sm:p-4",
          )}
          onClick={isCameraMode ? handleTapToFocus : undefined}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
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
              {cameraState === "ready" && !hasOverlay ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
                  <div className="relative h-48 w-full max-w-[230px]">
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
              {cameraState === "ready" && !hasOverlay && (zoomSupported || torchSupported) ? (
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

              {cameraState === "starting" && !hasOverlay ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#021C3C]/95 text-xs text-slate-200">
                  <Loader2 className="h-5 w-5 animate-spin text-[#38A7C8]" />
                  <span>Starting camera…</span>
                </div>
              ) : null}

              {cameraState === "error" && !hasOverlay ? (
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
                      disabled={uploadingImage}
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
            <div className="space-y-3 sm:h-full sm:space-y-0">
              {/* Mobile: Instant rear-camera photo + Photo Library */}
              <div className="rounded-2xl border border-slate-200/85 bg-white p-4 text-center sm:hidden">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-50 text-[#185E74]">
                  <Camera className="h-5 w-5" />
                </div>
                <p className="text-[14px] font-semibold text-slate-900">
                  Scan a barcode sticker
                </p>
                <p className="mt-0.5 text-[12px] text-slate-500">
                  Snap a sharp photo or pick an existing image
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    disabled={uploadingImage}
                    onClick={openCameraCapture}
                    className="h-10 gap-1.5 rounded-xl bg-[#021C3C] text-[13px] font-medium text-white shadow-xs hover:bg-[#021C3C]/90"
                  >
                    <Camera className="h-4 w-4" />
                    Take Photo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploadingImage}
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
                disabled={uploadingImage}
                className="hidden h-full w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300/90 bg-white px-6 text-center transition-colors hover:border-[#38A7C8] hover:bg-sky-50/30 disabled:opacity-60 sm:flex"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-[#185E74]">
                  <ImageUp className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Upload barcode image
                  </p>
                  <p className="text-xs text-slate-500">
                    Drop a file, paste with{" "}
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

          {dragActive ? (
            <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 border-2 border-dashed border-[#38A7C8] bg-[#021C3C]/85 text-xs font-medium text-white backdrop-blur-xs">
              <ImageUp className="h-6 w-6 text-[#38A7C8]" />
              <span>Drop image to scan</span>
            </div>
          ) : null}

          {multiCodes.length > 0 ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#021C3C]/75 p-3 backdrop-blur-xs">
              <div className="flex max-h-full w-full max-w-[340px] flex-col space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Select code to search
                  </p>
                  <button
                    type="button"
                    onClick={() => setMultiCodes([])}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
                <div className="max-h-[150px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                  {multiCodes.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => finishWithCode(code)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-sky-50/70"
                    >
                      <span className="min-w-0 flex-1 truncate font-mono font-medium text-slate-900">
                        {code}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {uploadingImage ? (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#021C3C]/75 backdrop-blur-xs">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/75 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#38A7C8]" />
                Scanning image…
              </span>
            </div>
          ) : null}
        </div>

        {/* Scan Instructions Card (Camera Mode) */}
        {isCameraMode ? (
          <div className="mx-3 mt-3 flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-[#162332]/95 p-3.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1C384D] text-[#38A7C8]">
              <Info className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold leading-tight text-white">
                Scan Instructions
              </p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-slate-400">
                Position the barcode or QR code within the frame for automatic
                scanning
              </p>
            </div>
          </div>
        ) : null}

        {/* Quick Manual Serial Entry */}
        <form
          onSubmit={handleManualSubmit}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2.5 sm:px-4",
            isCameraMode
              ? "mt-2 bg-[#0B1623] pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3.5"
              : "border-t border-slate-100 bg-white",
          )}
        >
          {isCameraMode ? (
            <>
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Can't scan? Type S/N or ticket…"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="h-10 flex-1 rounded-xl border border-white/10 bg-[#162332] px-3 font-mono text-base text-white transition-colors outline-none placeholder:text-[13px] placeholder:text-slate-400 focus:border-[#38A7C8]/60 focus:ring-2 focus:ring-[#38A7C8]/25 sm:h-9 sm:rounded-lg sm:text-xs sm:placeholder:text-xs"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                aria-label="Submit serial number"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#38A7C8] text-[#0B1623] transition-colors hover:bg-[#38A7C8]/90 disabled:cursor-not-allowed disabled:bg-[#162332] disabled:text-slate-500 sm:h-9 sm:w-9 sm:rounded-lg"
              >
                <CornerDownLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </button>
            </>
          ) : (
            <>
              <Input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Can't scan? Type S/N or ticket…"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="h-9 flex-1 rounded-xl border-slate-200/85 bg-slate-50/70 px-3 font-mono text-sm sm:h-8 sm:rounded-lg sm:text-xs"
              />
              <Button
                type="submit"
                size="icon-sm"
                disabled={!manualCode.trim()}
                aria-label="Submit serial number"
                className="h-9 w-9 shrink-0 rounded-xl bg-[#021C3C] text-white hover:bg-[#021C3C]/90 disabled:opacity-40 sm:h-8 sm:w-8 sm:rounded-lg"
              >
                <CornerDownLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </Button>
            </>
          )}
        </form>

        {/* Footer — Upload fallback / desktop hint & Cancel */}
        {!isCameraMode ? (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:border-slate-200/80 sm:bg-slate-50/80 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-[11px] text-slate-500 sm:inline">
              USB scanners also work directly in the search bar
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-10 w-full shrink-0 rounded-xl bg-slate-100/80 px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-200 sm:h-8 sm:w-auto sm:rounded-lg sm:bg-transparent sm:px-3 sm:text-xs sm:text-slate-600"
            onClick={() => handleDialogOpenChange(false)}
          >
            Cancel
          </Button>
        </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
