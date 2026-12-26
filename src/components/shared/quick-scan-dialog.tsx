"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  CameraOff,
  ChevronRight,
  Flashlight,
  FlashlightOff,
  ImageUp,
  Loader2,
  RefreshCw,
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
import {
  createBestBarcodeDetector,
  decodeCodesFromImageFile,
  DECODE_INTERVAL_MS,
  formatCameraError,
  isImageFile,
  MAX_DECODE_WIDTH,
  type DetectorLike,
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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<DetectorLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    setMultiCodes([]);
    setUploadingImage(false);
    setDragActive(false);
    setTorchOn(false);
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

  useEffect(() => {
    if (!open) return;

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

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError("Open this page over HTTPS to use the camera.");
        setCameraState("error");
        return;
      }

      try {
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
  }, [open, cameraRetryKey]);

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
      let detector = detectorRef.current;
      if (!detector) {
        const created = await createBestBarcodeDetector();
        detector = created.detector;
        detectorRef.current = detector;
      }

      const codes = await decodeCodesFromImageFile(file, detector);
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

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="w-full gap-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-0 shadow-2xl sm:max-w-[420px]"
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

        {/* Header */}
        <DialogHeader className="flex-row items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5 text-left">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#021C3C]">
              <ScanBarcode className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="truncate text-sm font-semibold leading-tight text-slate-900">
                {title}
              </DialogTitle>
              <p className="truncate text-[11px] leading-snug text-slate-500">
                {subtitle}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => handleDialogOpenChange(false)}
            aria-label="Close scanner"
            className="shrink-0 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        {/* Viewfinder */}
        <div
          className="relative h-[260px] overflow-hidden bg-[#021C3C] sm:h-[280px]"
          onClick={handleTapToFocus}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className="h-full w-full object-cover"
          />

          {cameraState === "ready" && !hasOverlay ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="relative h-28 w-full max-w-[280px] rounded-xl shadow-[0_0_0_9999px_rgba(2,28,60,0.48)]">
                <span className="absolute top-0 left-0 h-4 w-4 rounded-tl-lg border-t-2 border-l-2 border-white/95" />
                <span className="absolute top-0 right-0 h-4 w-4 rounded-tr-lg border-t-2 border-r-2 border-white/95" />
                <span className="absolute bottom-0 left-0 h-4 w-4 rounded-bl-lg border-b-2 border-l-2 border-white/95" />
                <span className="absolute right-0 bottom-0 h-4 w-4 rounded-br-lg border-r-2 border-b-2 border-white/95" />
                <span className="absolute inset-x-3.5 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#38A7C8] shadow-[0_0_8px_rgba(56,167,200,0.9)]" />
              </div>
            </div>
          ) : null}

          {focusPulse ? (
            <span
              className="pointer-events-none absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-[#FDE24A]"
              style={{ left: focusPulse.x, top: focusPulse.y }}
            />
          ) : null}

          {cameraState === "ready" && !hasOverlay ? (
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
              <span className="pointer-events-none inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Align code · Tap to focus
              </span>

              {zoomSupported || torchSupported ? (
                <div
                  className="flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/60 p-0.5 backdrop-blur-md"
                  onClick={(e) => e.stopPropagation()}
                >
                  {zoomSupported ? (
                    <button
                      type="button"
                      onClick={handleToggleZoom}
                      aria-label={`Zoom ${zoomLevel}x`}
                      className={cn(
                        "h-6 rounded-full px-2 font-mono text-[11px] font-semibold tabular-nums transition-colors",
                        zoomLevel === 2
                          ? "bg-white text-[#021C3C]"
                          : "text-white hover:bg-white/15",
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
                        "flex h-6 w-6 items-center justify-center rounded-full transition-colors",
                        torchOn
                          ? "bg-[#FDE24A] text-[#021C3C]"
                          : "text-white hover:bg-white/15",
                      )}
                    >
                      {torchOn ? (
                        <FlashlightOff className="h-3.5 w-3.5" />
                      ) : (
                        <Flashlight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ) : null}
                </div>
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
                  onClick={openImagePicker}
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

        {/* Footer — Upload fallback & Cancel */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/80 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openImagePicker}
              disabled={uploadingImage}
              className="h-8 gap-1.5 border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ImageUp className="h-3.5 w-3.5 text-[#185E74]" />
              Upload image
            </Button>
            <span className="hidden text-[11px] text-slate-400 sm:inline">
              or drop file
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-3 text-xs text-slate-600 hover:text-slate-900"
            onClick={() => handleDialogOpenChange(false)}
          >
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
