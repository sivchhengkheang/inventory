"use client";

import { useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import logo from "../../../public/koompi-stock-logo.png";
import {
  ChevronDown,
  ChevronRight,
  LogOut,
  Palette,
  Plus,
  ScanBarcode,
  Search,
} from "lucide-react";
import { signOutAction } from "@/app/auth/actions";
import { resolveHeaderContext } from "@/components/layout/nav-config";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { Button, buttonVariants } from "@/components/ui/button";
import { clearCameraPermissionStatus } from "@/lib/barcode-detector";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SessionStaff } from "@/lib/auth";
import { cn } from "@/lib/utils";

interface TopHeaderProps {
  staff: SessionStaff;
  onOpenSearch: () => void;
  onOpenScan?: () => void;
}

export function TopHeader({
  staff,
  onOpenSearch,
  onOpenScan,
}: TopHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const ctx = resolveHeaderContext(pathname);

  function handleSignOut() {
    clearCameraPermissionStatus();
    if (staff.isDevBypass) {
      router.push("/login");
      router.refresh();
      return;
    }
    startTransition(() => {
      void signOutAction();
    });
  }

  const crumbs = ctx.title.split(" / ");
  const current = crumbs[crumbs.length - 1];
  const parents = crumbs.slice(0, -1);
  const showDateFilter =
    pathname === "/" ||
    pathname === "/deployments" ||
    pathname === "/service" ||
    pathname === "/audit-log" ||
    pathname === "/inventory/ledger";

  return (
    <header className="ui-header ios-glass-bar sticky top-0 z-30 shrink-0 border-b pt-[env(safe-area-inset-top)]">
      <div className="flex h-12 items-center gap-1 pr-1.5 pl-3.5 sm:gap-3 sm:px-4 md:h-14 md:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:gap-2">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2 rounded-lg py-1 md:hidden"
        >
          <Image
            src={logo}
            alt="KOOMPI"
            className="h-6.5 w-6.5 shrink-0 object-contain"
            priority
          />
          <span className="truncate text-[15px] font-semibold tracking-[-0.02em] text-slate-900">
            KOOMPI Stock
          </span>
        </Link>
        <nav
          aria-label="Breadcrumb"
          className="hidden min-w-0 items-center gap-1.5 text-[13px] md:flex"
        >
          {parents.map((p) => (
            <span
              key={p}
              className="flex shrink-0 items-center gap-1.5 text-slate-400"
            >
              {p}
              <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
            </span>
          ))}
          <h1 className="truncate text-[13px] font-semibold tracking-[0.03em] text-slate-900 uppercase">
            {current}
          </h1>
        </nav>
      </div>

      <div className="clay-inset hidden h-9 w-64 shrink-0 items-center gap-1 border pr-1.5 pl-3 transition-colors hover:border-slate-300 md:flex lg:w-80">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] text-slate-400 transition-colors hover:text-slate-600"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Search serial, ticket, school…</span>
        </button>
        {onOpenScan ? (
          <button
            type="button"
            onClick={onOpenScan}
            aria-label="Scan barcode, QR, or upload image"
            title="Scan or upload barcode / QR"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-[#021C3C]"
          >
            <ScanBarcode className="h-3.5 w-3.5" />
          </button>
        ) : null}
        <kbd className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-px font-sans text-[10.5px] font-medium text-slate-500">
          Ctrl K
        </kbd>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-0.5 sm:gap-2 md:flex-1">
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-11 text-slate-500 md:hidden"
          onClick={onOpenSearch}
          aria-label="Search"
        >
          <Search className="h-4.5 w-4.5" />
        </Button>

        {onOpenScan ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-11 text-slate-500 md:hidden"
            onClick={onOpenScan}
            aria-label="Scan barcode or QR"
          >
            <ScanBarcode className="h-4.5 w-4.5" />
          </Button>
        ) : null}

        {showDateFilter ? (
          <DateRangeFilter
            align="end"
            compactMobile
            className="shrink-0 sm:h-8"
          />
        ) : null}

        {ctx.actionLabel && ctx.actionHref ? (
          <Link
            href={ctx.actionHref}
            className={cn(
              buttonVariants({ size: "sm" }),
              "ui-btn-primary size-11 p-0 text-[13px] sm:h-8 sm:w-auto sm:px-3",
            )}
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">{ctx.actionLabel}</span>
          </Link>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                aria-label={`Account menu for ${staff.name}`}
                className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg text-[13px] transition-colors hover:bg-slate-100/80 md:h-9 md:min-w-0 md:px-1 lg:pr-2"
              />
            }
          >
            {staff.avatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={staff.avatarUrl}
                alt={staff.name}
                className="h-7 w-7 shrink-0 rounded-full border border-white/80 object-cover"
              />
            ) : (
              <span className="ui-avatar-circle flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold text-white">
                {staff.name.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="hidden max-w-32 flex-col items-start leading-tight lg:flex">
              <span className="max-w-32 truncate font-medium text-slate-800">
                {staff.name}
              </span>
              <span className="text-[11px] text-slate-400 capitalize">
                {staff.role.toLowerCase()}
              </span>
            </span>
            <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="space-y-0.5">
                <p className="truncate text-xs font-medium text-slate-900">
                  {staff.name}
                </p>
                <p className="truncate text-[11px] font-normal text-muted-foreground">
                  {staff.email ?? (staff.kidNumber ? `ID ${staff.kidNumber}` : "Staff")}
                </p>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => router.push("/settings/appearance")}
            >
              <Palette className="mr-2 h-3.5 w-3.5" />
              Appearance
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleSignOut}>
              <LogOut className="mr-2 h-3.5 w-3.5" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </div>
    </header>
  );
}
