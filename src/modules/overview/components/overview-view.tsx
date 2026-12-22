"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  ChevronDown,
  ChevronRight,
  Download,
  Plus,
  Send,
  Wrench,
} from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import {
  OverviewStrip,
  PageHeader,
  SurfaceSection,
} from "@/components/shared/page-palette";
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
import { buildExportHref } from "@/lib/export-url";
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils";

interface OverviewProps {
  rangeLabel: string;
  stats: {
    inStockUnits: number;
    inStockBulk: number;
    allocatedUnits: number;
    deployedSchoolsCount: number;
    deployedLabsCount: number;
    openTicketsCount: number;
    lowStockCount: number;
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
  }>;
  recentMovements: Array<{
    id: string;
    movementType: string;
    quantity: number;
    note: string | null;
    createdAt: Date | string;
    item: { name: string };
    componentUnit: { id: string; serialNumber: string } | null;
    fromLocation: { name: string } | null;
    toLocation: { name: string } | null;
    performedBy: { name: string };
  }>;
  schoolHealth: Array<{
    id: string;
    name: string;
    province: string | null;
    labCount: number;
    itemCount: number;
    inRepairCount: number;
  }>;
}

export function OverviewView({
  rangeLabel,
  stats,
  pendingInspection,
  needSchoolNotice,
  lowStockSkus,
  recentMovements,
  schoolHealth,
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
  const movementsExportHref = buildExportHref("movements", searchParams);
  const allocationsExportHref = buildExportHref("allocations", searchParams);
  const serviceExportHref = buildExportHref("service", searchParams);
  const unitsExportHref = buildExportHref("units", searchParams);

  const stripItems = [
    {
      label: "In Stock",
      sublabel: `${stats.inStockBulk} bulk`,
      value: stats.inStockUnits.toLocaleString(),
      href: "/inventory",
      icon: <Boxes className="h-3.5 w-3.5" />,
      tone: "slate" as const,
    },
    {
      label: "Items Out",
      sublabel: `${stats.deployedSchoolsCount} school · ${stats.deployedLabsCount} lab`,
      value: stats.allocatedUnits.toLocaleString(),
      href: "/schools",
      icon: <Send className="h-3.5 w-3.5" />,
      tone: "sky" as const,
    },
    {
      label: "Open Service",
      sublabel: "workshop",
      value: stats.openTicketsCount.toLocaleString(),
      href: "/service",
      icon: <Wrench className="h-3.5 w-3.5" />,
      tone: "amber" as const,
    },
    {
      label: "Low Stock",
      sublabel: "below min",
      value: stats.lowStockCount.toLocaleString(),
      href: "/inventory",
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      tone: "emerald" as const,
      alert: stats.lowStockCount > 0,
    },
  ];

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
                  "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50"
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
            <Link
              href="/inventory/stock-in"
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              Stock In
            </Link>
          </div>
        }
      />

      <OverviewStrip items={stripItems} />

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-4 lg:col-span-3">
          <SurfaceSection
            title="Needs Action"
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
                    className="h-7 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    Inspect
                  </TabsTrigger>
                  <TabsTrigger
                    value="notify"
                    className="h-7 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    Notify School
                  </TabsTrigger>
                  <TabsTrigger
                    value="low"
                    className="h-7 rounded-lg px-3 text-xs font-medium data-active:bg-white data-active:font-semibold data-active:text-sky-700 data-active:shadow-xs"
                  >
                    Low Stock
                  </TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="inspect" className="mt-0 divide-y divide-slate-100">
                {pendingInspection.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Nothing waiting to inspect
                  </p>
                ) : (
                  pendingInspection.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-slate-50/75"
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
                      <span className="shrink-0 tabular-nums text-[11px] text-slate-400">
                        {formatRelativeTime(t.collectedAt)}
                      </span>
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="notify" className="mt-0 divide-y divide-slate-100">
                {needSchoolNotice.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No schools waiting notice
                  </p>
                ) : (
                  needSchoolNotice.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-slate-50/75"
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
                  <p className="py-8 text-center text-xs text-slate-400">
                    All stock levels look good
                  </p>
                ) : (
                  lowStockSkus.map((item) => (
                    <Link
                      key={item.id}
                      href={`/inventory/stock-in?category=${item.category}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-slate-50/75"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-slate-800">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono font-medium text-rose-600 tabular-nums">
                        {item.hqQuantity} / {item.minStockLevel} min
                      </span>
                    </Link>
                  ))
                )}
              </TabsContent>
            </Tabs>
          </SurfaceSection>

          <SurfaceSection
            title="School Labs"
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
                {schoolHealth.map((s) => (
                  <Link
                    key={s.id}
                    href={`/schools/${s.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-slate-50/75"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-slate-800">
                          {s.name}
                        </span>
                        {s.province ? (
                          <span className="truncate text-[11px] text-slate-400">
                            · {s.province}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {s.labCount} {s.labCount === 1 ? "lab" : "labs"} ·{" "}
                        <span className="font-medium tabular-nums text-slate-600">
                          {s.itemCount}
                        </span>{" "}
                        {s.itemCount === 1 ? "item" : "items"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {s.itemCount === 0 ? (
                        <StatusBadge value="NONE" label="Empty" tone="gray" />
                      ) : s.inRepairCount > 0 ? (
                        <StatusBadge
                          value="IN_REPAIR"
                          label={`${s.inRepairCount} In Repair`}
                          tone="red"
                        />
                      ) : (
                        <StatusBadge
                          value="ACTIVE"
                          label="Healthy"
                          tone="green"
                        />
                      )}
                      <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </SurfaceSection>
        </div>

        <SurfaceSection
          title="Recent Movements"
          bodyClassName="p-0"
          className="min-w-0 lg:col-span-2"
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
          {recentMovements.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              No movements in {rangeLabel.toLowerCase()}
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentMovements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={m.movementType} />
                      {m.componentUnit ? (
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
                    <p>{formatDateTime(m.createdAt)}</p>
                    <p className="text-[10px] text-slate-400">
                      {formatRelativeTime(m.createdAt)}
                    </p>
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
