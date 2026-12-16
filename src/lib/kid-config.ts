// Public KID OAuth configuration (never read or export KID_CLIENT_SECRET here).
export function normalizeRedirectUri(raw?: string): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return "http://localhost:3000/auth/callback";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export const KID_URL =
  process.env.NEXT_PUBLIC_KID_URL ||
  process.env.KID_BASE_URL ||
  "https://api.kid.koompi.org";

export const CLIENT_ID =
  process.env.NEXT_PUBLIC_KID_CLIENT_ID ||
  process.env.KID_CLIENT_ID ||
  "";

export const REDIRECT_URI = normalizeRedirectUri(
  process.env.NEXT_PUBLIC_KID_REDIRECT_URI || process.env.KID_REDIRECT_URI,
);
