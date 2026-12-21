// Server-only KOOMPI Cloud Object Storage client (never expose KOOMPI_STORAGE_API_KEY to browsers).

export const ALLOWED_STORAGE_FOLDERS = [
  "deliveries",
  "service-intake",
  "service-return",
  "avatars",
  "general",
] as const;

export type StorageFolder = (typeof ALLOWED_STORAGE_FOLDERS)[number];
export type StorageVisibility = "public" | "private";

const DEFAULT_STORAGE_URL = "https://api.koompi.cloud";
const OBJECT_ID_PATTERN = /^[A-Za-z0-9_-]{4,128}$/;

interface StorageApiEnvelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

export interface UploadTokenData {
  uploadUrl: string;
  objectId: string;
  key?: string;
  expiresIn?: number;
  status?: string;
}

export interface ObjectUrlData {
  url: string;
  expiresIn?: number;
  contentType?: string;
  filename?: string;
}

export interface KoompiUploadResult {
  objectId: string;
  key: string | null;
  visibility: StorageVisibility;
  url: string;
}

export function getKoompiStorageBaseUrl(): string {
  const raw = process.env.KOOMPI_STORAGE_URL?.trim() || DEFAULT_STORAGE_URL;
  return raw.replace(/\/+$/, "");
}

export function getKoompiStorageApiKey(): string {
  return process.env.KOOMPI_STORAGE_API_KEY?.trim() || "";
}

export function isKoompiStorageConfigured(): boolean {
  return Boolean(getKoompiStorageApiKey());
}

export function getConfiguredStorageVisibility(): StorageVisibility {
  return process.env.KOOMPI_STORAGE_VISIBILITY?.trim().toLowerCase() ===
    "public"
    ? "public"
    : "private";
}

export function isValidStorageObjectId(objectId: string): boolean {
  return OBJECT_ID_PATTERN.test(objectId);
}

export function buildStorageVirtualPath(folder: StorageFolder): string {
  const prefix = process.env.KOOMPI_STORAGE_PATH_PREFIX?.trim().replace(
    /^\/+|\/+$/g,
    "",
  );
  return prefix ? `${prefix}/${folder}` : `koompi-stock/${folder}`;
}

async function parseStorageJson<T>(res: Response, step: string): Promise<T> {
  const payload = (await res.json().catch(() => null)) as
    | StorageApiEnvelope<T>
    | null;
  if (!res.ok || !payload?.success || !payload.data) {
    const detail =
      payload?.message || `${step} failed with status ${res.status}`;
    throw new Error(detail);
  }
  return payload.data;
}

export async function getKoompiObjectAccessUrl(
  objectId: string,
  expiresIn = 600,
): Promise<ObjectUrlData> {
  if (!isValidStorageObjectId(objectId)) {
    throw new Error("Invalid storage object ID");
  }
  const apiKey = getKoompiStorageApiKey();
  if (!apiKey) {
    throw new Error("KOOMPI_STORAGE_API_KEY is not configured");
  }

  const baseUrl = getKoompiStorageBaseUrl();
  const res = await fetch(
    `${baseUrl}/api/storage/objects/${encodeURIComponent(objectId)}/url?expiresIn=${encodeURIComponent(String(expiresIn))}`,
    {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
      },
      cache: "no-store",
    },
  );
  return parseStorageJson<ObjectUrlData>(res, "Storage access URL");
}

/**
 * Executes the full 3-step KOOMPI Cloud Object Storage upload:
 * 1) POST /api/storage/upload-token
 * 2) PUT binary to pre-signed R2 uploadUrl
 * 3) POST /api/storage/complete
 */
export async function uploadImageToKoompiStorage(params: {
  bytes: Uint8Array;
  filename: string;
  contentType: string;
  folder: StorageFolder;
  visibility?: StorageVisibility;
  metadata?: Record<string, string>;
}): Promise<KoompiUploadResult> {
  const apiKey = getKoompiStorageApiKey();
  if (!apiKey) {
    throw new Error("KOOMPI_STORAGE_API_KEY is not configured");
  }

  const baseUrl = getKoompiStorageBaseUrl();
  const visibility = params.visibility ?? getConfiguredStorageVisibility();
  const virtualPath = buildStorageVirtualPath(params.folder);

  // Step A: Request pre-signed upload URL
  const tokenRes = await fetch(`${baseUrl}/api/storage/upload-token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      filename: params.filename,
      contentType: params.contentType,
      size: params.bytes.byteLength,
      visibility,
      path: virtualPath,
      conflictResolution: "rename",
      ...(params.metadata ? { metadata: params.metadata } : {}),
    }),
    cache: "no-store",
  });

  const tokenData = await parseStorageJson<UploadTokenData>(
    tokenRes,
    "Upload token",
  );
  if (!tokenData.uploadUrl || !tokenData.objectId) {
    throw new Error("Upload token response missing uploadUrl or objectId");
  }

  // Step B: Upload binary directly to pre-signed R2 URL
  const putRes = await fetch(tokenData.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": params.contentType,
      "Cache-Control":
        visibility === "public"
          ? "public, max-age=31536000"
          : "private, max-age=3600",
    },
    body: new Blob([Uint8Array.from(params.bytes)], {
      type: params.contentType,
    }),
    cache: "no-store",
  });

  if (!putRes.ok) {
    throw new Error(`Object storage binary PUT failed (${putRes.status})`);
  }

  // Step C: Confirm upload so object is not auto-deleted after 1 hour
  const completeRes = await fetch(`${baseUrl}/api/storage/complete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({ objectId: tokenData.objectId }),
    cache: "no-store",
  });

  if (!completeRes.ok) {
    const errPayload = (await completeRes.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(
      errPayload?.message ||
        `Upload confirmation failed (${completeRes.status})`,
    );
  }

  let resolvedUrl = `/api/storage/file/${tokenData.objectId}`;
  if (visibility === "public") {
    const access = await getKoompiObjectAccessUrl(tokenData.objectId).catch(
      () => null,
    );
    if (access?.url) {
      resolvedUrl = access.url;
    }
  }

  return {
    objectId: tokenData.objectId,
    key: tokenData.key ?? null,
    visibility,
    url: resolvedUrl,
  };
}
