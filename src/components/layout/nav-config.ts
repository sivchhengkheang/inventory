import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  History,
  LayoutDashboard,
  PackagePlus,
  School,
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
}

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  badgeKey?: "openTickets";
  children?: NavChildItem[];
}

export interface NavGroup {
  title?: string;
  icon?: LucideIcon;
  items: NavItem[];
}

export const SIDEBAR_GROUPS: NavGroup[] = [
  {
    items: [{ label: "Overview", href: "/", icon: LayoutDashboard }],
  },
  {
    title: "Inventory",
    icon: Boxes,
    items: [
      { label: "Stock Levels", href: "/inventory", icon: Boxes },
      { label: "Stock In", href: "/inventory/stock-in", icon: PackagePlus },
      { label: "Purchasing", href: "/purchasing", icon: ShoppingCart },
      { label: "Stock Count", href: "/inventory/stocktake", icon: ClipboardCheck },
      { label: "Movement Log", href: "/inventory/ledger", icon: History },
    ],
  },
  {
    title: "Schools",
    icon: School,
    items: [
      { label: "Founders", href: "/founders", icon: Users },
      { label: "Schools & Labs", href: "/schools", icon: School },
      { label: "Deployments", href: "/deployments", icon: Send },
    ],
  },
  {
    title: "Workshop",
    icon: Wrench,
    items: [
      {
        label: "Service Tickets",
        href: "/service",
        icon: Wrench,
        badgeKey: "openTickets",
      },
      { label: "Reports", href: "/reports", icon: BarChart3 },
    ],
  },
  {
    title: "Manage",
    icon: SlidersHorizontal,
    items: [
      {
        label: "Items & Locations",
        href: "/settings/stock-lists",
        icon: SlidersHorizontal,
      },
      {
        label: "Staff & Roles",
        href: "/settings/team",
        icon: UserCog,
      },
      {
        label: "Activity Log",
        href: "/settings/audit",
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
    return { title: "Inventory / Movement Log" };
  }
  if (pathname === "/inventory/adjust") {
    return { title: "Inventory / Adjust Qty" };
  }
  if (pathname.startsWith("/inventory")) {
    return { title: "Inventory / Stock Levels" };
  }
  if (pathname.startsWith("/purchasing")) {
    return { title: "Inventory / Purchasing" };
  }
  if (pathname.startsWith("/catalog")) {
    return { title: "Inventory / Item Catalog" };
  }
  if (pathname.startsWith("/components")) {
    return { title: "Inventory / Serial Lookup" };
  }
  if (pathname.startsWith("/founders")) {
    return { title: "Schools / Founders" };
  }
  if (pathname.startsWith("/schools")) {
    return { title: "Schools / Schools & Labs" };
  }
  if (pathname.startsWith("/deployments")) {
    return { title: "Schools / Deployments" };
  }
  if (pathname === "/service/new") {
    return { title: "Workshop / Collect Faulty" };
  }
  if (pathname.startsWith("/service")) {
    return { title: "Workshop / Service Tickets" };
  }
  if (pathname.startsWith("/reports")) {
    return { title: "Workshop / Reports" };
  }
  if (pathname.startsWith("/settings/stock-lists")) {
    return { title: "Manage / Items & Locations" };
  }
  if (pathname.startsWith("/settings/locations")) {
    return { title: "Manage / Items & Locations" };
  }
  if (pathname.startsWith("/settings/team")) {
    return { title: "Manage / Staff & Roles" };
  }
  if (pathname.startsWith("/settings/audit")) {
    return { title: "Manage / Activity Log" };
  }
  if (pathname.startsWith("/settings/appearance")) {
    return { title: "Settings / Appearance" };
  }
  if (pathname.startsWith("/settings")) {
    return { title: "Settings" };
  }
  return { title: "KOOMPI Stock" };
}
