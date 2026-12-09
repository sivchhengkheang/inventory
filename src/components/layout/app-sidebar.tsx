"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import {
  BOTTOM_NAV_ITEMS,
  SIDEBAR_GROUPS,
  type NavGroup,
  type NavItem,
} from "@/components/layout/nav-config";
import { cn } from "@/lib/utils";
import Image
 from "next/image";
 import logo from "../../../public/koompi-stock-logo.png"

interface AppSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  openTicketsCount?: number;
  onNavigate?: () => void;
}

function isBranchActive(
  pathname: string,
  item: NavItem,
  siblings: Array<{ href: string }> = []
): boolean {
  if (item.children) {
    return item.children.some((c) => isExactOrSubRoute(pathname, c.href, item.children!));
  }
  if (item.href === "/") return pathname === "/";
  return isExactOrSubRoute(pathname, item.href, siblings);
}

function isExactOrSubRoute(
  pathname: string,
  href: string,
  siblings: Array<{ href: string }>
): boolean {
  if (pathname === href) return true;
  if (
    siblings.some(
      (s) =>
        s.href !== href &&
        (pathname === s.href || pathname.startsWith(`${s.href}/`))
    )
  ) {
    return false;
  }
  return pathname.startsWith(`${href}/`);
}

function SidebarNavEntry({
  item,
  siblings,
  pathname,
  collapsed,
  badge,
  expanded,
  nested = false,
  onToggleExpand,
  onNavigate,
}: {
  item: NavItem;
  siblings?: Array<{ href: string }>;
  pathname: string;
  collapsed: boolean;
  badge?: number;
  expanded: boolean;
  nested?: boolean;
  onToggleExpand: () => void;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const active = isBranchActive(pathname, item, siblings);

  if (item.children && !collapsed) {
    return (
      <div className="space-y-0.5">
        <button
          type="button"
          onClick={onToggleExpand}
          className={cn(
            "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-all",
            active
              ? "text-slate-900"
              : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
          )}
        >
          <Icon
            className={cn(
              "h-4 w-4 shrink-0",
              active ? "text-sky-600" : "text-slate-400"
            )}
          />
          <span className="flex-1 truncate text-left">{item.label}</span>
          {badge !== undefined && badge > 0 ? (
            <span className="ui-count-chip rounded-full bg-amber-100/90 px-2 py-0.5 font-mono text-[11px] font-semibold leading-none tabular-nums text-amber-800">
              {badge}
            </span>
          ) : null}
          <ChevronRight
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150",
              expanded && "rotate-90"
            )}
          />
        </button>

        {expanded ? (
          <div className="ml-4 space-y-1 border-l border-slate-200/80 pl-2.5">
            {item.children.map((child) => {
              const childActive = isExactOrSubRoute(
                pathname,
                child.href,
                item.children!
              );
              return (
                <Link
                  key={child.href}
                  href={child.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex h-8.5 items-center rounded-lg px-2.5 text-[13px] transition-all",
                    childActive
                      ? "clay-pill ui-nav-active rounded-lg border font-semibold"
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                  )}
                >
                  <span className="truncate">{child.label}</span>
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-lg border border-transparent text-[13px] font-medium transition-all",
        nested ? "h-8.5 px-2.5" : "h-9.5 px-3",
        active
          ? "clay-pill ui-nav-active border-sky-200/90 font-semibold shadow-none"
          : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900",
        collapsed && "h-9.5 justify-center px-0"
      )}
    >
      <Icon
        className={cn(
          "shrink-0 transition-colors",
          nested ? "h-[15px] w-[15px]" : "h-[17px] w-[17px]",
          active
            ? "text-sky-600"
            : "text-slate-400 group-hover:text-slate-600"
        )}
      />
      {!collapsed ? (
        <>
          <span className="flex-1 truncate">{item.label}</span>
          {badge !== undefined && badge > 0 ? (
            <span
              className={cn(
                "ui-count-chip rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-semibold leading-none tabular-nums",
                active
                  ? "bg-sky-100 text-sky-700"
                  : "bg-amber-100 text-amber-800"
              )}
            >
              {badge}
            </span>
          ) : null}
        </>
      ) : null}
    </Link>
  );
}

function isSectionActive(pathname: string, group: NavGroup): boolean {
  return group.items.some((item) => isBranchActive(pathname, item, group.items));
}

export function AppSidebar({
  collapsed,
  onToggleCollapse,
  openTicketsCount = 0,
  onNavigate,
}: AppSidebarProps) {
  const pathname = usePathname();
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of SIDEBAR_GROUPS) {
      if (group.title) {
        initial[group.title] = isSectionActive(pathname, group);
      }
    }
    return initial;
  });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    Settings: pathname.startsWith("/settings"),
  }));

  useEffect(() => {
    setOpenSections((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const group of SIDEBAR_GROUPS) {
        if (group.title && isSectionActive(pathname, group) && !next[group.title]) {
          next[group.title] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname]);

  function toggleSection(title: string) {
    setOpenSections((prev) => ({ ...prev, [title]: !prev[title] }));
  }

  function toggleGroup(label: string) {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  }

  function isGroupOpen(item: NavItem): boolean {
    if (openGroups[item.label] !== undefined) {
      return openGroups[item.label];
    }
    return isBranchActive(pathname, item);
  }

  return (
    <aside
      className={cn(
        "ui-sidebar flex h-full flex-col border-r transition-[width] duration-150",
        collapsed ? "w-18" : "w-64"
      )}
    >
      <div
        className={cn(
          "flex h-16 items-center border-b border-border/70 px-3.5",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        {!collapsed ? (
          <Link
            href="/"
            onClick={onNavigate}
            className="flex items-center gap-2.5"
          >
            <span className=" flex h-8.5 w-8.5 shrink-0 items-center justify-center font-mono text-[13px] font-bold text-white">
              <Image 
                src={logo}
                alt="Logo"
              />
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-semibold tracking-tight text-slate-900">
                KOOMPI Stock
              </p>
              <p className="truncate text-[9px] font-medium text-slate-400">
                Management & Repare
              </p>
            </div>
          </Link>
        ) : null}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200/70 bg-slate-50/70 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 md:inline-flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-2 overflow-y-auto px-3 py-3.5">
        {SIDEBAR_GROUPS.map((group, idx) => {
          if (!group.title) {
            return (
              <div key={`group-${idx}`} className="space-y-1 pb-1">
                {group.items.map((item) => (
                  <SidebarNavEntry
                    key={item.label}
                    item={item}
                    siblings={group.items}
                    pathname={pathname}
                    collapsed={collapsed}
                    badge={
                      item.badgeKey === "openTickets"
                        ? openTicketsCount
                        : undefined
                    }
                    expanded={isGroupOpen(item)}
                    onToggleExpand={() => toggleGroup(item.label)}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            );
          }

          if (collapsed) {
            return (
              <div
                key={group.title}
                className="space-y-1 border-t border-slate-200/60 pt-2"
              >
                {group.items.map((item) => (
                  <SidebarNavEntry
                    key={item.label}
                    item={item}
                    siblings={group.items}
                    pathname={pathname}
                    collapsed={collapsed}
                    badge={
                      item.badgeKey === "openTickets"
                        ? openTicketsCount
                        : undefined
                    }
                    expanded={isGroupOpen(item)}
                    onToggleExpand={() => toggleGroup(item.label)}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            );
          }

          const GroupIcon = group.icon;
          const sectionExpanded = Boolean(openSections[group.title]);
          const sectionActive = isSectionActive(pathname, group);
          const hasTicketBadge =
            openTicketsCount > 0 &&
            group.items.some((item) => item.badgeKey === "openTickets");

          return (
            <div
              key={group.title}
              className={cn(
                "rounded-xl transition-colors",
                sectionExpanded && "bg-slate-50/70 p-1.5"
              )}
            >
              <button
                type="button"
                aria-expanded={sectionExpanded}
                data-testid={`nav-group-${group.title.toLowerCase()}`}
                onClick={() => toggleSection(group.title!)}
                className={cn(
                  "flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-[12.5px] font-semibold tracking-tight transition-all",
                  sectionActive
                    ? "bg-sky-50/80 text-sky-900"
                    : sectionExpanded
                      ? "text-slate-800 hover:bg-white/80"
                      : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {GroupIcon ? (
                    <span
                      className={cn(
                        "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors",
                        sectionActive
                          ? "border-sky-200 bg-white text-sky-600"
                          : sectionExpanded
                            ? "border-slate-200/80 bg-white text-slate-600"
                            : "border-slate-200/60 bg-slate-50 text-slate-400"
                      )}
                    >
                      <GroupIcon className="h-3.5 w-3.5" />
                    </span>
                  ) : null}
                  <span className="truncate">{group.title}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {hasTicketBadge && !sectionExpanded ? (
                    <span className="ui-count-chip rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums text-amber-800">
                      {openTicketsCount}
                    </span>
                  ) : null}
                  <ChevronRight
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-150",
                      sectionActive ? "text-sky-600" : "text-slate-400",
                      sectionExpanded && "rotate-90"
                    )}
                  />
                </span>
              </button>

              {sectionExpanded ? (
                <div className="mt-1.5 ml-3.5 space-y-0.5 border-l border-slate-200/90 pl-2.5">
                  {group.items.map((item) => (
                    <SidebarNavEntry
                      key={item.label}
                      item={item}
                      siblings={group.items}
                      pathname={pathname}
                      collapsed={collapsed}
                      nested
                      badge={
                        item.badgeKey === "openTickets"
                          ? openTicketsCount
                          : undefined
                      }
                      expanded={isGroupOpen(item)}
                      onToggleExpand={() => toggleGroup(item.label)}
                      onNavigate={onNavigate}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200/70 bg-slate-50/40 p-3">
        {BOTTOM_NAV_ITEMS.map((item) => (
          <SidebarNavEntry
            key={item.label}
            item={item}
            pathname={pathname}
            collapsed={collapsed}
            expanded={isGroupOpen(item)}
            onToggleExpand={() => toggleGroup(item.label)}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </aside>
  );
}