"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardPlus,
  Download,
  Layers,
  Plus,
  School,
  Send,
  Wrench,
} from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { PageHeader, SurfaceSection } from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCategoryLabel } from "@/lib/categories";
import { buildExportHref } from "@/lib/export-url";
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils";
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
}: OverviewProps) {
  const searchParams = useSearchParams();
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
      sublabel: `+ ${stats.inStockBulk.toLocaleString()} bulk`,
      trendLabel: `+${stats.stockInThisWeek} this week`,
      trendTone:
        stats.stockInThisWeek > 0
          ? "bg-emerald-50 text-emerald-700"
          : "bg-slate-100 text-slate-500",
      href: "/inventory?status=IN_STOCK",
      icon: <Boxes className="h-4 w-4" />,
      iconTone: "bg-emerald-50 text-emerald-600",
      warning: false,
    },
    {
      label: "Items Out",
      value: stats.allocatedUnits.toLocaleString(),
      sublabel: `${stats.deployedSchoolsCount} school · ${stats.deployedLabsCount} lab`,
      trendLabel: `+${stats.deployedThisWeek} this week`,
      trendTone:
        stats.deployedThisWeek > 0
          ? "bg-sky-50 text-sky-700"
          : "bg-slate-100 text-slate-500",
      href: "/inventory?status=DEPLOYED",
      icon: <Send className="h-4 w-4" />,
      iconTone: "bg-sky-50 text-sky-600",
      warning: false,
    },
    {
      label: "Open Service",
      value: stats.openTicketsCount.toLocaleString(),
      sublabel: "workshop",
      trendLabel: `+${stats.ticketsThisWeek} this week`,
      trendTone:
        stats.ticketsThisWeek > 0
          ? "bg-amber-50 text-amber-800"
          : "bg-slate-100 text-slate-500",
      href: "/service",
      icon: <Wrench className="h-4 w-4" />,
      iconTone: "bg-amber-50 text-amber-600",
      warning: false,
    },
    {
      label: "Low Stock",
      value: stats.lowStockCount.toLocaleString(),
      sublabel: "below min",
      trendLabel:
        stats.lowStockCount === 0
          ? "All healthy"
          : stats.lowStockOnOrderCount > 0
            ? `${stats.lowStockOnOrderCount} on PO`
            : "Needs restock",
      trendTone:
        stats.lowStockCount > 0
          ? "bg-rose-50 text-rose-700"
          : "bg-emerald-50 text-emerald-700",
      href: "/inventory?lowStock=1",
      icon: <AlertTriangle className="h-4 w-4" />,
      iconTone:
        stats.lowStockCount > 0
          ? "bg-rose-50 text-rose-600"
          : "bg-emerald-50 text-emerald-600",
      warning: stats.lowStockCount > 0,
    },
  ];

  const totalActions =
    pendingInspection.length + needSchoolNotice.length + lowStockSkus.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Overview"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
                )}
                data-testid="overview-export-menu"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export CSV
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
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
          </div>
        }
      />

      {/* Quick Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/85 bg-white px-3.5 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Quick Actions
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/inventory/stock-in"
            className={cn(
              buttonVariants({ size: "sm" }),
              "h-8 rounded-lg px-3.5 text-xs font-medium shadow-xs",
            )}
          >
            <Plus className="h-3.5 w-3.5" />
            Stock In
          </Link>
          <Link
            href="/deployments/new"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-800",
            )}
          >
            <Send className="h-3.5 w-3.5 text-brand-secondary-text" />
            Deploy Out
          </Link>
          <Link
            href="/purchasing"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-800",
            )}
          >
            <ClipboardPlus className="h-3.5 w-3.5 text-emerald-600" />
            New Purchase
          </Link>
          <Link
            href="/service/new"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 hover:border-amber-300 hover:bg-amber-50/50 hover:text-amber-800",
            )}
          >
            <Wrench className="h-3.5 w-3.5 text-amber-600" />
            Open Service
          </Link>
        </div>
      </div>

      {/* 4 Clickable KPI Summary Cards */}
      <section
        aria-label="Inventory KPIs"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {kpiCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className={cn(
              "group flex flex-col justify-between gap-2.5 rounded-xl border bg-white p-3.5 transition-all hover:shadow-xs",
              card.warning
                ? "border-amber-300/90 bg-amber-50/25 ring-1 ring-amber-200/60 hover:border-amber-400 hover:bg-amber-50/45"
                : "border-slate-200/85 hover:border-slate-300 hover:bg-slate-50/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">
                  {card.label}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                  <span
                    className={cn(
                      "text-xl font-semibold tracking-tight tabular-nums",
                      card.warning ? "text-rose-600" : "text-slate-900",
                    )}
                  >
                    {card.value}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {card.sublabel}
                  </span>
                </div>
              </div>
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                  card.iconTone,
                )}
              >
                {card.icon}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100/90 pt-2">
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-medium tabular-nums",
                  card.trendTone,
                )}
              >
                {card.trendLabel}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-600" />
            </div>
          </Link>
        ))}
      </section>

      {/* Responsive 12-column Main Layout: 8 cols left / 4 cols right */}
      <div className="grid items-stretch gap-4 lg:grid-cols-12">
        {/* Left Main Area (8 cols) */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          <MovementTrendCard trend={movementTrend} rangeLabel={rangeLabel} />

          {/* Needs Action Widget */}
          <SurfaceSection
            title="Needs Action"
            icon={<Layers className="h-3.5 w-3.5" />}
            count={totalActions}
            bodyClassName="p-0"
            actions={
              <span className="text-[11px] font-medium text-slate-400">
                {rangeLabel}
              </span>
            }
          >
            <Tabs
              value={actionTab}
              onValueChange={(next) =>
                setActionTab(next as "inspect" | "notify" | "low")
              }
            >
              <div className="border-b border-slate-100 px-3.5 py-2.5 sm:px-4">
                <ResponsiveFilterTabs
                  value={actionTab}
                  onValueChange={(next) => setActionTab(next)}
                  mobilePrefix="Action"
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
                <TabsList className="hidden h-auto rounded-xl border border-slate-200/80 bg-slate-100/85 p-1 sm:inline-flex">
                  <TabsTrigger
                    value="inspect"
                    className="h-7 gap-1.5 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    <span>Inspect</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                        actionTab === "inspect"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-200/75 text-slate-600",
                      )}
                    >
                      {pendingInspection.length}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="notify"
                    className="h-7 gap-1.5 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    <span>Notify School</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                        actionTab === "notify"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-200/75 text-slate-600",
                      )}
                    >
                      {needSchoolNotice.length}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="low"
                    className="h-7 gap-1.5 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    <span>Low Stock</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                        lowStockSkus.length > 0
                          ? "bg-rose-100 text-rose-700"
                          : actionTab === "low"
                            ? "bg-sky-50 text-sky-700"
                            : "bg-slate-200/75 text-slate-600",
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
                  <p className="py-7 text-center text-xs text-slate-400">
                    Nothing waiting to inspect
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
                  <p className="py-7 text-center text-xs text-slate-400">
                    No schools waiting notice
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
                  <p className="py-7 text-center text-xs text-slate-400">
                    All stock levels look good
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
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/60"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Link
                                href={`/inventory?category=${encodeURIComponent(item.category)}`}
                                className="truncate font-medium text-slate-800 hover:text-sky-700 hover:underline"
                              >
                                {item.name}
                              </Link>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                {formatCategoryLabel(item.category)}
                              </span>
                              {item.onOrderQty > 0 ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-700">
                                  +{item.onOrderQty} PO
                                </span>
                              ) : null}
                            </div>
                            <span
                              className={cn(
                                "font-mono text-[11px] font-semibold tabular-nums",
                                progress.tone === "rose"
                                  ? "text-rose-600"
                                  : "text-amber-700",
                              )}
                            >
                              {item.hqQuantity} / {item.minStockLevel} min
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              style={{ width: `${progress.percent}%` }}
                              className={cn(
                                "h-full rounded-full transition-all",
                                progress.tone === "rose"
                                  ? "bg-rose-500"
                                  : "bg-amber-500",
                              )}
                            />
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <Link
                            href={`/inventory/stock-in?category=${encodeURIComponent(item.category)}`}
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" }),
                              "h-7 rounded-lg border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50",
                            )}
                          >
                            Restock
                          </Link>
                          <Link
                            href={`/purchasing?skuId=${encodeURIComponent(item.id)}`}
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" }),
                              "h-7 rounded-lg border-sky-200 bg-sky-50/60 px-2.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100/70",
                            )}
                          >
                            + PO
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </TabsContent>
            </Tabs>
          </SurfaceSection>

          {/* Bottom Left 2-Up Row: Inventory by Category + School Labs */}
          <div className="grid flex-1 gap-4 md:grid-cols-2">
            <CategoryDistributionCard categories={categoryBreakdown} />

            <SurfaceSection
              title="School Labs"
              icon={<School className="h-3.5 w-3.5" />}
              count={schoolHealth.length}
              bodyClassName="p-0"
              actions={
                <Link
                  href="/schools"
                  className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
                >
                  <span>All schools</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </Link>
              }
            >
              {schoolHealth.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No schools added yet
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {schoolHealth.map((s) => {
                    const healthyPct =
                      s.itemCount > 0
                        ? Math.round((s.healthyCount / s.itemCount) * 100)
                        : 0;
                    const repairPct =
                      s.itemCount > 0
                        ? Math.max(0, 100 - healthyPct)
                        : 0;

                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/75"
                      >
                        <Link
                          href={`/schools/${s.id}`}
                          className="min-w-0 flex-1 space-y-1.5"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium text-slate-800 hover:text-sky-700">
                              {s.name}
                            </span>
                            {s.province ? (
                              <span className="truncate text-[11px] text-slate-400">
                                · {s.province}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <div
                              className="flex h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-slate-100"
                              title={
                                s.itemCount === 0
                                  ? "No equipment deployed"
                                  : `${s.healthyCount} healthy / ${s.inRepairCount} in repair`
                              }
                            >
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
                            <span className="truncate text-[11px] text-slate-400">
                              {s.labCount} {s.labCount === 1 ? "lab" : "labs"} ·{" "}
                              <strong className="font-medium tabular-nums text-slate-600">
                                {s.itemCount}
                              </strong>{" "}
                              {s.itemCount === 1 ? "item" : "items"}
                            </span>
                          </div>
                        </Link>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {s.itemCount === 0 ? (
                            <>
                              <StatusBadge value="NONE" label="Empty" tone="gray" />
                              <Link
                                href={`/deployments/new?schoolId=${encodeURIComponent(s.id)}`}
                                className={cn(
                                  buttonVariants({
                                    variant: "outline",
                                    size: "sm",
                                  }),
                                  "h-6.5 rounded-lg border-sky-200 bg-sky-50/70 px-2 text-[11px] font-semibold text-sky-700 hover:bg-sky-100",
                                )}
                              >
                                Deploy
                              </Link>
                            </>
                          ) : s.inRepairCount > 0 ? (
                            <>
                              <StatusBadge
                                value="IN_REPAIR"
                                label={`${s.inRepairCount} Repair`}
                                tone="amber"
                              />
                              <Link
                                href={`/schools/${s.id}`}
                                aria-label={`Open ${s.name}`}
                                className="p-0.5 text-slate-300 hover:text-slate-600"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Link>
                            </>
                          ) : (
                            <>
                              <StatusBadge
                                value="ACTIVE"
                                label="Healthy"
                                tone="green"
                              />
                              <Link
                                href={`/schools/${s.id}`}
                                aria-label={`Open ${s.name}`}
                                className="p-0.5 text-slate-300 hover:text-slate-600"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Link>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfaceSection>
          </div>
        </div>

        {/* Right Activity Feed (4 cols) */}
        <SurfaceSection
          title="Recent Movements"
          bodyClassName="flex flex-1 flex-col p-0"
          className="flex min-w-0 flex-col lg:col-span-4"
          actions={
            <Link
              href="/audit-log?tab=movements"
              className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
            >
              <span>View all</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            </Link>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Movement type filter">
              {FEED_FILTERS.map((opt) => {
                const active = feedFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFeedFilter(opt.value)}
                    className={cn(
                      "h-6.5 rounded-lg px-2.5 text-[11px] font-medium transition-colors",
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setCollapseSameMinuteIn((prev) => !prev)}
              title="Group consecutive Stock In items from the same minute"
              className={cn(
                "h-6.5 rounded-lg border px-2 text-[10.5px] font-medium transition-colors",
                collapseSameMinuteIn
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
              )}
            >
              {collapseSameMinuteIn ? "Batch In: On" : "Batch In: Off"}
            </button>
          </div>

          {movementGroups.length === 0 ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-xs text-slate-400">
              No movements match this filter in {rangeLabel.toLowerCase()}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto lg:max-h-[760px]">
              {movementGroups.map((group) => (
                <div key={group.key}>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-y border-slate-100 bg-slate-50/90 px-4 py-1.5 text-[11px] font-semibold text-slate-500 backdrop-blur-xs">
                    <span>{group.label}</span>
                    <span className="font-mono text-[10px] font-medium text-slate-400">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.items.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-start justify-between gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-slate-50/60"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge value={m.movementType} />
                            {m.collapsedCount > 1 ? (
                              <span
                                title={m.serialNumbers.join(", ")}
                                className="truncate font-semibold text-slate-800"
                              >
                                {m.item.name}{" "}
                                <span className="font-mono text-emerald-700">
                                  ×{m.quantity}
                                </span>
                              </span>
                            ) : m.componentUnit ? (
                              <Link
                                href={`/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`}
                                className="font-mono font-semibold text-slate-800 hover:text-sky-700 hover:underline"
                              >
                                {m.componentUnit.serialNumber}
                              </Link>
                            ) : (
                              <span className="truncate font-medium text-slate-800">
                                {m.item.name} ×{m.quantity}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-[11px] text-slate-400">
                            {m.fromLocation?.name ?? "Office"} →{" "}
                            {m.toLocation?.name ?? "Consumed"} ·{" "}
                            <span className="font-medium text-slate-600">
                              {m.performedBy.name}
                            </span>
                            {m.note ? ` · ${m.note}` : ""}
                          </p>
                        </div>
                        <div className="shrink-0 text-right text-[11px] tabular-nums text-slate-400">
                          <p>{formatRelativeTime(m.createdAt)}</p>
                          <p className="text-[10px] text-slate-400">
                            {formatDateTime(m.createdAt).slice(11)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceSection>
      </div>
    </div>
  );
}
