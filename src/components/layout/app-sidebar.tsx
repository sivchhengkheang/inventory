"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  BOTTOM_NAV_ITEMS,
  isRouteActive,
  MOBILE_BOTTOM_NAV_ITEMS,
  SIDEBAR_GROUPS,
  type NavItem,
} from "@/components/layout/nav-config";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { cn } from "@/lib/utils";
import logo from "../../../public/koompi-stock-logo.png";

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  openTicketsCount?: number;
  onNavigate?: () => void;
  mobileMore?: boolean;
}

function CountChip({ value, active }: { value: number; active: boolean }) {
  return (
    <span
      className={cn(
        "ml-auto rounded-full px-1.5 py-px text-[10.5px] font-semibold leading-4 tabular-nums",
        active ? "bg-sky-600 text-white" : "bg-amber-100 text-amber-800"
      )}
    >
      {value}
    </span>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
  badge,
  nested = false,
  onNavigate,
}: {
  href: string;
  label: string;
  icon?: NavItem["icon"];
  active: boolean;
  collapsed: boolean;
  badge?: number;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-medium transition-colors duration-150 md:text-[13px]",
        nested ? "min-h-9 px-2.5 text-[13px] md:h-7.5 md:min-h-0 md:text-[12.5px]" : "min-h-10 md:h-8 md:min-h-0",
        active
          ? "ui-nav-active bg-sky-50 text-slate-900"
          : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900",
        collapsed && "h-9 min-h-0 justify-center px-0",
      )}
    >
      {active && !collapsed && !nested ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r-full bg-sky-600"
        />
      ) : null}
      {Icon ? (
        <Icon
          className={cn(
            "shrink-0 transition-colors",
            nested ? "h-3.5 w-3.5" : "h-4 w-4",
            active ? "text-sky-600" : "text-slate-400 group-hover:text-slate-600",
          )}
        />
      ) : null}
      {!collapsed ? <span className="truncate">{label}</span> : null}
      {!collapsed && badge !== undefined && badge > 0 ? (
        <CountChip value={badge} active={active} />
      ) : null}
      {collapsed && badge !== undefined && badge > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-2.5 h-1.5 w-1.5 rounded-full bg-amber-500 ring-2 ring-white"
        />
      ) : null}
    </Link>
  );
}

function NavEntry({
  item,
  siblings,
  pathname,
  collapsed,
  openTicketsCount,
  onNavigate,
}: {
  item: NavItem;
  siblings: Array<{ href: string }>;
  pathname: string;
  collapsed: boolean;
  openTicketsCount: number;
  onNavigate?: () => void;
}) {
  const badge = item.badgeKey === "openTickets" ? openTicketsCount : undefined;
  const children = item.children ?? [];
  const hasChildren = children.length > 0;
  const groupActive =
    hasChildren &&
    (isRouteActive(pathname, item.href, siblings) ||
      children.some((c) => isRouteActive(pathname, c.href, children)));
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const expanded = manualOpen ?? groupActive;

  if (!hasChildren || collapsed) {
    return (
      <NavLink
        href={item.href}
        label={item.label}
        icon={item.icon}
        active={groupActive || isRouteActive(pathname, item.href, siblings)}
        collapsed={collapsed}
        badge={badge}
        onNavigate={onNavigate}
      />
    );
  }

  const Icon = item.icon;
  return (
    <div>
      <button
        type="button"
        onClick={() => setManualOpen((prev) => !(prev ?? groupActive))}
        aria-expanded={expanded}
        className={cn(
          "group relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[14px] font-medium transition-colors duration-150 md:h-8 md:min-h-0 md:text-[13px]",
          groupActive
            ? "bg-sky-50/70 text-slate-900"
            : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900",
        )}
      >
        <Icon
          className={cn(
            "h-4 w-4 shrink-0 transition-colors",
            groupActive ? "text-sky-600" : "text-slate-400 group-hover:text-slate-600",
          )}
        />
        <span className="truncate">{item.label}</span>
        {badge !== undefined && badge > 0 ? (
          <CountChip value={badge} active={groupActive} />
        ) : null}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150",
            badge === undefined || badge === 0 ? "ml-auto" : "ml-1",
            expanded && "rotate-180",
          )}
        />
      </button>

      {expanded ? (
        <div className="mt-1 ml-4 space-y-0.5 border-l border-slate-200/85 pl-2">
          {children.map((child) => (
            <NavLink
              key={child.href}
              href={child.href}
              label={child.label}
              icon={child.icon}
              active={isRouteActive(pathname, child.href, children)}
              collapsed={false}
              nested
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function AppSidebar({
  collapsed,
  onToggleCollapse,
  openTicketsCount = 0,
  onNavigate,
  mobileMore = false,
}: AppSidebarProps) {
  const pathname = usePathname();
  const { canManageTeam } = useStaffRole();
  const primaryMobileHrefs = mobileMore
    ? new Set(MOBILE_BOTTOM_NAV_ITEMS.map((item) => item.href))
    : null;
  const visibleGroups = SIDEBAR_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        (!item.ownerOnly || canManageTeam) &&
        !(primaryMobileHrefs?.has(item.href)),
    ),
  })).filter((group) => group.items.length > 0);
  const allItems = [
    ...visibleGroups.flatMap((g) => g.items),
    ...BOTTOM_NAV_ITEMS.filter((item) => !item.ownerOnly || canManageTeam),
  ];

  return (
    <aside
      className={cn(
        "ui-sidebar flex h-full flex-col border-r transition-[width] duration-200 ease-out",
        collapsed ? "w-[68px]" : "w-60"
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center px-3",
          mobileMore ? "h-12" : "h-14",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        {!collapsed ? (
          <Link
            href="/"
            onClick={onNavigate}
            className="flex min-w-0 items-center gap-2.5 rounded-lg px-1 py-1"
          >
            <Image src={logo} alt="KOOMPI" className="h-7 w-7 shrink-0 object-contain" priority />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[14px] font-semibold tracking-tight text-slate-900">
                KOOMPI Stock
              </p>
              <p className="truncate text-[11px] text-slate-400">
                Management &amp; Repair
              </p>
            </div>
          </Link>
        ) : null}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 md:inline-flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav
        className={cn(
          "overflow-y-auto px-3",
          mobileMore ? "pt-1 pb-2" : "flex-1 pt-2 pb-4",
        )}
        aria-label="Main"
      >
        {visibleGroups.map((group, idx) => (
          <div
            key={group.title ?? `group-${idx}`}
            className={cn(
              idx > 0 &&
                (collapsed
                  ? "mt-2 border-t border-slate-100 pt-2"
                  : mobileMore
                    ? "mt-2"
                    : "mt-5"),
            )}
          >
            {group.title && !collapsed ? (
              <p
                className={cn(
                  "px-2.5 text-[10.5px] font-semibold tracking-[0.08em] text-slate-400 uppercase",
                  mobileMore ? "mb-0.5" : "mb-1.5",
                )}
              >
                {group.title}
              </p>
            ) : null}
            <div className={mobileMore ? "space-y-0" : "space-y-0.5"}>
              {group.items.map((item) => (
                <NavEntry
                  key={item.href}
                  item={item}
                  siblings={allItems}
                  pathname={pathname}
                  collapsed={collapsed}
                  openTicketsCount={openTicketsCount}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          "shrink-0 border-t border-slate-100",
          mobileMore ? "space-y-0 px-3 py-1.5" : "space-y-0.5 p-3",
        )}
      >
        {BOTTOM_NAV_ITEMS.map((item) => (
          <NavEntry
            key={item.href}
            item={item}
            siblings={allItems}
            pathname={pathname}
            collapsed={collapsed}
            openTicketsCount={openTicketsCount}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </aside>
  );
}
