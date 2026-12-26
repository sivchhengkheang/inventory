"use client";

import { useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  Palette,
  Plus,
  Search,
} from "lucide-react";
import { signOutAction } from "@/app/auth/actions";
import { useGlobalYear } from "@/components/layout/global-year-provider";
import { resolveHeaderContext } from "@/components/layout/nav-config";
import { Button, buttonVariants } from "@/components/ui/button";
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

const URL_RANGE_PATHS = new Set([
  "/",
  "/deployments",
  "/service",
  "/audit-log",
]);

interface TopHeaderProps {
  staff: SessionStaff;
  onOpenSearch: () => void;
  onOpenMobileMenu: () => void;
}

export function TopHeader({
  staff,
  onOpenSearch,
  onOpenMobileMenu,
}: TopHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const { selectedYear, setSelectedYear, yearChoices } = useGlobalYear();
  const ctx = resolveHeaderContext(pathname);

  function handleYearSelect(next: string) {
    setSelectedYear(next);
    if (!URL_RANGE_PATHS.has(pathname)) return;
    const params = new URLSearchParams(searchParams.toString());
    if (next === "ALL") {
      if ((params.get("range") ?? "").startsWith("year_")) {
        params.delete("range");
        params.delete("from");
        params.delete("to");
        const qs = params.toString();
        router.push(qs ? `${pathname}?${qs}` : pathname);
      }
    } else if (/^\d{4}$/.test(next)) {
      params.set("range", `year_${next}`);
      params.delete("from");
      params.delete("to");
      router.push(`${pathname}?${params.toString()}`);
    }
  }

  function handleSignOut() {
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

  return (
    <header className="ui-header sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b px-4 md:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className="-ml-1 md:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
        >
          <Menu className="h-4.5 w-4.5" />
        </Button>
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1.5 text-[13px]"
        >
          {parents.map((p) => (
            <span
              key={p}
              className="hidden shrink-0 items-center gap-1.5 text-slate-400 sm:flex"
            >
              {p}
              <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
            </span>
          ))}
          <h1 className="truncate font-semibold tracking-tight text-slate-900">
            {current}
          </h1>
        </nav>
      </div>

      <button
        type="button"
        onClick={onOpenSearch}
        className="clay-inset hidden h-9 w-64 shrink-0 items-center justify-between gap-2 border px-3 text-[13px] text-slate-400 transition-colors hover:border-slate-300 hover:text-slate-600 md:flex lg:w-80"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Search className="h-4 w-4 shrink-0" />
          <span className="truncate">Search serial, ticket, school…</span>
        </span>
        <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-px font-sans text-[10.5px] font-medium text-slate-500">
          Ctrl K
        </kbd>
      </button>

      <div className="flex flex-1 items-center justify-end gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-slate-500 md:hidden"
          onClick={onOpenSearch}
          aria-label="Search"
        >
          <Search className="h-4 w-4" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Filter app by year"
            className={cn(
              "clay-pill inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/85 px-2.5 text-xs font-medium text-slate-700 transition-all hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selectedYear !== "ALL" && "border-sky-200 bg-sky-50/90 text-sky-800",
            )}
          >
            <CalendarRange className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="font-mono text-[11.5px] font-semibold tabular-nums">
              {selectedYear === "ALL" ? "All Years" : selectedYear}
            </span>
            <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                Year Filter
              </DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => handleYearSelect("ALL")}
                className="flex items-center justify-between text-xs"
              >
                <span>All Years</span>
                {selectedYear === "ALL" ? (
                  <Check className="h-3.5 w-3.5 text-sky-600" />
                ) : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {yearChoices.map((y) => {
                const val = String(y);
                return (
                  <DropdownMenuItem
                    key={y}
                    onClick={() => handleYearSelect(val)}
                    className="flex items-center justify-between font-mono text-xs tabular-nums"
                  >
                    <span>{y}</span>
                    {selectedYear === val ? (
                      <Check className="h-3.5 w-3.5 text-sky-600" />
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {ctx.actionLabel && ctx.actionHref ? (
          <Link
            href={ctx.actionHref}
            className={cn(
              buttonVariants({ size: "sm" }),
              "ui-btn-primary h-8 px-3 text-[13px]",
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
                className="flex h-9 items-center gap-2 rounded-lg pr-2 pl-1 text-[13px] transition-colors hover:bg-slate-100/80"
              />
            }
          >
            {staff.avatarUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={staff.avatarUrl}
                alt={staff.name}
                className="h-7 w-7 rounded-full border border-white/80 object-cover"
              />
            ) : (
              <span className="ui-avatar-circle flex h-7 w-7 items-center justify-center rounded-full text-[11.5px] font-semibold text-white">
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
    </header>
  );
}
