// Public KID OAuth configuration (never read or export KID_CLIENT_SECRET here).
// Server runtime env vars (KID_BASE_URL, KID_CLIENT_ID, KID_REDIRECT_URI) take precedence
// over NEXT_PUBLIC_KID_* so a single Docker image can be reconfigured per environment.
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
  process.env.KID_BASE_URL ||
  process.env.NEXT_PUBLIC_KID_URL ||
  "https://api.kid.koompi.org";

export const CLIENT_ID =
  process.env.KID_CLIENT_ID ||
  process.env.NEXT_PUBLIC_KID_CLIENT_ID ||
  "";

export const REDIRECT_URI = normalizeRedirectUri(
  process.env.KID_REDIRECT_URI || process.env.NEXT_PUBLIC_KID_REDIRECT_URI,
);
