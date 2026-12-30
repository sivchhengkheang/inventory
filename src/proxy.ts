import { NextResponse, type NextRequest } from "next/server";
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

const PUBLIC_PATHS = [
  "/login",
  "/auth/",
  "/api/auth/",
  "/api/health",
  "/api/alerts/digest",
  "/manifest.webmanifest",
  "/sw.js",
  "/offline",
];

function isPublicPath(pathname: string): boolean {
  return (
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    /\.(?:png|jpg|jpeg|svg|webp|ico|css|js)$/i.test(pathname)
  );
}

function unauthenticatedResponse(request: NextRequest, pathname: string) {
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const loginUrl = new URL("/login", request.url);
  const fullPath = `${pathname}${request.nextUrl.search}`;
  if (fullPath && fullPath !== "/") {
    loginUrl.searchParams.set("next", fullPath);
  }
  return NextResponse.redirect(loginUrl);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!isKidConfigured()) {
    if (process.env.DEV_AUTH_BYPASS === "true") {
      return NextResponse.next();
    }
    return unauthenticatedResponse(request, pathname);
  }

  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  const expCookie = request.cookies.get(EXPIRES_AT_COOKIE)?.value;

  if (!access && !refresh) {
    return unauthenticatedResponse(request, pathname);
  }

  const needsRefresh =
    Boolean(refresh) &&
    isAccessTokenExpiring({
      accessToken: access,
      expiresAtRaw: expCookie,
      leewaySeconds: 60,
    });

  if (!needsRefresh || !refresh) {
    return NextResponse.next();
  }

  try {
    const tokens = await refreshSession(refresh);
    // Pass renewed cookies to downstream Server Components, Server Actions, and API routes on this request.
    request.cookies.set(ACCESS_COOKIE, tokens.access_token);
    request.cookies.set(
      EXPIRES_AT_COOKIE,
      String(computeExpiresAtEpoch(tokens.expires_in)),
    );
    if (tokens.refresh_token) {
      request.cookies.set(REFRESH_COOKIE, tokens.refresh_token);
    }
    const response = NextResponse.next({
      request: { headers: request.headers },
    });
    writeSession(response.cookies, tokens);
    return response;
  } catch (err) {
    if (sessionEnded(err)) {
      const response = unauthenticatedResponse(request, pathname);
      clearSession(response.cookies);
      return response;
    }
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
