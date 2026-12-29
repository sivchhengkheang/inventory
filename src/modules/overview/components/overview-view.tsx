"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  ClipboardPlus,
  Download,
  Plus,
  Send,
  Wrench,
} from "lucide-react";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { PageHeader } from "@/components/shared/page-palette";
import {
  MobileCardList,
  MobileGroupHeader,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCategoryLabel } from "@/lib/categories";
import { buildExportHref } from "@/lib/export-url";
import {
  cn,
  formatCurrency,
  formatDateTime,
  formatRelativeTime,
} from "@/lib/utils";
import type { YearlyDeploymentSummary } from "@/lib/year-group";
import { CategoryDistributionCard } from "@/modules/overview/components/category-distribution-card";
import { MovementTrendCard } from "@/modules/overview/components/movement-trend-card";
import {
  computeStockProgress,
  groupAndCollapseMovements,
  type MovementFeedFilter,
  type MovementTrendSeries,
  type OverviewMovementEntry,
} from "@/modules/overview/overview-helpers";
import type { CategoryStockBreakdown } from "@/modules/overview/overview.service";

interface OverviewProps {
  rangeLabel: string;
  serverNow: string;
  stats: {
    inStockUnits: number;
    inStockBulk: number;
    allocatedUnits: number;
    deployedSchoolsCount: number;
    deployedLabsCount: number;
    openTicketsCount: number;
    lowStockCount: number;
    stockInThisWeek: number;
    deployedThisWeek: number;
    ticketsThisWeek: number;
    lowStockOnOrderCount: number;
  };
  pendingInspection: Array<{
    id: string;
    ticketNo: string;
    collectedAt: Date | string;
    recipientName?: string | null;
    school: { name: string } | null;
    componentUnit: { serialNumber: string; item: { name: string } };
  }>;
  needSchoolNotice: Array<{
    id: string;
    ticketNo: string;
    decision: string;
    recipientName?: string | null;
    school: { name: string } | null;
    componentUnit: { serialNumber: string; item: { name: string } };
  }>;
  lowStockSkus: Array<{
    id: string;
    name: string;
    category: string;
    minStockLevel: number;
    hqQuantity: number;
    onOrderQty: number;
  }>;
  recentMovements: OverviewMovementEntry[];
  schoolHealth: Array<{
    id: string;
    name: string;
    province: string | null;
    labCount: number;
    itemCount: number;
    healthyCount: number;
    inRepairCount: number;
  }>;
  categoryBreakdown: CategoryStockBreakdown[];
  movementTrend: MovementTrendSeries;
  yearlyDeployments?: YearlyDeploymentSummary[];
}

const FEED_FILTERS: Array<{ value: MovementFeedFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "IN", label: "In" },
  { value: "OUT", label: "Out" },
  { value: "COLLECT", label: "Collect" },
];

export function OverviewView({
  rangeLabel,
  serverNow,
  stats,
  pendingInspection,
  needSchoolNotice,
  lowStockSkus,
  recentMovements,
  schoolHealth,
  categoryBreakdown,
  movementTrend,
  yearlyDeployments = [],
}: OverviewProps) {
  const searchParams = useSearchParams();
  const { canManageInventory } = useStaffRole();
  const [actionTab, setActionTab] = useState<"inspect" | "notify" | "low">(
    () =>
      pendingInspection.length > 0
        ? "inspect"
        : needSchoolNotice.length > 0
          ? "notify"
          : lowStockSkus.length > 0
            ? "low"
            : "inspect",
  );
  const [feedFilter, setFeedFilter] = useState<MovementFeedFilter>("ALL");
  const [collapseSameMinuteIn, setCollapseSameMinuteIn] = useState(true);

  const movementsExportHref = buildExportHref("movements", searchParams);
  const allocationsExportHref = buildExportHref("allocations", searchParams);
  const serviceExportHref = buildExportHref("service", searchParams);
  const unitsExportHref = buildExportHref("units", searchParams);

  const movementGroups = groupAndCollapseMovements(recentMovements, {
    filter: feedFilter,
    collapseSameMinuteIn,
    now: new Date(serverNow),
  });

  const kpiCards = [
    {
      label: "In Stock",
      value: stats.inStockUnits.toLocaleString(),
      meta: `${stats.inStockBulk.toLocaleString()} bulk · +${stats.stockInThisWeek} wk`,
      href: "/inventory?status=IN_STOCK",
      icon: <Boxes className="h-3.5 w-3.5 text-slate-400" />,
      warning: false,
    },
    {
      label: "Items Out",
      value: stats.allocatedUnits.toLocaleString(),
      meta: `${stats.deployedSchoolsCount} school · +${stats.deployedThisWeek} wk`,
      href: "/inventory?status=DEPLOYED",
      icon: <Send className="h-3.5 w-3.5 text-sky-600" />,
      warning: false,
    },
    {
      label: "Service",
      value: stats.openTicketsCount.toLocaleString(),
      meta: `open · +${stats.ticketsThisWeek} wk`,
      href: "/service",
      icon: <Wrench className="h-3.5 w-3.5 text-amber-600" />,
      warning: false,
    },
    {
      label: "Low Stock",
      value: stats.lowStockCount.toLocaleString(),
      meta:
        stats.lowStockCount === 0
          ? "all healthy"
          : stats.lowStockOnOrderCount > 0
            ? `${stats.lowStockOnOrderCount} on PO`
            : "below min",
      href: "/inventory?lowStock=1",
      icon: (
        <AlertTriangle
          className={cn(
            "h-3.5 w-3.5",
            stats.lowStockCount > 0 ? "text-amber-600" : "text-emerald-600",
          )}
        />
      ),
      warning: stats.lowStockCount > 0,
    },
  ];

  return (
    <div className="space-y-2.5 md:space-y-4">
      <PageHeader
        title="Overview"
        className="flex-col items-stretch md:flex-row md:items-center"
        actions={
          <div className="no-scrollbar -mx-2.5 flex w-[calc(100%+1.25rem)] flex-nowrap items-center gap-1.5 overflow-x-auto px-2.5 pb-0.5 md:mx-0 md:w-auto md:flex-wrap md:gap-2 md:overflow-visible md:px-0 md:pb-0">
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8 shrink-0 gap-1 rounded-full border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 md:h-8.5 md:gap-1.5 md:rounded-lg md:px-3 md:text-xs",
                )}
                data-testid="overview-export-menu"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export
                <ChevronDown className="h-3 w-3 text-slate-400 md:h-3.5 md:w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuItem
                  render={<a href="/api/export?type=stock" />}
                  className="text-xs"
                >
                  Stock CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href={unitsExportHref} />}
                  className="text-xs"
                >
                  Units CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/api/export?type=labs" />}
                  className="text-xs"
                >
                  Labs CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href={allocationsExportHref} />}
                  className="text-xs"
                >
                  Deployments CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href={serviceExportHref} />}
                  className="text-xs"
                >
                  Service CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href={movementsExportHref} />}
                  className="text-xs"
                >
                  Ledger CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canManageInventory ? (
              <Link
                href="/deployments/new"
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8 shrink-0 gap-1 rounded-full border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 md:h-8.5 md:gap-1.5 md:rounded-lg md:px-3 md:text-xs",
                )}
              >
                <Send className="h-3.5 w-3.5 text-slate-500" />
                Deploy
              </Link>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled
                title="Manager or Admin access required"
                className="h-8 shrink-0 gap-1 rounded-full border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none md:h-8.5 md:gap-1.5 md:rounded-lg md:px-3 md:text-xs"
              >
                <Send className="h-3.5 w-3.5 text-slate-500" />
                Deploy
              </Button>
            )}
            <Link
              href="/purchasing"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 shrink-0 gap-1 rounded-full border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 md:h-8.5 md:gap-1.5 md:rounded-lg md:px-3 md:text-xs",
              )}
            >
              <ClipboardPlus className="h-3.5 w-3.5 text-slate-500" />
              <span className="md:hidden">PO</span>
              <span className="hidden md:inline">New PO</span>
            </Link>
            <Link
              href="/service/new"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 shrink-0 gap-1 rounded-full border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 md:h-8.5 md:gap-1.5 md:rounded-lg md:px-3 md:text-xs",
              )}
            >
              <Wrench className="h-3.5 w-3.5 text-slate-500" />
              Service
            </Link>
            {canManageInventory ? (
              <Link
                href="/inventory/stock-in"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "order-first h-8 shrink-0 rounded-full px-3 text-[11.5px] font-medium shadow-xs md:order-last md:h-8.5 md:rounded-lg md:px-3.5 md:text-xs",
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="md:hidden">Stock</span>
                <span className="hidden md:inline">Stock In</span>
              </Link>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled
                title="Manager or Admin access required"
                className="order-first h-8 shrink-0 rounded-full px-3 text-[11.5px] font-medium shadow-xs md:order-last md:h-8.5 md:rounded-lg md:px-3.5 md:text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="md:hidden">Stock</span>
                <span className="hidden md:inline">Stock In</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Clean Hairline KPI Row */}
      <section
        aria-label="Inventory KPIs"
        className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4"
      >
        {kpiCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className={cn(
              "group flex items-center justify-between gap-1.5 rounded-[14px] bg-white px-2.5 py-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 transition-colors active:bg-slate-50 hover:bg-slate-50/70 md:gap-3 md:rounded-xl md:border md:px-4 md:py-3 md:shadow-none md:ring-0",
              card.warning
                ? "ring-amber-300/75 bg-amber-50/35 md:border-amber-300 md:bg-amber-50/20 md:hover:border-amber-400"
                : "ring-black/[0.04] md:border-slate-200/85 md:hover:border-slate-300",
            )}
          >
            <div className="min-w-0">
              <p className="text-[10.5px] font-medium text-slate-500 md:text-[11px]">
                {card.label}
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-1 md:gap-1.5">
                <span
                  className={cn(
                    "text-[17px] leading-tight font-bold tracking-[-0.025em] tabular-nums md:text-lg md:font-semibold md:tracking-tight",
                    card.warning ? "text-rose-600" : "text-slate-900",
                  )}
                >
                  {card.value}
                </span>
                <span className="truncate text-[10px] text-slate-400 tabular-nums md:text-[11px]">
                  {card.meta}
                </span>
              </div>
            </div>
            <span className="shrink-0">{card.icon}</span>
          </Link>
        ))}
      </section>

      {yearlyDeployments.length > 0 ? (
        <section
          aria-label="Deployments by year"
          className="overflow-hidden rounded-[14px] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.04] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 md:px-4 md:py-2">
            <div className="flex items-center gap-1.5">
              <CalendarRange className="h-3.5 w-3.5 text-slate-400" />
              <h3 className="text-[11.5px] font-semibold text-slate-900 md:text-xs">
                <span className="sm:hidden">By Year</span>
                <span className="hidden sm:inline">Deployments by Year</span>
              </h3>
            </div>
            <Link
              href="/deployments"
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-700 hover:underline"
            >
              All years
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
            {yearlyDeployments.slice(0, 4).map((yr) => (
              <Link
                key={yr.year}
                href={`/deployments?range=year_${yr.year}`}
                className="flex flex-col gap-1 px-4 py-2.5 transition-colors hover:bg-slate-50/80"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {yr.year}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-slate-600">
                    {yr.orders} {yr.orders === 1 ? "order" : "orders"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-slate-500">
                  <span>{yr.stations} desks</span>
                  <span>·</span>
                  <span>{yr.units} items</span>
                  {yr.totalValue > 0 ? (
                    <>
                      <span>·</span>
                      <span className="font-medium text-emerald-700">
                        {formatCurrency(yr.totalValue)}
                      </span>
                    </>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] tabular-nums">
                  {yr.schoolOrders > 0 ? (
                    <span className="rounded bg-sky-50 px-1.5 py-px font-medium text-sky-700">
                      School: {yr.schoolOrders}
                    </span>
                  ) : null}
                  {yr.saleOrders > 0 ? (
                    <span className="rounded bg-violet-50 px-1.5 py-px font-medium text-violet-700">
                      Sale: {yr.saleOrders}
                    </span>
                  ) : null}
                  {yr.otherOrders > 0 ? (
                    <span className="rounded bg-slate-100 px-1.5 py-px font-medium text-slate-600">
                      Other: {yr.otherOrders}
                    </span>
                  ) : null}
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* 12-Col Layout: 7 Cols Left / 5 Cols Full-Height Scrollable History Table */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        {/* Left Main Area */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          <MovementTrendCard trend={movementTrend} rangeLabel={rangeLabel} />

          {/* Needs Action */}
          <section className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <h3 className="text-xs font-semibold text-slate-900">
                Needs Action
              </h3>
              <span className="text-[11px] text-slate-400">{rangeLabel}</span>
            </div>

            <Tabs
              value={actionTab}
              onValueChange={(next) =>
                setActionTab(next as "inspect" | "notify" | "low")
              }
            >
              <div className="border-b border-slate-100 px-4 py-2">
                <ResponsiveFilterTabs
                  value={actionTab}
                  onValueChange={(next) => setActionTab(next)}
                  mobilePrefix="Tab"
                  ariaLabel="Needs action filter"
                  className="sm:hidden"
                  options={[
                    {
                      value: "inspect",
                      label: "Inspect",
                      count: pendingInspection.length,
                    },
                    {
                      value: "notify",
                      label: "Notify School",
                      count: needSchoolNotice.length,
                    },
                    {
                      value: "low",
                      label: "Low Stock",
                      count: lowStockSkus.length,
                    },
                  ]}
                />
                <TabsList className="hidden h-auto rounded-lg border border-slate-200/80 bg-slate-100/80 p-0.5 sm:inline-flex">
                  <TabsTrigger
                    value="inspect"
                    className="h-7 gap-1.5 rounded-md px-2.5 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-2xs"
                  >
                    <span>Inspect</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {pendingInspection.length}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="notify"
                    className="h-7 gap-1.5 rounded-md px-2.5 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-2xs"
                  >
                    <span>Notify School</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {needSchoolNotice.length}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="low"
                    className="h-7 gap-1.5 rounded-md px-2.5 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-2xs"
                  >
                    <span>Low Stock</span>
                    <span
                      className={cn(
                        "font-mono text-[11px]",
                        lowStockSkus.length > 0
                          ? "font-semibold text-rose-600"
                          : "text-slate-400",
                      )}
                    >
                      {lowStockSkus.length}
                    </span>
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent
                value="inspect"
                className="mt-0 divide-y divide-slate-100"
              >
                {pendingInspection.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Nothing to inspect
                  </p>
                ) : (
                  pendingInspection.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/75"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-semibold text-slate-800">
                          {t.ticketNo}
                        </span>
                        <span className="font-mono text-slate-500">
                          {t.componentUnit.serialNumber}
                        </span>
                        <span className="truncate text-slate-400">
                          · {t.school?.name ?? t.recipientName ?? "External"}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                        {formatRelativeTime(t.collectedAt)}
                      </span>
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent
                value="notify"
                className="mt-0 divide-y divide-slate-100"
              >
                {needSchoolNotice.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    All notified
                  </p>
                ) : (
                  needSchoolNotice.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/75"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-semibold text-slate-800">
                          {t.ticketNo}
                        </span>
                        <span className="truncate text-slate-500">
                          {t.school?.name ?? t.recipientName ?? "External"} ·{" "}
                          {t.componentUnit.serialNumber}
                        </span>
                      </div>
                      <StatusBadge value={t.decision} />
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="low" className="mt-0 divide-y divide-slate-100">
                {lowStockSkus.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Stock healthy
                  </p>
                ) : (
                  lowStockSkus.map((item) => {
                    const progress = computeStockProgress(
                      item.hqQuantity,
                      item.minStockLevel,
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/60"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Link
                                href={`/inventory?category=${encodeURIComponent(item.category)}`}
                                className="truncate font-medium text-slate-800 hover:text-sky-700 hover:underline"
                              >
                                {item.name}
                              </Link>
                              <span className="hidden text-[11px] text-slate-400 sm:inline">
                                {formatCategoryLabel(item.category)}
                              </span>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 font-mono text-[11px] font-medium tabular-nums",
                                progress.tone === "rose"
                                  ? "text-rose-600"
                                  : "text-amber-700",
                              )}
                            >
                              {item.hqQuantity}/{item.minStockLevel} min
                            </span>
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              style={{ width: `${progress.percent}%` }}
                              className={cn(
                                "h-full rounded-full",
                                progress.tone === "rose"
                                  ? "bg-rose-500"
                                  : "bg-amber-500",
                              )}
                            />
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Link
                            href={`/inventory/stock-in?category=${encodeURIComponent(item.category)}`}
                            className="text-[11.5px] font-medium text-slate-600 hover:text-slate-900 hover:underline"
                          >
                            Restock
                          </Link>
                          <Link
                            href={`/purchasing?skuId=${encodeURIComponent(item.id)}`}
                            className="text-[11.5px] font-semibold text-sky-700 hover:text-sky-800 hover:underline"
                          >
                            PO
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </TabsContent>
            </Tabs>
          </section>

          {/* Bottom 2-Up: Categories + School Labs */}
          <div className="grid flex-1 gap-4 sm:grid-cols-2">
            <CategoryDistributionCard categories={categoryBreakdown} />

            <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                <h3 className="text-xs font-semibold text-slate-900">
                  School Labs
                </h3>
                <Link
                  href="/schools"
                  className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
                >
                  <span>All schools</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              </div>

              {schoolHealth.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No schools yet
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {schoolHealth.map((s) => {
                    const healthyPct =
                      s.itemCount > 0
                        ? Math.round((s.healthyCount / s.itemCount) * 100)
                        : 0;
                    const repairPct =
                      s.itemCount > 0 ? Math.max(0, 100 - healthyPct) : 0;

                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2.5 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/70"
                      >
                        <Link
                          href={`/schools/${s.id}`}
                          className="min-w-0 flex-1 space-y-1"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium text-slate-800 hover:text-sky-700">
                              {s.name}
                            </span>
                            {s.province ? (
                              <span className="hidden truncate text-[11px] text-slate-400 xl:inline">
                                · {s.province}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex h-1 w-14 shrink-0 overflow-hidden rounded-full bg-slate-100">
                              {s.itemCount > 0 ? (
                                <>
                                  <div
                                    style={{ width: `${healthyPct}%` }}
                                    className="h-full bg-emerald-500"
                                  />
                                  {repairPct > 0 ? (
                                    <div
                                      style={{ width: `${repairPct}%` }}
                                      className="h-full bg-amber-500"
                                    />
                                  ) : null}
                                </>
                              ) : null}
                            </div>
                            <span className="truncate text-[11px] text-slate-400 tabular-nums">
                              {s.labCount}L · {s.itemCount} items
                            </span>
                          </div>
                        </Link>

                        <div className="flex shrink-0 items-center gap-2">
                          {s.itemCount === 0 ? (
                            <>
                              <StatusBadge value="NONE" label="Empty" tone="gray" />
                              <Link
                                href={`/deployments/new?schoolId=${encodeURIComponent(s.id)}`}
                                className="text-[11.5px] font-semibold text-sky-700 hover:text-sky-800 hover:underline"
                              >
                                Deploy
                              </Link>
                            </>
                          ) : s.inRepairCount > 0 ? (
                            <StatusBadge
                              value="IN_REPAIR"
                              label={`${s.inRepairCount} Repair`}
                              tone="amber"
                            />
                          ) : (
                            <StatusBadge
                              value="ACTIVE"
                              label="Healthy"
                              tone="green"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Right History Audit Column (5 cols, max height synced to left stack, scrollable table inside) */}
        <div className="relative min-w-0 lg:col-span-5">
          <section className="flex h-[520px] flex-col overflow-hidden rounded-xl border border-slate-200/85 bg-white lg:absolute lg:inset-0 lg:h-full">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <h3 className="text-xs font-semibold text-slate-900">History</h3>
              <Link
                href="/audit-log?tab=movements"
                className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
              >
                <span>View all</span>
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
              </Link>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label="History filter"
              >
                {FEED_FILTERS.map((opt) => {
                  const active = feedFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFeedFilter(opt.value)}
                      className={cn(
                        "h-6.5 rounded-md px-2.5 text-[11px] font-medium transition-colors",
                        active
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-pressed={collapseSameMinuteIn}
                title={
                  collapseSameMinuteIn
                    ? "Same-minute stock-in entries are grouped — click to expand all rows"
                    : "Showing every entry — click to group same-minute stock-ins"
                }
                onClick={() => setCollapseSameMinuteIn((prev) => !prev)}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
                  collapseSameMinuteIn
                    ? "border-sky-200 bg-sky-50 text-sky-700"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700",
                )}
              >
                {collapseSameMinuteIn ? "Compact" : "All rows"}
              </button>
            </div>

            {movementGroups.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-8 text-xs text-slate-400">
                No history in {rangeLabel.toLowerCase()}
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
                <MobileCardList>
                  {movementGroups.flatMap((group) => [
                    <MobileGroupHeader
                      key={`m-hdr-${group.key}`}
                      label={group.label}
                    />,
                    ...group.items.map((m) => {
                      const unitHref =
                        m.collapsedCount <= 1 && m.componentUnit
                          ? `/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`
                          : undefined;
                      return (
                        <MobileRecordCard
                          key={`m-${m.id}`}
                          href={unitHref}
                          showChevron={Boolean(unitHref)}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium text-slate-900">
                                {m.item.name}
                                {m.collapsedCount > 1 || !m.componentUnit ? (
                                  <span className="ml-1 font-mono text-xs text-slate-500">
                                    ×{m.quantity}
                                  </span>
                                ) : null}
                              </p>
                              {m.collapsedCount <= 1 && m.componentUnit ? (
                                <p className="truncate font-mono text-[11px] text-slate-400">
                                  {m.componentUnit.serialNumber}
                                </p>
                              ) : null}
                            </div>
                            <StatusBadge
                              value={m.movementType}
                              className="shrink-0"
                            />
                          </div>
                          <div className="space-y-0.5 pt-0.5 text-[10.5px] text-slate-500">
                            <p className="truncate">
                              {m.fromLocation?.name ?? "Office"} →{" "}
                              {m.toLocation?.name ?? "Used"}
                            </p>
                            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                              <span className="truncate">
                                {m.performedBy.name}
                              </span>
                              <span className="shrink-0 font-mono tabular-nums">
                                {formatRelativeTime(m.createdAt)}
                              </span>
                            </div>
                          </div>
                        </MobileRecordCard>
                      );
                    }),
                  ])}
                </MobileCardList>

                <div className="hidden md:block">
                <Table compact className="w-full min-w-[440px] xl:min-w-0 xl:table-fixed">
                  <TableHeader className="sticky top-0 z-10 bg-slate-50/95 backdrop-blur-xs">
                    <TableRow className="h-8 bg-transparent">
                      <TableHead className="w-[31%] pl-4">Title</TableHead>
                      <TableHead className="w-[29%]">Movement</TableHead>
                      <TableHead className="w-[20%]">Status</TableHead>
                      <TableHead className="w-[20%] pr-4 text-right">
                        Date
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movementGroups.flatMap((group) => [
                      <TableRow
                        key={`hdr-${group.key}`}
                        className="bg-slate-50/60 hover:bg-slate-50/60"
                      >
                        <TableCell
                          colSpan={4}
                          className="py-1 pl-4 text-[10.5px] font-semibold tracking-wide text-slate-500"
                        >
                          {group.label}
                        </TableCell>
                      </TableRow>,
                      ...group.items.map((m) => (
                        <TableRow key={m.id} className="text-xs">
                          <TableCell className="min-w-0 py-2.5 pl-4">
                            {m.collapsedCount > 1 ? (
                              <span
                                title={m.serialNumbers.join(", ")}
                                className="block truncate font-medium text-slate-800"
                              >
                                {m.item.name}{" "}
                                <span className="font-mono text-slate-500">
                                  ×{m.quantity}
                                </span>
                              </span>
                            ) : m.componentUnit ? (
                              <div className="min-w-0">
                                <Link
                                  href={`/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`}
                                  className="block truncate font-medium text-slate-800 hover:text-sky-700 hover:underline"
                                >
                                  {m.item.name}
                                </Link>
                                <span className="block truncate font-mono text-[10.5px] text-slate-400">
                                  {m.componentUnit.serialNumber}
                                </span>
                              </div>
                            ) : (
                              <span className="block truncate font-medium text-slate-800">
                                {m.item.name}{" "}
                                <span className="font-mono text-slate-500">
                                  ×{m.quantity}
                                </span>
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="min-w-0 py-2.5">
                            <span
                              title={`${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Used"}`}
                              className="block truncate text-[11.5px] text-slate-600"
                            >
                              {m.fromLocation?.name ?? "Office"} →{" "}
                              {m.toLocation?.name ?? "Used"}
                            </span>
                            <span className="block truncate text-[10.5px] text-slate-400">
                              {m.performedBy.name}
                            </span>
                          </TableCell>

                          <TableCell className="py-2.5">
                            <StatusBadge value={m.movementType} />
                          </TableCell>

                          <TableCell className="py-2.5 pr-4 text-right font-mono text-[11px] tabular-nums text-slate-500">
                            <span className="block">
                              {formatDateTime(m.createdAt).slice(11)}
                            </span>
                            <span className="block text-[10px] text-slate-400">
                              {formatRelativeTime(m.createdAt)}
                            </span>
                          </TableCell>
                        </TableRow>
                      )),
                    ])}
                  </TableBody>
                </Table>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
