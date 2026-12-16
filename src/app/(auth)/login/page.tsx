import Image from "next/image";
import { redirect } from "next/navigation";
import { UnauthorizedRoleDialog } from "@/components/auth/unauthorized-role-dialog";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentStaff, isDevAuthBypassEnabled } from "@/lib/auth";
import { cn } from "@/lib/utils";
import logo from "../../../../public/koompi-stock-logo.png";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const current = await getCurrentStaff();
  if (current && !current.isDevBypass) {
    redirect(safeNext);
  }

  const devBypass = isDevAuthBypassEnabled();
  const signInHref =
    safeNext !== "/"
      ? `/auth/sign-in?next=${encodeURIComponent(safeNext)}`
      : "/auth/sign-in";
  const dialogError =
    error === "role_unassigned" || error === "account_inactive"
      ? error
      : undefined;

  return (
    <div className="ui-canvas relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <UnauthorizedRoleDialog key={dialogError ?? "none"} error={dialogError} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,var(--color-sky-100),transparent)]"
      />
      <div className="clay-surface relative w-full max-w-[380px] rounded-3xl border border-white/85 p-7">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src={logo}
            alt="KOOMPI"
            className="mb-3 h-10 w-10 object-contain"
            priority
          />
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">
            Welcome back
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Sign in to KOOMPI Stock &amp; Service
          </p>
        </div>

        <div className="space-y-4">
          {error === "sign_in_failed" ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              Sign-in didn&apos;t finish. Try again.
            </p>
          ) : null}

          {devBypass ? (
            <a
              href={safeNext}
              className={cn(
                buttonVariants({ size: "default" }),
                "h-10 w-full text-[13px]",
              )}
            >
              Continue (Dev Mode)
            </a>
          ) : (
            /* Plain <a> rather than <Link>: /auth/sign-in redirects externally to the hosted sign-in page. */
            <a
              href={signInHref}
              className={cn(
                buttonVariants({ size: "default" }),
                "h-10 w-full text-[13px]",
              )}
            >
              Sign in
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
