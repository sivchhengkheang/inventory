"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import {
  isRouteActive,
  MOBILE_BOTTOM_NAV_ITEMS,
} from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";

interface MobileBottomNavProps {
  openTicketsCount?: number;
  onOpenMore: () => void;
}

export function MobileBottomNav({
  openTicketsCount = 0,
  onOpenMore,
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const isMoreActive = !MOBILE_BOTTOM_NAV_ITEMS.some((item) =>
    isRouteActive(pathname, item.href, MOBILE_BOTTOM_NAV_ITEMS),
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="ios-glass-bar fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden print:hidden"
    >
      <div className="grid h-[54px] grid-cols-5 items-stretch px-1">
        {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(
            pathname,
            item.href,
            MOBILE_BOTTOM_NAV_ITEMS,
          );
          const badge =
            item.badgeKey === "openTickets" && openTicketsCount > 0
              ? openTicketsCount
              : undefined;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10.5px] font-medium tracking-[-0.01em] transition-colors active:opacity-60",
                active
                  ? "font-semibold text-[#021C3C]"
                  : "text-slate-400 hover:text-slate-700",
              )}
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  strokeWidth={active ? 2.25 : 1.75}
                  className={cn(
                    "h-[22px] w-[22px] shrink-0 transition-colors",
                    active ? "text-[#38A7C8]" : "text-slate-400",
                  )}
                />
                {badge !== undefined ? (
                  <span className="absolute -top-1 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[#F16179] px-1 text-[10px] leading-4 font-semibold text-white tabular-nums ring-2 ring-white/90">
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate leading-none">
                {item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-label="Open more navigation options"
          className={cn(
            "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10.5px] font-medium tracking-[-0.01em] transition-colors active:opacity-60",
            isMoreActive
              ? "font-semibold text-[#021C3C]"
              : "text-slate-400 hover:text-slate-700",
          )}
        >
          <Menu
            strokeWidth={isMoreActive ? 2.25 : 1.75}
            className={cn(
              "h-[22px] w-[22px] shrink-0 transition-colors",
              isMoreActive ? "text-[#38A7C8]" : "text-slate-400",
            )}
          />
          <span className="max-w-full truncate leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
