"use client";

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
import { PageHeader, SurfaceSection } from "@/components/shared/page-palette";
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
    componentUnit: { serialNumber: string; item: { sku: string } };
  }>;
  needSchoolNotice: Array<{
    id: string;
    ticketNo: string;
    decision: string;
    recipientName?: string | null;
    school: { name: string } | null;
    componentUnit: { serialNumber: string; item: { sku: string } };
  }>;
  lowStockSkus: Array<{
    id: string;
    sku: string;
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
    item: { sku: string; name: string };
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
  const movementsExportHref = buildExportHref("movements", searchParams);
  const allocationsExportHref = buildExportHref("allocations", searchParams);
  const serviceExportHref = buildExportHref("service", searchParams);
  const unitsExportHref = buildExportHref("units", searchParams);

  const tiles = [
    {
      label: "In Stock",
      sublabel: `${stats.inStockBulk} bulk · Ready`,
      value: stats.inStockUnits,
      href: "/inventory",
      icon: Boxes,
      tone: "slate" as const,
      alert: false,
    },
    {
      label: "Items Out",
      sublabel: `${stats.deployedSchoolsCount} school(s) · ${stats.deployedLabsCount} lab(s)`,
      value: stats.allocatedUnits,
      href: "/schools",
      icon: Send,
      tone: "sky" as const,
      alert: false,
    },
    {
      label: "Open Service",
      sublabel: "Workshop queue",
      value: stats.openTicketsCount,
      href: "/service",
      icon: Wrench,
      tone: "amber" as const,
      alert: false,
    },
    {
      label: "Low Stock",
      sublabel: "Below minimum",
      value: stats.lowStockCount,
      href: "/inventory",
      icon: AlertTriangle,
      tone: "emerald" as const,
      alert: stats.lowStockCount > 0,
    },
  ];

  const iconToneMap = {
    slate: "bg-slate-100 text-slate-700",
    sky: "bg-sky-50 text-sky-600",
    amber: "bg-amber-50 text-amber-600",
    emerald: "bg-emerald-50 text-emerald-600",
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Overview"
        subtitle="Main stock, school labs, workshop tickets, and recent activity"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-9 gap-1.5 px-3 text-xs"
                )}
                data-testid="overview-export-menu"
              >
                <Download className="h-3.5 w-3.5" />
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
                "h-9 px-3.5 text-xs"
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              Stock In
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.label}
              href={tile.href}
              className={cn(
                "clay-surface group flex flex-col gap-3 rounded-2xl border border-white/85 p-4",
                tile.alert && "border-rose-200/80"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] font-medium text-slate-500">{tile.label}</p>
                <span
                  className={cn(
                    "ui-icon-well flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                    tile.alert ? "bg-rose-50 text-rose-600" : iconToneMap[tile.tone]
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="flex items-end justify-between gap-2">
                <div>
                  <p
                    className={cn(
                      "text-[26px] leading-none font-semibold tracking-tight tabular-nums",
                      tile.alert ? "text-rose-600" : "text-slate-900"
                    )}
                  >
                    {tile.value.toLocaleString()}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500">{tile.sublabel}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-3">
          <SurfaceSection
            title="Needs Action"
            actions={
              <span className="ui-count-chip rounded-full bg-slate-100/90 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {rangeLabel}
              </span>
            }
          >
            <Tabs
              defaultValue={
                pendingInspection.length > 0
                  ? "inspect"
                  : needSchoolNotice.length > 0
                    ? "notify"
                    : lowStockSkus.length > 0
                      ? "low"
                      : "inspect"
              }
              className="space-y-3"
            >
              <TabsList>
                <TabsTrigger value="inspect">
                  Inspect
                </TabsTrigger>
                <TabsTrigger value="notify">
                  Notify School
                </TabsTrigger>
                <TabsTrigger value="low">
                  Low Stock
                </TabsTrigger>
              </TabsList>

              <TabsContent value="inspect" className="space-y-2">
                {pendingInspection.length === 0 ? (
                  <p className="clay-inset rounded-xl py-5 text-center text-xs text-muted-foreground">
                    Nothing waiting to inspect
                  </p>
                ) : (
                  pendingInspection.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-sky-50/60"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-semibold text-sky-600">
                          {t.ticketNo}
                        </span>
                        <span className="font-mono text-slate-700">
                          {t.componentUnit.serialNumber}
                        </span>
                        <span className="truncate text-muted-foreground">
                          · {t.school?.name ?? t.recipientName ?? "External"}
                        </span>
                      </div>
                      <span className="tabular-nums shrink-0 text-[11px] text-muted-foreground">
                        {formatRelativeTime(t.collectedAt)}
                      </span>
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="notify" className="space-y-2">
                {needSchoolNotice.length === 0 ? (
                  <p className="clay-inset rounded-xl py-5 text-center text-xs text-muted-foreground">
                    No schools waiting notice
                  </p>
                ) : (
                  needSchoolNotice.map((t) => (
                    <Link
                      key={t.id}
                      href={`/service/${t.id}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-sky-50/60"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono font-semibold text-sky-600">
                          {t.ticketNo}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {t.school?.name ?? t.recipientName ?? "External"} ·{" "}
                          {t.componentUnit.serialNumber}
                        </span>
                      </div>
                      <StatusBadge value={t.decision} />
                    </Link>
                  ))
                )}
              </TabsContent>

              <TabsContent value="low" className="space-y-2">
                {lowStockSkus.length === 0 ? (
                  <p className="clay-inset rounded-xl py-5 text-center text-xs text-muted-foreground">
                    All stock levels look good
                  </p>
                ) : (
                  lowStockSkus.map((item) => (
                    <Link
                      key={item.id}
                      href={`/inventory/stock-in?category=${item.category}`}
                      className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-sky-50/60"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono text-rose-600 tabular-nums">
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
            count={schoolHealth.length}
            actions={
              <Link
                href="/schools"
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                All schools
              </Link>
            }
          >
            {schoolHealth.length === 0 ? (
              <p className="clay-inset rounded-xl py-4 text-center text-xs text-muted-foreground">
                No schools added yet
              </p>
            ) : (
              <div className="space-y-2">
                {schoolHealth.map((s) => (
                  <Link
                    key={s.id}
                    href={`/schools/${s.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-xs transition-colors hover:bg-sky-50/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-slate-900">
                          {s.name}
                        </span>
                        {s.province ? (
                          <span className="truncate text-[11px] text-muted-foreground">
                            · {s.province}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {s.labCount} {s.labCount === 1 ? "lab" : "labs"} ·{" "}
                        <span className="tabular-nums font-medium text-slate-700">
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
                          label="All Good"
                          tone="green"
                        />
                      )}
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </SurfaceSection>
        </div>

        <SurfaceSection
          title="Recent Movements"
          count={recentMovements.length}
          className="lg:col-span-2"
          actions={
            <Link
              href="/settings/audit?tab=movements"
              className="text-xs font-medium text-sky-700 hover:underline"
            >
              View all
            </Link>
          }
        >
          {recentMovements.length === 0 ? (
            <p className="clay-inset rounded-xl py-8 text-center text-xs text-muted-foreground">
              No movements in {rangeLabel.toLowerCase()}
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentMovements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2 text-xs last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={m.movementType} />
                      {m.componentUnit ? (
                        <Link
                          href={`/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`}
                          className="font-mono font-medium text-sky-700 hover:underline"
                        >
                          {m.componentUnit.serialNumber}
                        </Link>
                      ) : (
                        <span className="font-medium text-zinc-900">
                          {m.item.name} ×{m.quantity}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {m.fromLocation?.name ?? "Office"} →{" "}
                      {m.toLocation?.name ?? "Consumed"} ·{" "}
                      <span className="font-medium text-slate-700">
                        {m.performedBy.name}
                      </span>
                      {m.note ? ` · ${m.note}` : ""}
                    </p>
                  </div>
                  <div className="tabular-nums shrink-0 text-right text-[11px] text-muted-foreground">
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
