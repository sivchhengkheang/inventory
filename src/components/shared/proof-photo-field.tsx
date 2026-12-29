"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Camera, Download, Eye, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_DIMENSION = 1400;
const MAX_ENCODED_CHARS = 850_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read selected photo"));
      }
    };
    reader.onerror = () => reject(new Error("Could not read selected photo"));
    reader.readAsDataURL(file);
  });
}

/** Resizes and JPEG-compresses a device photo so it fits cleanly inside Server Action limits. */
export async function compressProofPhoto(file: File): Promise<string> {
  const looksLikeImage =
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
  if (!looksLikeImage) {
    throw new Error("Please select an image file (JPG, PNG, or WebP)");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("Selected photo must be under 15 MB");
  }

  if (typeof document === "undefined" || typeof Image === "undefined") {
    const raw = await readFileAsDataUrl(file);
    if (raw.length > MAX_ENCODED_CHARS) {
      throw new Error("Selected photo is too large");
    }
    return raw;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Unsupported image format"));
      el.src = objectUrl;
    });

    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1),
    );
    const width = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 600) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const raw = await readFileAsDataUrl(file);
      if (raw.length > MAX_ENCODED_CHARS) {
        throw new Error("Selected photo is too large");
      }
      return raw;
    }

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let encoded = canvas.toDataURL("image/jpeg", 0.82);
    if (encoded.length > 650_000) {
      encoded = canvas.toDataURL("image/jpeg", 0.65);
    }
    if (encoded.length > MAX_ENCODED_CHARS) {
      throw new Error("Photo is too large after compression; choose a smaller photo");
    }
    return encoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type ProofPhotoFolder =
  | "deliveries"
  | "service-intake"
  | "service-return"
  | "avatars"
  | "general";

/**
 * Compresses the photo client-side, uploads it to KOOMPI Cloud Object Storage
 * when configured, and falls back to the compressed data URL otherwise.
 */
export async function uploadOrCompressImage(
  file: File,
  folder: ProofPhotoFolder = "general",
): Promise<string> {
  const compressed = await compressProofPhoto(file);
  if (typeof fetch === "undefined") {
    return compressed;
  }

  const blob = await (await fetch(compressed)).blob();
  const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
  const formData = new FormData();
  formData.append(
    "file",
    new File([blob], `${baseName}.jpg`, { type: blob.type || "image/jpeg" }),
  );
  formData.append("folder", folder);

  const res = await fetch("/api/storage/upload", {
    method: "POST",
    body: formData,
  });

  const payload = (await res.json().catch(() => null)) as {
    configured?: boolean;
    url?: string;
    error?: string;
  } | null;

  if (!res.ok) {
    throw new Error(payload?.error || `Photo upload failed (${res.status})`);
  }

  if (payload?.configured && payload.url) {
    return payload.url;
  }

  return compressed;
}

function ProofPhotoLightbox({
  open,
  onOpenChange,
  src,
  title,
  subtitle,
  downloadName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  src: string;
  title: string;
  subtitle?: string | null;
  downloadName: string;
}) {
  const downloadHref = src.startsWith("/api/storage/file/")
    ? `${src}${src.includes("?") ? "&" : "?"}download=1`
    : src;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileFullScreen className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8 text-sm">
            <span>{title}</span>
            <a
              href={downloadHref}
              download={downloadName}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              Download
            </a>
          </DialogTitle>
          {subtitle ? (
            <p className="text-xs text-slate-500">{subtitle}</p>
          ) : null}
        </DialogHeader>
        <div className="flex max-h-[75vh] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={title}
            className="max-h-[70vh] w-auto rounded object-contain"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ProofPhotoUploadField({
  value,
  onChange,
  disabled,
  testId,
  folder = "general",
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  testId?: string;
  folder?: ProofPhotoFolder;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setProcessing(true);
    try {
      const storedUrl = await uploadOrCompressImage(file, folder);
      onChange(storedUrl);
    } catch (err) {
      toast.error(
        toFriendlyErrorMessage(err, "Could not process selected photo"),
      );
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        data-testid={testId ?? "proof-photo-input"}
        disabled={disabled || processing}
        onChange={handleFileChange}
        className="sr-only"
      />

      {value ? (
        <>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            title="Preview uploaded reference photo"
            className="group relative h-8 w-8 shrink-0 overflow-hidden rounded-md border border-slate-300 bg-slate-100"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={value}
              alt="Signed delivery proof"
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-slate-900/0 text-white opacity-0 transition group-hover:bg-slate-900/40 group-hover:opacity-100">
              <Eye className="h-3.5 w-3.5" />
            </span>
          </button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || processing}
            onClick={() => inputRef.current?.click()}
            className="h-8 bg-white px-2.5 text-xs"
          >
            {processing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-sky-600" />
            )}
            Change
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled || processing}
            aria-label="Remove reference photo"
            onClick={() => onChange(null)}
            className="h-8 w-8 px-0 text-slate-400 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </Button>

          <ProofPhotoLightbox
            open={previewOpen}
            onOpenChange={setPreviewOpen}
            src={value}
            title="Signed Delivery Reference Photo"
            subtitle="Captured proof before confirming delivery signature"
            downloadName="signed-delivery-proof.jpg"
          />
        </>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || processing}
          onClick={() => inputRef.current?.click()}
          className="h-8 bg-white px-2.5 text-xs"
        >
          {processing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Camera className="h-3.5 w-3.5 text-sky-600" />
          )}
          {processing ? "Loading..." : "Upload Photo"}
        </Button>
      )}
    </div>
  );
}

export function ProofPhotoViewerButton({
  src,
  deploymentNo,
  signedBy,
  compact = false,
}: {
  src: string;
  deploymentNo: string;
  signedBy?: string | null;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="View signed reference photo"
        className={
          compact
            ? "inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-100"
            : "inline-flex h-7 items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50"
        }
      >
        <Camera className={compact ? "h-2.5 w-2.5" : "h-3 w-3 text-emerald-600"} />
        {compact ? "Photo" : "View Photo"}
      </button>

      <ProofPhotoLightbox
        open={open}
        onOpenChange={setOpen}
        src={src}
        title={`Signed Delivery Photo · ${deploymentNo}`}
        subtitle={signedBy ? `Signed by ${signedBy}` : undefined}
        downloadName={`signed-${deploymentNo}.jpg`}
      />
    </>
  );
}
