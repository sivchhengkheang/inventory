import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ACCESS_COOKIE,
  EXPIRES_AT_COOKIE,
  REFRESH_COOKIE,
  clearSession,
  computeExpiresAtEpoch,
  isAccessTokenExpiring,
  isKidConfigured,
  refreshSession,
  sessionEnded,
  writeSession,
} from "@/lib/kid";

export const dynamic = "force-dynamic";

/**
 * Proactively refreshes an expiring or expired KID access token using the
 * httpOnly refresh cookie so long-lived tabs stay signed in seamlessly.
 */
export async function POST() {
  if (!isKidConfigured()) {
    return NextResponse.json({ ok: true, bypass: true });
  }

  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  const expRaw = jar.get(EXPIRES_AT_COOKIE)?.value;

  if (!refresh) {
    if (
      access &&
      !isAccessTokenExpiring({
        accessToken: access,
        expiresAtRaw: expRaw,
        leewaySeconds: 30,
      })
    ) {
      return NextResponse.json({ ok: true, refreshed: false });
    }
    return NextResponse.json(
      { ok: false, sessionEnded: true },
      { status: 401 },
    );
  }

  if (
    !isAccessTokenExpiring({
      accessToken: access,
      expiresAtRaw: expRaw,
      leewaySeconds: 120,
    })
  ) {
    const expiresAt = expRaw ? Number(expRaw) : null;
    return NextResponse.json({
      ok: true,
      refreshed: false,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    });
  }

  try {
    const tokens = await refreshSession(refresh);
    writeSession(jar, tokens);
    return NextResponse.json({
      ok: true,
      refreshed: true,
      expiresAt: computeExpiresAtEpoch(tokens.expires_in),
    });
  } catch (err) {
    if (sessionEnded(err)) {
      clearSession(jar);
      return NextResponse.json(
        { ok: false, sessionEnded: true },
        { status: 401 },
      );
    }
    return NextResponse.json(
      { ok: false, transient: true },
      { status: 503 },
    );
  }
}
