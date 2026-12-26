"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Flashlight,
  FlashlightOff,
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

const SCANNER_REGION_ID = "koompi-stock-in-barcode-scanner";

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
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    applyVideoConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
  } | null>(null);
  const pausedRef = useRef(false);
  const lastCodeRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Pause barcode detection whenever the confirm pop-up is visible (camera stays live)
  useEffect(() => {
    pausedRef.current = pendingCode !== null;
    if (pendingCode !== null) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [pendingCode]);

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setPendingCode(null);
      setDraftCode("");
      setTorchOn(false);
      setTorchSupported(false);
      setCameraError(null);
      setCameraState("starting");
      lastCodeRef.current = { code: "", at: 0 };
      pausedRef.current = false;
    }
    onOpenChange(nextOpen);
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;
    let instance: {
      stop: () => Promise<void>;
      clear: () => void;
      isScanning?: boolean;
      applyVideoConstraints?: (constraints: MediaTrackConstraints) => Promise<void>;
      getRunningTrackCameraCapabilities?: () => {
        torchFeature?: () => {
          isSupported?: () => boolean;
          apply?: (val: boolean) => Promise<void>;
        };
      };
    } | null = null;

    async function startScanner() {
      await Promise.resolve();
      if (cancelled) return;
      setCameraState("starting");
      setCameraError(null);

      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
          "html5-qrcode"
        );
        if (cancelled) return;

        // Wait a frame so Dialog portal mounts the scanner container
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        if (cancelled) return;

        const container = document.getElementById(SCANNER_REGION_ID);
        if (!container) {
          throw new Error("Scanner viewport failed to initialize");
        }

        const qr = new Html5Qrcode(SCANNER_REGION_ID, {
          verbose: false,
          formatsToSupport: [
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.CODABAR,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
        });
        instance = qr;
        scannerRef.current = qr;

        await qr.start(
          { facingMode: "environment" },
          {
            fps: 12,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const w = Math.min(300, Math.floor(viewfinderWidth * 0.85));
              const h = Math.min(180, Math.floor(viewfinderHeight * 0.45));
              return { width: Math.max(160, w), height: Math.max(100, h) };
            },
            aspectRatio: 1.333,
          },
          (decodedText: string) => {
            if (cancelled || pausedRef.current) return;
            const clean = normalizeScannedSerial(decodedText);
            if (!clean) return;

            const now = Date.now();
            if (
              clean === lastCodeRef.current.code &&
              now - lastCodeRef.current.at < 1200
            ) {
              return;
            }
            lastCodeRef.current = { code: clean, at: now };
            pausedRef.current = true;

            if (typeof navigator !== "undefined" && "vibrate" in navigator) {
              try {
                navigator.vibrate(50);
              } catch {
                // Ignore vibration errors on unsupported devices
              }
            }

            setPendingCode(clean);
            setDraftCode(clean);
          },
          () => {
            // Ignore per-frame decode misses
          },
        );

        if (cancelled) {
          await qr.stop().catch(() => {});
          qr.clear();
          return;
        }

        try {
          const caps = qr.getRunningTrackCameraCapabilities?.();
          const torch = caps?.torchFeature?.();
          setTorchSupported(Boolean(torch?.isSupported?.()));
        } catch {
          setTorchSupported(false);
        }

        setCameraState("ready");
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

    void startScanner();

    return () => {
      cancelled = true;
      pausedRef.current = false;
      const active = instance;
      scannerRef.current = null;
      if (active) {
        void (async () => {
          try {
            if (active.isScanning) {
              await active.stop();
            }
          } catch {
            // Ignore stop errors if stream was already released
          }
          try {
            active.clear();
          } catch {
            // Ignore cleanup errors
          }
        })();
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
    const active = scannerRef.current;
    if (!active?.applyVideoConstraints) return;
    const next = !torchOn;
    try {
      await active.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      toast.error("Flashlight is not available on this camera");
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

  const hasStockConflict = useMemo(
    () => queuedSerials.some((sn) => existingSerials.has(sn.trim())),
    [queuedSerials, existingSerials],
  );

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="max-w-lg gap-0 overflow-hidden p-0 sm:max-w-md"
        showCloseButton={false}
      >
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
              onClick={() => handleDialogOpenChange(false)}
              aria-label="Close scanner"
              className="text-slate-500"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </DialogHeader>

        {/* Camera Viewport */}
        <div className="relative bg-slate-950">
          <div
            id={SCANNER_REGION_ID}
            className="min-h-[270px] w-full overflow-hidden [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
          />

          {cameraState === "starting" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-xs text-slate-200">
              <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
              <span>Starting camera…</span>
            </div>
          ) : null}

          {cameraState === "error" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950 p-6 text-center text-xs text-slate-200">
              <AlertCircle className="h-6 w-6 text-rose-400" />
              <p className="max-w-xs leading-relaxed">
                {cameraError ?? "Camera unavailable."}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1 h-8 border-slate-700 bg-slate-900 text-xs text-white hover:bg-slate-800 hover:text-white"
                onClick={() => handleDialogOpenChange(false)}
              >
                Close & Type Manually
              </Button>
            </div>
          ) : null}

          {cameraState === "ready" && pendingCode === null ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                <Camera className="h-3 w-3 text-sky-400" />
                Point camera at barcode
              </span>
            </div>
          ) : null}

          {/* Confirm Pop-up Overlay (keeps camera stream live underneath) */}
          {pendingCode !== null ? (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]">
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
              No items queued yet. Scan barcodes to group them into one Stock In.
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
