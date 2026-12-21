const STORAGE_PROXY_PATTERN = /^\/api\/storage\/file\/[A-Za-z0-9_-]{4,128}$/;

/** Validates stored image references across schemas (bucket proxy path, HTTPS/HTTP URL, or legacy data URL). */
export function isValidStoredImageValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:image/")) return true;
  if (STORAGE_PROXY_PATTERN.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function extractStorageObjectId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!STORAGE_PROXY_PATTERN.test(trimmed)) return null;
  return trimmed.slice("/api/storage/file/".length);
}
