// Server-only KID OAuth helpers: never import from Client Components.
import {
  KIDAuthError,
  KIDOAuthClient,
  KIDOAuthServer,
  type TokenResponse,
  type UserInfoOIDCResponse,
} from "@kid-oauth/sdk/server";
import { StaffRole } from "@/generated/prisma/client";
import { CLIENT_ID, KID_URL, REDIRECT_URI } from "@/lib/kid-config";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";
import { notifyTelegramEvent } from "@/lib/telegram-events";

const SECURE = REDIRECT_URI.startsWith("https:");
const PREFIX = SECURE ? "__Host-" : "";

export const ACCESS_COOKIE = `${PREFIX}kid_access`;
export const REFRESH_COOKIE = `${PREFIX}kid_refresh`;
export const EXPIRES_AT_COOKIE = `${PREFIX}kid_exp`;

type CookieOptions = {
  httpOnly: boolean;
  sameSite: "lax";
  secure: boolean;
  path: string;
};

export type CookieJar = {
  get(name: string): { value: string } | undefined;
  set(
    name: string,
    value: string,
    options: CookieOptions & { maxAge: number },
  ): unknown;
  delete(options: CookieOptions & { name: string }): unknown;
};

const COOKIE: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: SECURE,
  path: "/",
};

let server: KIDOAuthServer | undefined;

export function isKidConfigured(): boolean {
  return Boolean(CLIENT_ID && process.env.KID_CLIENT_SECRET?.trim());
}

/**
 * Server-only OAuth client holding the project client secret.
 */
export function kidServer(): KIDOAuthServer {
  const clientSecret = process.env.KID_CLIENT_SECRET?.trim();
  if (!CLIENT_ID) {
    throw new Error("KID_CLIENT_ID is not set.");
  }
  if (!clientSecret) {
    throw new Error(
      "KID_CLIENT_SECRET is not set. Add it to your server environment.",
    );
  }
  server ??= new KIDOAuthServer({
    baseUrl: KID_URL,
    clientId: CLIENT_ID,
    clientSecret,
    redirectUri: REDIRECT_URI,
  });
  return server;
}

/**
 * Builds the hosted sign-in URL (PKCE S256 + state) and verifies callbacks.
 * Ephemeral state and code_verifier live in httpOnly cookies for 20 minutes.
 */
export function kidSignIn(jar: CookieJar): KIDOAuthClient {
  return new KIDOAuthClient({
    baseUrl: KID_URL,
    clientId: CLIENT_ID,
    redirectUri: REDIRECT_URI,
    storage: {
      get: (key) => jar.get(PREFIX + key)?.value,
      set: (key, value) =>
        void jar.set(PREFIX + key, value, { ...COOKIE, maxAge: 20 * 60 }),
      delete: (key) => void jar.delete({ ...COOKIE, name: PREFIX + key }),
    },
  });
}

function resolveExpiresInSeconds(expiresIn: number | undefined): number {
  return typeof expiresIn === "number" &&
    Number.isFinite(expiresIn) &&
    expiresIn > 0
    ? Math.floor(expiresIn)
    : 3600;
}

export function computeExpiresAtEpoch(expiresIn: number | undefined): number {
  return Math.floor(Date.now() / 1000) + resolveExpiresInSeconds(expiresIn);
}

function parseJwtExp(token: string | undefined): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const json = atob(padded);
    const payload = JSON.parse(json) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp
      : null;
  } catch {
    return null;
  }
}

/**
 * Returns true if the current access token is missing or within `leewaySeconds` of expiry.
 */
export function isAccessTokenExpiring(params: {
  accessToken?: string;
  expiresAtRaw?: string;
  leewaySeconds?: number;
}): boolean {
  if (!params.accessToken) return true;
  const leeway = params.leewaySeconds ?? 60;
  const nowSec = Math.floor(Date.now() / 1000);

  const expFromCookie = params.expiresAtRaw ? Number(params.expiresAtRaw) : NaN;
  if (Number.isFinite(expFromCookie) && expFromCookie > 0) {
    return nowSec >= expFromCookie - leeway;
  }

  const jwtExp = parseJwtExp(params.accessToken);
  if (jwtExp !== null) {
    return nowSec >= jwtExp - leeway;
  }

  return false;
}

export function writeSession(
  jar: Pick<CookieJar, "set">,
  tokens: TokenResponse,
): void {
  const expiresIn = resolveExpiresInSeconds(tokens.expires_in);
  const accessMaxAge = Math.max(expiresIn - 30, 1);

  jar.set(ACCESS_COOKIE, tokens.access_token, {
    ...COOKIE,
    maxAge: accessMaxAge,
  });
  jar.set(EXPIRES_AT_COOKIE, String(computeExpiresAtEpoch(expiresIn)), {
    ...COOKIE,
    maxAge: accessMaxAge,
  });
  if (tokens.refresh_token) {
    jar.set(REFRESH_COOKIE, tokens.refresh_token, {
      ...COOKIE,
      maxAge: tokens.refresh_token_expires_in ?? 30 * 24 * 60 * 60,
    });
  }
}

export function clearSession(jar: Pick<CookieJar, "delete">): void {
  jar.delete({ ...COOKIE, name: ACCESS_COOKIE });
  jar.delete({ ...COOKIE, name: REFRESH_COOKIE });
  jar.delete({ ...COOKIE, name: EXPIRES_AT_COOKIE });
}

export function sessionEnded(err: unknown): boolean {
  return (
    err instanceof KIDAuthError &&
    [400, 401, 403].includes(err.statusCode ?? 0)
  );
}

const refreshing = new Map<string, Promise<TokenResponse>>();

/**
 * KID rotates the refresh token on every refresh; concurrent requests share one call.
 * Transient errors evict immediately so subsequent retries are not poisoned.
 */
export function refreshSession(refreshToken: string): Promise<TokenResponse> {
  let pending = refreshing.get(refreshToken);
  if (!pending) {
    pending = kidServer()
      .refreshToken({ refreshToken })
      .then((tokens) => {
        setTimeout(() => refreshing.delete(refreshToken), 10_000);
        return tokens;
      })
      .catch((err) => {
        refreshing.delete(refreshToken);
        throw err;
      });
    refreshing.set(refreshToken, pending);
  }
  return pending;
}

export function resolveDisplayName(claims: UserInfoOIDCResponse): string {
  return (
    claims.name?.trim() ||
    claims.preferred_username?.trim() ||
    (claims.telegram_username ? `@${claims.telegram_username}` : null) ||
    claims.email?.trim() ||
    (claims.kid ? `KID ${claims.kid}` : "Staff User")
  );
}

/**
 * Reassigns records from merged closed accounts and resolves StaffUser strictly by sub.
 */
export async function syncStaffFromKidClaims(
  claims: UserInfoOIDCResponse,
): Promise<{ role: StaffRole; active: boolean } | null> {
  if (!isDatabaseConfigured() || !claims.sub) return null;

  const displayName = resolveDisplayName(claims);
  const email = claims.email?.trim().toLowerCase() || null;
  const kidNumber = claims.kid ?? null;
  let newPendingUser: { name: string; role: StaffRole } | null = null;

  const synced = await prisma.$transaction(async (tx) => {
    for (const merged of claims.merged_from ?? []) {
      if (!merged?.sub || merged.sub === claims.sub) continue;

      const closed = await tx.staffUser.findUnique({
        where: { kidSub: merged.sub },
      });
      if (!closed) continue;

      const survivor = await tx.staffUser.findUnique({
        where: { kidSub: claims.sub },
      });

      if (!survivor) {
        await tx.staffUser.update({
          where: { id: closed.id },
          data: {
            kidSub: claims.sub,
            kidNumber,
            name: displayName,
          },
        });
      } else if (survivor.id !== closed.id) {
        await Promise.all([
          tx.stockMovement.updateMany({
            where: { performedById: closed.id },
            data: { performedById: survivor.id },
          }),
          tx.deployment.updateMany({
            where: { createdById: closed.id },
            data: { createdById: survivor.id },
          }),
          tx.serviceTicket.updateMany({
            where: { createdById: closed.id },
            data: { createdById: survivor.id },
          }),
          tx.serviceTicket.updateMany({
            where: { technicianId: closed.id },
            data: { technicianId: survivor.id },
          }),
          tx.auditLog.updateMany({
            where: { performedById: closed.id },
            data: { performedById: survivor.id },
          }),
          tx.purchaseOrder.updateMany({
            where: { createdById: closed.id },
            data: { createdById: survivor.id },
          }),
          tx.stocktakeSession.updateMany({
            where: { createdById: closed.id },
            data: { createdById: survivor.id },
          }),
        ]);
        await tx.staffUser.delete({ where: { id: closed.id } });
      }
    }

    const existingBySub = await tx.staffUser.findUnique({
      where: { kidSub: claims.sub },
    });

    if (existingBySub) {
      if (!existingBySub.active) {
        throw new Error("ACCOUNT_INACTIVE");
      }

      const emailTaken =
        email && email !== existingBySub.email
          ? await tx.staffUser.findUnique({
              where: { email },
              select: { id: true },
            })
          : null;

      await tx.staffUser.update({
        where: { id: existingBySub.id },
        data: {
          ...(!existingBySub.name?.trim() ? { name: displayName } : {}),
          kidNumber,
          ...(!existingBySub.avatarUrl && claims.picture
            ? { avatarUrl: claims.picture }
            : {}),
          ...(email && email !== existingBySub.email && !emailTaken
            ? { email }
            : {}),
        },
      });
      return { role: existingBySub.role, active: existingBySub.active };
    }

    // One-time bind if an unlinked seeded/invited staff record shares this email.
    if (email) {
      const invitedByEmail = await tx.staffUser.findFirst({
        where: { email, kidSub: null },
      });
      if (invitedByEmail) {
        if (!invitedByEmail.active) {
          throw new Error("ACCOUNT_INACTIVE");
        }
        await tx.staffUser.update({
          where: { id: invitedByEmail.id },
          data: {
            kidSub: claims.sub,
            kidNumber,
            ...(!invitedByEmail.name?.trim() ? { name: displayName } : {}),
            ...(!invitedByEmail.avatarUrl && claims.picture
              ? { avatarUrl: claims.picture }
              : {}),
          },
        });
        return { role: invitedByEmail.role, active: invitedByEmail.active };
      }
    }

    const totalStaff = await tx.staffUser.count();
    const emailConflict = email
      ? await tx.staffUser.findUnique({ where: { email }, select: { id: true } })
      : null;

    const createdRole = totalStaff === 0 ? StaffRole.ADMIN : StaffRole.USER;
    await tx.staffUser.create({
      data: {
        kidSub: claims.sub,
        kidNumber,
        email: emailConflict ? null : email,
        name: displayName,
        avatarUrl: claims.picture ?? null,
        role: createdRole,
        active: true,
      },
    });
    newPendingUser = { name: displayName, role: createdRole };
    return { role: createdRole, active: true };
  });

  if (newPendingUser) {
    const info = newPendingUser as { name: string; role: StaffRole };
    notifyTelegramEvent({
      category: "Auth",
      action:
        info.role === StaffRole.USER
          ? "New User Pending Approval"
          : "Initial Admin Registered",
      summary:
        info.role === StaffRole.USER
          ? `${info.name} signed in and needs a role to enter`
          : `${info.name} joined as the first Admin`,
      details: [email ? `Email: ${email}` : null],
      path: "/settings/team",
    });
  }

  return synced;
}
