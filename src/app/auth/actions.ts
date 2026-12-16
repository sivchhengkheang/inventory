"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  REFRESH_COOKIE,
  clearSession,
  isKidConfigured,
  kidServer,
} from "@/lib/kid";

export async function signOutAction() {
  const jar = await cookies();
  const refresh = jar.get(REFRESH_COOKIE)?.value;
  if (refresh && isKidConfigured()) {
    await kidServer()
      .revokeToken({ token: refresh })
      .catch(() => undefined);
  }
  clearSession(jar);
  redirect("/login");
}
