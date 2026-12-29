import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Boxes,
  LayoutDashboard,
  LayoutList,
  MapPin,
  PackageCheck,
  PackagePlus,
  PhoneCall,
  School,
  SearchCheck,
  Send,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  UserCog,
  Users,
  Wrench,
} from "lucide-react";

export interface NavChildItem {
  label: string;
  href: string;
  icon?: LucideIcon;
}

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badgeKey?: "openTickets";
  ownerOnly?: boolean;
  children?: NavChildItem[];
}

export interface NavGroup {
  title?: string;
  icon?: LucideIcon;
  items: NavItem[];
}

export const SIDEBAR_GROUPS: NavGroup[] = [
  {
    items: [
      { label: "Overview", href: "/", icon: LayoutDashboard },
      { label: "Purchasing", href: "/purchasing", icon: ShoppingCart },
    ],
  },
  {
    title: "Inventory",
    icon: Boxes,
    items: [
      { label: "Stock Lists", href: "/inventory", icon: Boxes },
      { label: "Stock In", href: "/inventory/stock-in", icon: PackagePlus },
    ],
  },
  {
    title: "One Lab",
    icon: School,
    items: [
      { label: "Schools & Labs", href: "/schools", icon: School },
      { label: "Funders", href: "/funders", icon: Users },
      { label: "Deployments", href: "/deployments", icon: Send },
    ],
  },
  {
    title: "Prepare",
    icon: Wrench,
    items: [
      {
        label: "Service",
        href: "/service",
        icon: Wrench,
        badgeKey: "openTickets",
        children: [
          { label: "Overview", href: "/service", icon: LayoutList },
          { label: "Receive", href: "/service/new", icon: PackagePlus },
          { label: "Inspect", href: "/service/inspect", icon: SearchCheck },
          { label: "Notify", href: "/service/notify", icon: PhoneCall },
          { label: "Repair & Test", href: "/service/repair", icon: Wrench },
          { label: "Return", href: "/service/return", icon: PackageCheck },
        ],
      },
      { label: "Reports", href: "/reports", icon: BarChart3 },
    ],
  },
  {
    title: "Manage",
    icon: SlidersHorizontal,
    items: [
      {
        label: "Product",
        href: "/product",
        icon: SlidersHorizontal,
      },
      {
        label: "Locations",
        href: "/locations",
        icon: MapPin,
      },
      {
        label: "Team",
        href: "/team",
        icon: UserCog,
        ownerOnly: true,
      },
      {
        label: "Audit Log",
        href: "/audit-log",
        icon: ShieldCheck,
      },
    ],
  },
];

export const BOTTOM_NAV_ITEMS: NavItem[] = [
  {
    label: "Settings",
    href: "/settings/appearance",
    icon: Settings,
  },
];

export const MOBILE_BOTTOM_NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", icon: LayoutDashboard },
  { label: "Stock", href: "/inventory", icon: Boxes },
  { label: "Deploy", href: "/deployments", icon: Send },
  { label: "Service", href: "/service", icon: Wrench, badgeKey: "openTickets" },
];

/**
 * A route is active when the pathname matches it exactly or is nested under it,
 * unless a more specific sibling route claims the pathname.
 */
export function isRouteActive(
  pathname: string,
  href: string,
  siblings: Array<{ href: string }>,
): boolean {
  if (href === "/") return pathname === "/";
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;
  return !siblings.some(
    (s) =>
      s.href !== href &&
      s.href.length > href.length &&
      (pathname === s.href || pathname.startsWith(`${s.href}/`)),
  );
}

export interface HeaderContext {
  title: string;
  actionLabel?: string;
  actionHref?: string;
}

export function resolveHeaderContext(pathname: string): HeaderContext {
  if (pathname === "/") {
    return { title: "Overview" };
  }
  if (pathname === "/inventory/stock-in") {
    return { title: "Inventory / Stock In" };
  }
  if (pathname === "/inventory/stocktake") {
    return { title: "Inventory / Stock Count" };
  }
  if (pathname.startsWith("/inventory/units/")) {
    return { title: "Inventory / Unit Detail" };
  }
  if (pathname === "/inventory/ledger") {
    return { title: "Manage / Audit Log" };
  }
  if (pathname === "/inventory/adjust") {
    return { title: "Inventory / Adjust Quantity" };
  }
  if (pathname.startsWith("/inventory")) {
    return { title: "Inventory / Stock Lists" };
  }
  if (pathname.startsWith("/purchasing")) {
    return { title: "Purchasing" };
  }
  if (pathname.startsWith("/funders/") && pathname !== "/funders/") {
    return { title: "One Lab / Funders / Detail" };
  }
  if (pathname.startsWith("/funders")) {
    return { title: "One Lab / Funders" };
  }
  if (pathname.includes("/stations/")) {
    return { title: "One Lab / Schools & Labs / Station" };
  }
  if (pathname.startsWith("/schools/") && pathname !== "/schools/") {
    return { title: "One Lab / Schools & Labs / Detail" };
  }
  if (pathname.startsWith("/schools")) {
    return { title: "One Lab / Schools & Labs" };
  }
  if (pathname === "/deployments/new") {
    return { title: "One Lab / Deployments / New Deployment" };
  }
  if (pathname.startsWith("/deployments")) {
    return { title: "One Lab / Deployments" };
  }
  if (pathname === "/service/new") {
    return { title: "Service / Receive" };
  }
  if (pathname === "/service/inspect") {
    return { title: "Service / Inspect" };
  }
  if (pathname === "/service/notify") {
    return { title: "Service / Notify" };
  }
  if (pathname === "/service/repair") {
    return { title: "Service / Repair & Test" };
  }
  if (pathname === "/service/return") {
    return { title: "Service / Return" };
  }
  if (pathname.startsWith("/service/") && pathname !== "/service/") {
    return { title: "Service / Ticket Detail" };
  }
  if (pathname.startsWith("/service")) {
    return { title: "Service / Overview" };
  }
  if (pathname.startsWith("/reports")) {
    return { title: "Prepare / Reports" };
  }
  if (pathname.startsWith("/product")) {
    return { title: "Manage / Product" };
  }
  if (pathname.startsWith("/locations")) {
    return { title: "Manage / Locations" };
  }
  if (pathname.startsWith("/team")) {
    return { title: "Manage / Team" };
  }
  if (pathname.startsWith("/audit-log")) {
    return { title: "Manage / Audit Log" };
  }
  if (pathname.startsWith("/settings/appearance")) {
    return { title: "Settings / Appearance" };
  }
  if (pathname.startsWith("/settings")) {
    return { title: "Settings" };
  }
  return { title: "KOOMPI Stock" };
}
