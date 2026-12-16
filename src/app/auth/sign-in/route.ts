import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { kidSignIn } from "@/lib/kid";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const next = searchParams.get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const url = await kidSignIn(await cookies()).getLoginUrl({
    appState: safeNext,
  });
  redirect(url);
}
