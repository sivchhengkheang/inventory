"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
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
      className="ios-glass-bar fixed inset-x-0 bottom-0 z-30 border-t border-black/[0.08] bg-white/78 pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl backdrop-saturate-[190%] md:hidden print:hidden"
    >
      <div className="grid h-[52px] grid-cols-5 items-stretch px-1">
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
                "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] tracking-[-0.01em] transition-all duration-150 select-none active:scale-[0.93] active:opacity-70",
                active
                  ? "font-semibold text-[#0E7490]"
                  : "font-medium text-[#8E8E93]",
              )}
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  strokeWidth={active ? 2.25 : 1.75}
                  className="h-[22px] w-[22px] shrink-0 transition-colors"
                />
                {badge !== undefined ? (
                  <span className="absolute -top-1 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[#FF3B30] px-1 text-[10px] leading-4 font-semibold text-white tabular-nums ring-2 ring-white/90">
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
            "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] tracking-[-0.01em] transition-all duration-150 select-none active:scale-[0.93] active:opacity-70",
            isMoreActive
              ? "font-semibold text-[#0E7490]"
              : "font-medium text-[#8E8E93]",
          )}
        >
          <MoreHorizontal
            strokeWidth={isMoreActive ? 2.25 : 1.9}
            className="h-[22px] w-[22px] shrink-0 transition-colors"
          />
          <span className="max-w-full truncate leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}
