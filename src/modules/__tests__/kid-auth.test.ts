import { beforeEach, describe, expect, it, vi } from "vitest";
import { KIDStateError } from "@kid-oauth/sdk/server";
import { StaffRole } from "@/generated/prisma/client";

const mocks = vi.hoisted(() => ({
  tx: {
    staffUser: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    stockMovement: { updateMany: vi.fn() },
    deployment: { updateMany: vi.fn() },
    serviceTicket: { updateMany: vi.fn() },
    auditLog: { updateMany: vi.fn() },
    purchaseOrder: { updateMany: vi.fn() },
    stocktakeSession: { updateMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({
  isDatabaseConfigured: () => true,
  prisma: {
    $transaction: async (fn: (tx: typeof mocks.tx) => Promise<unknown>) =>
      fn(mocks.tx),
  },
}));

vi.mock("@/lib/kid-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/kid-config")>();
  return {
    ...actual,
    KID_URL: "https://api.kid.koompi.org",
    CLIENT_ID: "pk_a9ff28cf-83a1-4593-b5d4-72f2ea26111a",
    REDIRECT_URI: "http://localhost:3000/auth/callback",
  };
});

import { normalizeRedirectUri } from "@/lib/kid-config";
import {
  ACCESS_COOKIE,
  EXPIRES_AT_COOKIE,
  REFRESH_COOKIE,
  clearSession,
  isAccessTokenExpiring,
  kidServer,
  kidSignIn,
  refreshSession,
  syncStaffFromKidClaims,
  writeSession,
  type CookieJar,
} from "@/lib/kid";

function makeMemoryJar(): CookieJar {
  const store = new Map<string, string>();
  return {
    get: (name) => {
      const value = store.get(name);
      return value !== undefined ? { value } : undefined;
    },
    set: (name, value) => {
      store.set(name, value);
    },
    delete: ({ name }) => {
      store.delete(name);
    },
  };
}

describe("KID OAuth & sub sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes localhost redirect URI without scheme to http://", () => {
    expect(normalizeRedirectUri("localhost:3000/api/auth/callback")).toBe(
      "http://localhost:3000/api/auth/callback",
    );
    expect(
      normalizeRedirectUri("http://localhost:3000/api/auth/callback"),
    ).toBe("http://localhost:3000/api/auth/callback");
    expect(
      normalizeRedirectUri("https://inventory.koompi.cloud/auth/callback"),
    ).toBe("https://inventory.koompi.cloud/auth/callback");
  });

  it("sends PKCE S256 and rejects tampered callback state with KIDStateError", async () => {
    const jar = makeMemoryJar();
    const client = kidSignIn(jar);
    const loginUrl = new URL(await client.getLoginUrl());

    expect(loginUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(loginUrl.searchParams.get("code_challenge")).toBeTruthy();
    const state = loginUrl.searchParams.get("state");
    expect(state).toBeTruthy();

    await expect(
      client.extractCallback(
        `http://localhost:3000/auth/callback?code=abc123&state=wrong_state`,
      ),
    ).rejects.toBeInstanceOf(KIDStateError);

    const extracted = await client.extractCallback(
      `http://localhost:3000/auth/callback?code=abc123&state=${encodeURIComponent(state!)}`,
    );
    expect(extracted.code).toBe("abc123");
    expect(extracted.codeVerifier).toBeTruthy();
  });

  it("stores and updates StaffUser keyed by sub and migrates merged_from records", async () => {
    mocks.tx.staffUser.findUnique
      .mockResolvedValueOnce({ id: "old_staff", kidSub: "sub_old", active: true })
      .mockResolvedValueOnce({ id: "new_staff", kidSub: "sub_new", active: true })
      .mockResolvedValueOnce({
        id: "new_staff",
        kidSub: "sub_new",
        email: "new@example.com",
        active: true,
      });

    await syncStaffFromKidClaims({
      sub: "sub_new",
      kid: "000001234",
      name: "Survivor Name",
      email: "new@example.com",
      merged_from: [{ sub: "sub_old", kid: "000000001" }],
    });

    expect(mocks.tx.stockMovement.updateMany).toHaveBeenCalledWith({
      where: { performedById: "old_staff" },
      data: { performedById: "new_staff" },
    });
    expect(mocks.tx.deployment.updateMany).toHaveBeenCalledWith({
      where: { createdById: "old_staff" },
      data: { createdById: "new_staff" },
    });
    expect(mocks.tx.staffUser.delete).toHaveBeenCalledWith({
      where: { id: "old_staff" },
    });
    expect(mocks.tx.staffUser.update).toHaveBeenCalledWith({
      where: { id: "new_staff" },
      data: {
        name: "Survivor Name",
        kidNumber: "000001234",
      },
    });
  });

  it("creates a StaffUser by sub when no email is returned (e.g. Telegram)", async () => {
    mocks.tx.staffUser.findUnique.mockResolvedValue(null);
    mocks.tx.staffUser.count.mockResolvedValue(0);

    await syncStaffFromKidClaims({
      sub: "sub_tg_only",
      kid: "000009999",
      telegram_username: "chheng_tg",
    });

    expect(mocks.tx.staffUser.create).toHaveBeenCalledWith({
      data: {
        kidSub: "sub_tg_only",
        kidNumber: "000009999",
        email: null,
        name: "@chheng_tg",
        avatarUrl: null,
        role: StaffRole.ADMIN,
        active: true,
      },
    });
  });

  it("assigns USER role to subsequent new accounts until an admin promotes them", async () => {
    mocks.tx.staffUser.findUnique.mockResolvedValue(null);
    mocks.tx.staffUser.findFirst.mockResolvedValue(null);
    mocks.tx.staffUser.count.mockResolvedValue(1);

    const result = await syncStaffFromKidClaims({
      sub: "sub_new_user",
      kid: "000008888",
      name: "New Sign In",
      email: "newuser@example.com",
    });

    expect(result).toEqual({ role: StaffRole.USER, active: true });
    expect(mocks.tx.staffUser.create).toHaveBeenCalledWith({
      data: {
        kidSub: "sub_new_user",
        kidNumber: "000008888",
        email: "newuser@example.com",
        name: "New Sign In",
        avatarUrl: null,
        role: StaffRole.USER,
        active: true,
      },
    });
  });

  it("preserves custom renamed name and avatarUrl on subsequent sign-in", async () => {
    mocks.tx.staffUser.findUnique.mockResolvedValue({
      id: "staff_renamed",
      kidSub: "sub_renamed",
      name: "Sivchheng (Local)",
      avatarUrl: "data:image/jpeg;base64,abc",
      email: "siv@example.com",
      active: true,
      role: StaffRole.ADMIN,
    });

    await syncStaffFromKidClaims({
      sub: "sub_renamed",
      kid: "000001111",
      name: "Remote Name",
      picture: "https://cdn.example.com/remote.png",
      email: "siv@example.com",
    });

    expect(mocks.tx.staffUser.update).toHaveBeenCalledWith({
      where: { id: "staff_renamed" },
      data: {
        kidNumber: "000001111",
      },
    });
  });

  it("rejects deactivated StaffUser accounts matched by sub", async () => {
    mocks.tx.staffUser.findUnique.mockResolvedValue({
      id: "staff_disabled",
      kidSub: "sub_disabled",
      email: null,
      active: false,
    });

    await expect(
      syncStaffFromKidClaims({
        sub: "sub_disabled",
        name: "Disabled User",
      }),
    ).rejects.toThrow("ACCOUNT_INACTIVE");
  });

  it("writes and clears access, expiry, and refresh cookies cleanly", () => {
    const jar = makeMemoryJar();
    writeSession(jar, {
      access_token: "acc_1",
      refresh_token: "ref_1",
      token_type: "Bearer",
      expires_in: 3600,
    });

    expect(jar.get(ACCESS_COOKIE)?.value).toBe("acc_1");
    expect(jar.get(REFRESH_COOKIE)?.value).toBe("ref_1");
    expect(Number(jar.get(EXPIRES_AT_COOKIE)?.value)).toBeGreaterThan(
      Math.floor(Date.now() / 1000),
    );

    clearSession(jar);
    expect(jar.get(ACCESS_COOKIE)).toBeUndefined();
    expect(jar.get(REFRESH_COOKIE)).toBeUndefined();
    expect(jar.get(EXPIRES_AT_COOKIE)).toBeUndefined();
  });

  it("detects expiring access tokens via expiry cookie or JWT exp", () => {
    const nowSec = Math.floor(Date.now() / 1000);
    expect(isAccessTokenExpiring({ accessToken: undefined })).toBe(true);

    expect(
      isAccessTokenExpiring({
        accessToken: "opaque_tok",
        expiresAtRaw: String(nowSec + 300),
        leewaySeconds: 60,
      }),
    ).toBe(false);

    expect(
      isAccessTokenExpiring({
        accessToken: "opaque_tok",
        expiresAtRaw: String(nowSec + 30),
        leewaySeconds: 60,
      }),
    ).toBe(true);

    const makeJwt = (exp: number) => {
      const header = Buffer.from(JSON.stringify({ alg: "RS256" })).toString(
        "base64url",
      );
      const payload = Buffer.from(JSON.stringify({ sub: "u1", exp })).toString(
        "base64url",
      );
      return `${header}.${payload}.sig`;
    };

    expect(
      isAccessTokenExpiring({
        accessToken: makeJwt(nowSec + 500),
        leewaySeconds: 60,
      }),
    ).toBe(false);

    expect(
      isAccessTokenExpiring({
        accessToken: makeJwt(nowSec + 20),
        leewaySeconds: 60,
      }),
    ).toBe(true);
  });

  it("deduplicates concurrent refresh calls and evicts transient failures", async () => {
    process.env.KID_CLIENT_SECRET = "test_secret";
    const srv = kidServer();
    const spy = vi.spyOn(srv, "refreshToken");

    spy
      .mockRejectedValueOnce(new Error("Temporary network error"))
      .mockResolvedValue({
        access_token: "acc_new",
        refresh_token: "ref_new",
        token_type: "Bearer",
        expires_in: 3600,
      });

    await expect(refreshSession("ref_retry")).rejects.toThrow(
      "Temporary network error",
    );

    const [r1, r2] = await Promise.all([
      refreshSession("ref_retry"),
      refreshSession("ref_retry"),
    ]);

    expect(r1.access_token).toBe("acc_new");
    expect(r2.access_token).toBe("acc_new");
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
