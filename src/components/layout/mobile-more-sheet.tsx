"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, X } from "lucide-react";
import {
  BOTTOM_NAV_ITEMS,
  isRouteActive,
  MOBILE_BOTTOM_NAV_ITEMS,
  SIDEBAR_GROUPS,
} from "@/components/layout/nav-config";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { SessionStaff } from "@/lib/auth";
import { cn } from "@/lib/utils";

const ICON_BADGE_COLORS: Record<string, string> = {
  "/purchasing": "bg-emerald-500",
  "/inventory/stock-in": "bg-sky-500",
  "/schools": "bg-indigo-500",
  "/funders": "bg-teal-500",
  "/reports": "bg-amber-500",
  "/product": "bg-violet-500",
  "/locations": "bg-rose-500",
  "/team": "bg-slate-600",
  "/audit-log": "bg-cyan-600",
  "/settings/appearance": "bg-slate-500",
};

interface MobileMoreSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: SessionStaff;
}

export function MobileMoreSheet({
  open,
  onOpenChange,
  staff,
}: MobileMoreSheetProps) {
  const pathname = usePathname();
  const { canManageTeam } = useStaffRole();

  const bottomHrefs = new Set(MOBILE_BOTTOM_NAV_ITEMS.map((item) => item.href));

  const groups = SIDEBAR_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !bottomHrefs.has(item.href) && (!item.ownerOnly || canManageTeam),
    ),
  })).filter((group) => group.items.length > 0);

  const allSiblings = [
    ...groups.flatMap((g) => g.items),
    ...BOTTOM_NAV_ITEMS,
  ];

  const initials = staff.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const close = () => onOpenChange(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="max-h-[86dvh] gap-0 overflow-hidden bg-[#F2F2F7] pt-2 pb-0 md:hidden print:hidden"
      >
        {/* iOS Sheet Header */}
        <div className="relative flex shrink-0 items-center justify-center px-4 pt-4 pb-3">
          <SheetTitle className="text-[16px] font-semibold tracking-[-0.015em] text-slate-900">
            More
          </SheetTitle>
          <button
            type="button"
            onClick={close}
            aria-label="Close menu"
            className="absolute right-4 flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.06] bg-white text-slate-500 shadow-xs transition-all duration-150 active:scale-95 active:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable iOS Inset Grouped Sections */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-y-contain px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {/* Profile Summary Card */}
          <Link
            href="/settings/appearance"
            onClick={close}
            className="flex items-center gap-3 rounded-2xl border border-black/[0.05] bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors active:bg-slate-100/90"
          >
            {staff.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={staff.avatarUrl}
                alt={staff.name}
                className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-black/[0.06]"
              />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0E7490] text-[14px] font-semibold text-white">
                {initials || "K"}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold leading-tight text-slate-900">
                {staff.name}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-slate-500">
                {staff.email ?? staff.role}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
          </Link>

          {/* Grouped Navigation Cards */}
          {groups.map((group, idx) => (
            <section key={group.title ?? `group-${idx}`} className="space-y-1.5">
              {group.title ? (
                <h3 className="px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                  {group.title}
                </h3>
              ) : null}
              <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl border border-black/[0.05] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isRouteActive(
                    pathname,
                    item.href,
                    allSiblings,
                  );
                  const badgeColor =
                    ICON_BADGE_COLORS[item.href] ?? "bg-slate-500";

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={close}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-[44px] items-center gap-3 px-3.5 py-2 text-[14.5px] transition-colors active:bg-slate-100/90",
                        active
                          ? "bg-[#EBF6FA] font-semibold text-[#0E7490]"
                          : "font-medium text-slate-900",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-white shadow-xs",
                          badgeColor,
                        )}
                      >
                        <Icon className="h-4 w-4" strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {item.label}
                      </span>
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-[#0E7490]" : "text-slate-300",
                        )}
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Settings Card */}
          <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl border border-black/[0.05] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            {BOTTOM_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(pathname, item.href, allSiblings);
              const badgeColor = ICON_BADGE_COLORS[item.href] ?? "bg-slate-500";

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={close}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[44px] items-center gap-3 px-3.5 py-2 text-[14.5px] transition-colors active:bg-slate-100/90",
                    active
                      ? "bg-[#EBF6FA] font-semibold text-[#0E7490]"
                      : "font-medium text-slate-900",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-white shadow-xs",
                      badgeColor,
                    )}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <ChevronRight
                    className={cn(
                      "h-4 w-4 shrink-0",
                      active ? "text-[#0E7490]" : "text-slate-300",
                    )}
                  />
                </Link>
              );
            })}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
