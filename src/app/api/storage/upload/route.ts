import { NextResponse } from "next/server";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import { getCurrentStaff } from "@/lib/auth";
import {
  ALLOWED_STORAGE_FOLDERS,
  isKoompiStorageConfigured,
  uploadImageToKoompiStorage,
  type StorageFolder,
} from "@/lib/koompi-storage";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function normalizeFolder(raw: FormDataEntryValue | null): StorageFolder {
  if (typeof raw === "string") {
    const match = ALLOWED_STORAGE_FOLDERS.find((f) => f === raw);
    if (match) return match;
  }
  return "general";
}

function sanitizeFilename(rawName: string | undefined, mimeType: string): string {
  const base = (rawName || "photo")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : mimeType === "image/gif"
          ? "gif"
          : "jpg";
  if (!base) return `photo-${Date.now()}.${ext}`;
  return /\.[a-z0-9]+$/i.test(base) ? base : `${base}.${ext}`;
}

export async function POST(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isKoompiStorageConfigured()) {
    return NextResponse.json({ ok: true, configured: false });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Image file is required" },
        { status: 400 },
      );
    }

    const contentType = file.type.toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WebP, or GIF images are allowed" },
        { status: 400 },
      );
    }

    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Image file must be under 5 MB" },
        { status: 400 },
      );
    }

    const folder = normalizeFolder(formData.get("folder"));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploaded = await uploadImageToKoompiStorage({
      bytes,
      filename: sanitizeFilename(file.name, contentType),
      contentType,
      folder,
      metadata: {
        uploadedBy: staff.id,
        folder,
      },
    });

    return NextResponse.json({
      ok: true,
      configured: true,
      url: uploaded.url,
      objectId: uploaded.objectId,
      key: uploaded.key,
      visibility: uploaded.visibility,
    });
  } catch (err) {
    console.error(
      "KOOMPI storage upload failed:",
      err instanceof Error ? err.message : "unknown_error",
    );
    return NextResponse.json(
      {
        error: toFriendlyErrorMessage(
          err,
          "Could not upload photo right now. Please try again."
        ),
      },
      { status: 502 },
    );
  }
}
