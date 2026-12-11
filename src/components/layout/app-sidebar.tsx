"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  BOTTOM_NAV_ITEMS,
  SIDEBAR_GROUPS,
  type NavItem,
} from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";
import logo from "../../../public/koompi-stock-logo.png";

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  openTicketsCount?: number;
  onNavigate?: () => void;
}

/**
 * A route is active when the pathname matches it exactly or is nested under it,
 * unless a more specific sibling route claims the pathname.
 */
function isRouteActive(
  pathname: string,
  href: string,
  siblings: Array<{ href: string }>
): boolean {
  if (href === "/") return pathname === "/";
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;
  return !siblings.some(
    (s) =>
      s.href !== href &&
      s.href.length > href.length &&
      (pathname === s.href || pathname.startsWith(`${s.href}/`))
  );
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
        "group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150",
        active
          ? "ui-nav-active bg-sky-50 text-slate-900"
          : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900",
        nested && "pl-9",
        collapsed && "h-9 justify-center px-0"
      )}
    >
      {active && !collapsed ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r-full bg-sky-600"
        />
      ) : null}
      {Icon ? (
        <Icon
          className={cn(
            "h-4 w-4 shrink-0 transition-colors",
            active ? "text-sky-600" : "text-slate-400 group-hover:text-slate-600"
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
  const childActive = children.some((c) => isRouteActive(pathname, c.href, children));

  return (
    <>
      <NavLink
        href={item.href}
        label={item.label}
        icon={item.icon}
        active={childActive || isRouteActive(pathname, item.href, siblings)}
        collapsed={collapsed}
        badge={badge}
        onNavigate={onNavigate}
      />
      {!collapsed && (childActive || isRouteActive(pathname, item.href, siblings))
        ? children.map((child) => (
            <NavLink
              key={child.href}
              href={child.href}
              label={child.label}
              active={isRouteActive(pathname, child.href, children)}
              collapsed={false}
              nested
              onNavigate={onNavigate}
            />
          ))
        : null}
    </>
  );
}

export function AppSidebar({
  collapsed,
  onToggleCollapse,
  openTicketsCount = 0,
  onNavigate,
}: AppSidebarProps) {
  const pathname = usePathname();
  const allItems = [...SIDEBAR_GROUPS.flatMap((g) => g.items), ...BOTTOM_NAV_ITEMS];

  return (
    <aside
      className={cn(
        "ui-sidebar flex h-full flex-col border-r transition-[width] duration-200 ease-out",
        collapsed ? "w-[68px]" : "w-60"
      )}
    >
      <div
        className={cn(
          "flex h-14 shrink-0 items-center px-3",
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

      <nav className="flex-1 overflow-y-auto px-3 pt-2 pb-4" aria-label="Main">
        {SIDEBAR_GROUPS.map((group, idx) => (
          <div
            key={group.title ?? `group-${idx}`}
            className={cn(idx > 0 && (collapsed ? "mt-2 border-t border-slate-100 pt-2" : "mt-5"))}
          >
            {group.title && !collapsed ? (
              <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.08em] text-slate-400 uppercase">
                {group.title}
              </p>
            ) : null}
            <div className="space-y-0.5">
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

      <div className="shrink-0 space-y-0.5 border-t border-slate-100 p-3">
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
