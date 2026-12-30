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
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
  getCameraPermissionStatus,
  getPreferredScannerMode,
  isImageFile,
  MAX_DECODE_WIDTH,
  openCameraStream,
  queryBrowserCameraPermission,
  setCameraPermissionStatus,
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
  const { staffId } = useStaffRole();
  const [mode, setMode] = useState<ScannerMode | null>(null);
  const [cameraAvailability, setCameraAvailability] =
    useState<CameraAvailability>("unknown");
  const [cameraState, setCameraState] = useState<
    "permission" | "starting" | "ready" | "error"
  >("starting");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [requestingPermission, setRequestingPermission] = useState(false);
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
  const pendingStreamRef = useRef<MediaStream | null>(null);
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
      if (pendingStreamRef.current) {
        for (const t of pendingStreamRef.current.getTracks()) t.stop();
        pendingStreamRef.current = null;
      }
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
      setRequestingPermission(false);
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
      const savedPermission = getCameraPermissionStatus(staffId);
      const availability = await detectCameraAvailability();
      if (cancelled) return;
      setCameraAvailability(availability);
      if (
        (preferred === "camera" && availability === "unavailable") ||
        savedPermission === "dismissed"
      ) {
        setMode("upload");
      } else {
        setMode(preferred);
      }
    }
    void initMode();

    return () => {
      cancelled = true;
    };
  }, [open, staffId]);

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
      setCameraError(null);

      // Consume stream immediately if opened from the Allow Camera click handler
      const preGranted = pendingStreamRef.current;
      pendingStreamRef.current = null;

      if (!preGranted) {
        const savedPermission = getCameraPermissionStatus(staffId);
        const browserPermission = await queryBrowserCameraPermission();
        if (cancelled) return;

        if (savedPermission === "unknown") {
          setCameraState("permission");
          return;
        }
        if (savedPermission === "denied" && browserPermission !== "granted") {
          setCameraError(
            "Camera access is blocked. Enable it in browser settings or upload a photo.",
          );
          setCameraState("error");
          return;
        }
        if (savedPermission === "denied" && browserPermission === "granted") {
          setCameraPermissionStatus(staffId, "granted");
        }
      }

      setCameraState("starting");

      try {
        // Load WASM/native detector in parallel with camera permission prompt
        const [stream, { detector }] = await Promise.all([
          preGranted ? Promise.resolve(preGranted) : openCameraStream(),
          createBestBarcodeDetector(),
        ]);

        if (!preGranted) {
          setCameraPermissionStatus(staffId, "granted");
        }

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
        const msg = formatCameraError(err);
        if (err instanceof Error && err.name === "NotAllowedError") {
          setCameraPermissionStatus(staffId, "denied");
        }
        setCameraError(msg);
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
  }, [open, mode, cameraRetryKey, staffId]);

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

  async function handleAllowCamera() {
    setRequestingPermission(true);
    setCameraError(null);
    try {
      const stream = await openCameraStream();
      setCameraPermissionStatus(staffId, "granted");
      pendingStreamRef.current = stream;
      setCameraRetryKey((k) => k + 1);
    } catch (err) {
      const msg = formatCameraError(err);
      if (err instanceof Error && err.name === "NotAllowedError") {
        setCameraPermissionStatus(staffId, "denied");
      }
      setCameraError(msg);
      setCameraState("error");
    } finally {
      setRequestingPermission(false);
    }
  }

  function handleDeclineCameraPrompt() {
    setCameraPermissionStatus(staffId, "dismissed");
    switchMode("upload");
  }

  async function handleRetryCamera() {
    setCameraError(null);
    setCameraState("starting");
    try {
      const stream = await openCameraStream();
      setCameraPermissionStatus(staffId, "granted");
      pendingStreamRef.current = stream;
      setCameraRetryKey((k) => k + 1);
    } catch (err) {
      const msg = formatCameraError(err);
      if (err instanceof Error && err.name === "NotAllowedError") {
        setCameraPermissionStatus(staffId, "denied");
      }
      setCameraError(msg);
      setCameraState("error");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        mobileFullScreen
        unstyledSurface
        showCloseButton={false}
        className="flex flex-col gap-0 overflow-hidden bg-white p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-slate-900 shadow-2xl sm:h-[680px] sm:max-h-[90dvh] sm:max-w-[440px] sm:rounded-3xl sm:border sm:border-slate-200/90 sm:p-0"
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

        {/* 1. Unified White Header Card (identical for Camera & Upload) */}
        <div className="mx-3 mt-3 shrink-0 rounded-2xl border border-slate-200/80 bg-slate-50/85 p-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleDialogOpenChange(false)}
              aria-label="Close scanner"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <DialogTitle className="flex-1 truncate text-center text-[15px] font-semibold tracking-tight text-slate-900">
              Barcode Scanner
            </DialogTitle>
            {showModeToggle ? (
              <button
                type="button"
                role="tab"
                aria-selected={isCameraMode}
                onClick={() => switchMode(isCameraMode ? "upload" : "camera")}
                aria-label={
                  isCameraMode
                    ? "Switch to image upload"
                    : "Switch to live camera"
                }
                title={isCameraMode ? "Upload image" : "Use camera"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95"
              >
                {isCameraMode ? (
                  <ImageUp className="h-4 w-4 text-[#185E74]" />
                ) : (
                  <Camera className="h-4 w-4 text-[#185E74]" />
                )}
              </button>
            ) : (
              <span className="h-9 w-9 shrink-0" aria-hidden="true" />
            )}
          </div>
          <div className="mt-2.5 truncate rounded-xl border border-slate-200/75 bg-white px-3 py-2 text-[12.5px] font-medium text-slate-600">
            {itemName}
            {locationName ? ` · ${locationName}` : ""}
          </div>
        </div>

        {/* 2. Full-Height Viewfinder / Upload Frame */}
        <div
          className={cn(
            "relative mx-3 mt-3 min-h-[220px] flex-1 overflow-hidden rounded-3xl",
            isCameraMode &&
              cameraState !== "permission" &&
              cameraState !== "error"
              ? "bg-[#021C3C]"
              : "border border-slate-200/85 bg-slate-50/80",
          )}
          onClick={
            isCameraMode && cameraState === "ready"
              ? handleTapToFocus
              : undefined
          }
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
                className={cn(
                  "h-full w-full object-cover",
                  (cameraState === "permission" || cameraState === "error") &&
                    "hidden",
                )}
              />

              {/* Old Barcode Frame Reticle */}
              {cameraState === "ready" && !hasConfirmOverlay ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div className="relative h-24 w-full max-w-[290px] rounded-xl shadow-[0_0_0_9999px_rgba(2,28,60,0.48)]">
                    <span className="absolute top-0 left-0 h-4 w-4 rounded-tl-lg border-t-2 border-l-2 border-white/95" />
                    <span className="absolute top-0 right-0 h-4 w-4 rounded-tr-lg border-t-2 border-r-2 border-white/95" />
                    <span className="absolute bottom-0 left-0 h-4 w-4 rounded-bl-lg border-b-2 border-l-2 border-white/95" />
                    <span className="absolute right-0 bottom-0 h-4 w-4 rounded-br-lg border-r-2 border-b-2 border-white/95" />
                    <span className="absolute inset-x-3.5 top-1/2 h-[2px] -translate-y-1/2 animate-pulse bg-[#38A7C8] shadow-[0_0_10px_rgba(56,167,200,0.95)]" />
                  </div>
                </div>
              ) : null}

              {focusPulse ? (
                <span
                  className="pointer-events-none absolute h-11 w-11 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full border-2 border-[#FDE24A]"
                  style={{ left: focusPulse.x, top: focusPulse.y }}
                />
              ) : null}

              {/* Floating Top-Right Flash & Zoom Pills */}
              {cameraState === "ready" &&
              !hasConfirmOverlay &&
              (zoomSupported || torchSupported) ? (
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
                          ? "bg-white text-[#021C3C]"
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
                          ? "bg-[#FDE24A] text-[#021C3C]"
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

              {/* One-Time Camera Permission Prompt (per login/account) */}
              {cameraState === "permission" && !hasConfirmOverlay ? (
                <div className="flex h-full w-full items-center justify-center p-5">
                  <div className="w-full max-w-[300px] rounded-2xl border border-slate-200/85 bg-white p-5 text-center shadow-xs">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-[#185E74]">
                      <Camera className="h-6 w-6" />
                    </div>
                    <p className="text-[15px] font-semibold text-slate-900">
                      Allow camera access
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
                      Used only to scan barcodes and QR codes. We ask once per
                      login.
                    </p>
                    <div className="mt-4 flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={requestingPermission || submitting}
                        onClick={() => void handleAllowCamera()}
                        className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#021C3C] text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#021C3C]/90 disabled:opacity-60"
                      >
                        {requestingPermission ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Camera className="h-4 w-4" />
                        )}
                        Allow Camera
                      </button>
                      <button
                        type="button"
                        onClick={handleDeclineCameraPrompt}
                        className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <ImageUp className="h-4 w-4 text-[#185E74]" />
                        Use Photo Instead
                      </button>
                    </div>
                  </div>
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
                <div className="flex h-full w-full items-center justify-center p-5">
                  <div className="w-full max-w-[300px] rounded-2xl border border-slate-200/85 bg-white p-5 text-center shadow-xs">
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                      <CameraOff className="h-5.5 w-5.5" />
                    </div>
                    <p className="text-[14.5px] font-semibold text-slate-900">
                      Camera unavailable
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                      {cameraError ?? "Check camera permissions."}
                    </p>
                    <div className="mt-4 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          switchMode("upload");
                          openImagePicker();
                        }}
                        disabled={uploadingImage || submitting}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#021C3C] px-3 text-[12.5px] font-medium text-white hover:bg-[#021C3C]/90 disabled:opacity-60"
                      >
                        <ImageUp className="h-3.5 w-3.5" />
                        Upload
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRetryCamera()}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : mode === "upload" ? (
            <div className="flex h-full w-full items-center justify-center p-4">
              {/* Mobile: Instant rear-camera photo + Photo Library */}
              <div className="w-full max-w-[310px] rounded-2xl border border-slate-200/85 bg-white p-5 text-center shadow-xs sm:hidden">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-[#185E74]">
                  <Camera className="h-6 w-6" />
                </div>
                <p className="text-[15px] font-semibold text-slate-900">
                  Scan barcode sticker(s)
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">
                  Take a sharp photo or select one or more images
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage || submitting}
                    onClick={openCameraCapture}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#021C3C] text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#021C3C]/90 disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4" />
                    Take Photo
                  </button>
                  <button
                    type="button"
                    disabled={uploadingImage || submitting}
                    onClick={openImagePicker}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    <ImageUp className="h-4 w-4 text-[#185E74]" />
                    Library
                  </button>
                </div>
              </div>

              {/* Desktop: Full drag-and-drop & paste zone */}
              <button
                type="button"
                onClick={openImagePicker}
                disabled={uploadingImage || submitting}
                className="hidden h-full w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300/90 bg-white px-6 text-center transition-colors hover:border-[#38A7C8] hover:bg-sky-50/30 disabled:opacity-60 sm:flex"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-[#185E74]">
                  <ImageUp className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-[14.5px] font-semibold text-slate-900">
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
                <span className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#021C3C] px-4 text-xs font-medium text-white shadow-xs">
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

        {/* 3. Unified Batch Card — Summary, List & Scan Instructions */}
        <div className="mx-3 mt-3 shrink-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/85">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-2">
              {isCameraMode ? (
                <button
                  type="button"
                  onClick={openImagePicker}
                  disabled={uploadingImage || submitting}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ImageUp className="h-3.5 w-3.5 text-[#185E74]" />
                  Upload
                </button>
              ) : (
                <span className="hidden truncate text-[11px] text-slate-500 sm:inline">
                  USB scanners work directly in S/N input
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                Batch
                <span
                  className={cn(
                    "rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                    queuedSerials.length > 0
                      ? "bg-[#021C3C] text-white"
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
                  className="text-[11px] font-medium text-rose-600 hover:underline disabled:opacity-50"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {/* 4. Structured Scanned Serial List / Scan Instructions */}
          <div className="px-3.5 py-2.5">
            {queuedSerials.length > 0 ? (
              <div className="space-y-2">
                {hasStockConflict ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Remove duplicates already in stock</span>
                  </div>
                ) : null}

                <div className="max-h-[120px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200/90 bg-white">
                  {queuedSerials.map((sn, index) => {
                    const exists = existingSerialsUpper.has(
                      sn.trim().toUpperCase(),
                    );
                    return (
                      <div
                        key={sn}
                        className={cn(
                          "flex items-center gap-2.5 px-3 py-1.5 text-xs",
                          exists ? "bg-rose-50/60" : "bg-white",
                        )}
                      >
                        <span className="w-5 shrink-0 font-mono text-[10.5px] text-slate-400 tabular-nums">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono font-medium text-slate-900">
                          {sn}
                        </span>
                        {exists ? (
                          <span className="shrink-0 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                            In stock
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onRemoveSerial(sn)}
                          aria-label={`Remove ${sn}`}
                          className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                  <div ref={queueEndRef} />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 py-0.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-[#185E74]">
                  <Info className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-tight text-slate-900">
                    Scan Instructions
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500">
                    {isCameraMode
                      ? "Position the barcode or QR code within the frame for automatic scanning"
                      : "Take a clear photo or select images to queue serial numbers"}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 5. Footer — Commit Batch or Close */}
        <div className="mt-2 flex shrink-0 items-center justify-between gap-2 px-3 pt-1 pb-3 sm:pb-3.5">
          <button
            type="button"
            className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:rounded-lg sm:px-3.5 sm:text-xs"
            disabled={submitting}
            onClick={() => handleDialogOpenChange(false)}
          >
            Close
          </button>
          <button
            type="button"
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#021C3C] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#021C3C]/90 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 sm:h-9 sm:flex-none sm:rounded-lg sm:text-xs"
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
