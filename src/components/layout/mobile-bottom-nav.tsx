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
      className="ui-header fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-stretch px-1">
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
                "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors active:scale-[0.97]",
                active
                  ? "text-sky-700"
                  : "text-slate-500 hover:text-slate-900",
              )}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[2.5px] w-8 rounded-b-full bg-sky-600"
                />
              ) : null}
              <span className="relative flex items-center justify-center">
                <Icon
                  className={cn(
                    "h-5 w-5 shrink-0",
                    active ? "text-sky-600" : "text-slate-400",
                  )}
                />
                {badge !== undefined ? (
                  <span className="absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] leading-4 font-semibold text-white tabular-nums">
                    {badge > 99 ? "99+" : badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate leading-tight">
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
            "relative flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors active:scale-[0.97]",
            isMoreActive
              ? "text-sky-700"
              : "text-slate-500 hover:text-slate-900",
          )}
        >
          {isMoreActive ? (
            <span
              aria-hidden="true"
              className="absolute top-0 h-[2.5px] w-8 rounded-b-full bg-sky-600"
            />
          ) : null}
          <Menu
            className={cn(
              "h-5 w-5 shrink-0",
              isMoreActive ? "text-sky-600" : "text-slate-400",
            )}
          />
          <span className="max-w-full truncate leading-tight">More</span>
        </button>
      </div>
    </nav>
  );
}
