"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Palette, Plus, Search } from "lucide-react";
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
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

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
  const ctx = resolveHeaderContext(pathname);

  async function handleSignOut() {
    if (isSupabaseConfigured() && !staff.isDevBypass) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="ui-header sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b px-5 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
        >
          <Menu className="h-4.5 w-4.5" />
        </Button>
        <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
          {ctx.title}
        </h1>
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenSearch}
          className="clay-inset flex h-10 w-52 items-center justify-between gap-2 rounded-full border border-white/75 px-3.5 text-[13px] text-slate-500 transition-colors hover:text-slate-700 sm:w-72"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">Serial, ticket, school...</span>
          </span>
          <kbd className="clay-pill hidden rounded-full border border-white/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-500 sm:inline">
            Ctrl K
          </kbd>
        </button>
      </div>
      <div className="flex items-center gap-3">
        {ctx.actionLabel && ctx.actionHref ? (
          <Link
            href={ctx.actionHref}
            className={cn(
              buttonVariants({ size: "sm" }),
              "ui-btn-primary h-10 rounded-full px-4 text-[13px]",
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
                className="clay-pill flex h-10 items-center gap-2.5 rounded-full border border-white/85 px-3 text-[13px] hover:brightness-[0.99]"
              />
            }
          >
            <span className="ui-avatar-circle flex h-6.5 w-6.5 items-center justify-center rounded-full font-mono text-[11px] font-semibold text-white">
              {staff.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="hidden max-w-32 truncate font-medium text-slate-800 lg:inline">
              {staff.name}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="space-y-0.5">
                <p className="truncate text-xs font-medium">{staff.name}</p>
                <p className="truncate font-mono text-[11px] font-normal text-muted-foreground">
                  {staff.role} · {staff.email}
                </p>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => router.push("/settings/appearance")}
            >
              <Palette className="mr-2 h-3.5 w-3.5" />
              Appearance Style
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
