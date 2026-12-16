import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { StaffRole } from "@/generated/prisma/client";
import {
  clearSession,
  kidServer,
  kidSignIn,
  syncStaffFromKidClaims,
  writeSession,
} from "@/lib/kid";

export async function handleKidCallback(request: Request): Promise<never> {
  const jar = await cookies();
  let target = "/";

  try {
    // Checks state before any token request; throws KIDStateError on mismatch.
    const { code, codeVerifier, appState } = await kidSignIn(
      jar,
    ).extractCallback(request.url);

    const tokens = await kidServer().exchangeCode({ code, codeVerifier });
    const claims =
      tokens.user ?? (await kidServer().getUserInfo(tokens.access_token));

    if (!claims?.sub) {
      throw new Error("Missing sub claim in user profile");
    }

    const synced = await syncStaffFromKidClaims(claims);

    if (synced?.role === StaffRole.USER) {
      if (tokens.refresh_token) {
        await kidServer()
          .revokeToken({ token: tokens.refresh_token })
          .catch(() => undefined);
      }
      clearSession(jar);
      target = "/login?error=role_unassigned";
    } else {
      writeSession(jar, tokens);
      if (appState && appState.startsWith("/") && !appState.startsWith("//")) {
        target = appState;
      }
    }
  } catch (err) {
    clearSession(jar);
    if (err instanceof Error && err.message === "ACCOUNT_INACTIVE") {
      target = "/login?error=account_inactive";
    } else {
      console.error(
        "Sign-in failed:",
        err instanceof Error ? err.message : "unknown_error",
      );
      target = "/login?error=sign_in_failed";
    }
  }

  redirect(target);
}
