"use client";

import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  DollarSign,
  Download,
  Package,
  Printer,
  Send,
} from "lucide-react";
import {
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  gridTableClassName,
  gridTableDenseClassName,
  OverviewStrip,
  PageHeader,
  ProfitLossPill,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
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
import { formatCategoryLabel } from "@/lib/categories";
import { cn, formatCurrency, formatSignedCurrency } from "@/lib/utils";
import type { YearlyDeploymentSummary } from "@/lib/year-group";
import type { ReconciledSummary } from "@/modules/inventory/components/stock-levels-view";

export function ReportsView({
  reconciled,
  skuMatrix,
  funderImpact,
  yearlyDeployments = [],
  auditCount,
}: {
  reconciled: ReconciledSummary;
  skuMatrix: Array<{
    id: string;
    name: string;
    category: string;
    trackingMode: string;
    hqQuantity: number;
    schoolQuantity: number;
    repairQuantity: number;
    scrappedQuantity: number;
    unitPrice: number;
    saleCost: number | null;
    profitLoss: number | null;
    hqValue: number;
  }>;
  funderImpact: Array<{
    id: string;
    name: string;
    organization: string | null;
    deployments: number;
    stations: number;
    totalComponents: number;
    activeOut: number;
    totalValue: number;
  }>;
  yearlyDeployments?: YearlyDeploymentSummary[];
  auditCount: number;
}) {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Reports"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
                )}
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export CSV
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  render={<a href="/api/export?type=stock" />}
                  className="text-xs"
                >
                  Stock Balances CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/api/export?type=units" />}
                  className="text-xs"
                >
                  Serialized Units CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/api/export?type=allocations" />}
                  className="text-xs"
                >
                  Deployments CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/api/export?type=service" />}
                  className="text-xs"
                >
                  Service Tickets CSV
                </DropdownMenuItem>
                <DropdownMenuItem
                  render={<a href="/api/export?type=movements" />}
                  className="text-xs"
                >
                  Stock Ledger CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5 text-slate-500" />
              Print
            </Button>
          </div>
        }
      />

      <OverviewStrip
        items={[
          {
            label: "S/N Value",
            value: formatCurrency(reconciled.serializedHqValue),
            sublabel: `${reconciled.serializedHqCount} in stock`,
            icon: <Cpu className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Bulk Value",
            value:
              reconciled.bulkHqCount > 0 && reconciled.bulkHqValue === 0
                ? "Unpriced"
                : formatCurrency(reconciled.bulkHqValue),
            sublabel:
              reconciled.bulkHqCount > 0 && reconciled.bulkHqValue === 0
                ? `${reconciled.bulkHqCount} pcs · missing buy cost`
                : `${reconciled.bulkHqCount} pcs`,
            icon: <Package className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Total Stock Value",
            value: formatCurrency(reconciled.totalHqValue),
            icon: <DollarSign className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
          {
            label: "Out / Logs",
            value: `${reconciled.serializedOutCount + reconciled.bulkOutCount} out`,
            sublabel:
              reconciled.deployedSaleValue > 0
                ? `P/L ${formatSignedCurrency(reconciled.deployedProfitLoss)}`
                : `${reconciled.scrappedCount} broken · ${auditCount} logs`,
            icon: <Send className="h-3.5 w-3.5" />,
            tone: "amber",
          },
        ]}
      />

      <TableSection title="Items Valuation (Current Snapshot)" count={skuMatrix.length}>
        <MobileCardList>
          {skuMatrix.map((row) => (
            <MobileRecordCard key={`m-sku-${row.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900">
                    {row.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatCategoryLabel(row.category)}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-emerald-700">
                  {row.hqValue > 0 ? formatCurrency(row.hqValue) : "—"}
                </span>
              </div>
              <MobileCardMeta>
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  In: {row.hqQuantity}
                </span>
                <span className="font-mono text-sky-700 tabular-nums">
                  Out: {row.schoolQuantity}
                </span>
                {row.repairQuantity > 0 ? (
                  <span className="font-mono text-amber-700 tabular-nums">
                    Repair: {row.repairQuantity}
                  </span>
                ) : null}
                {row.scrappedQuantity > 0 ? (
                  <span className="font-mono text-slate-400 tabular-nums">
                    Broken: {row.scrappedQuantity}
                  </span>
                ) : null}
                {row.schoolQuantity > 0 ? (
                  <ProfitLossPill diff={row.profitLoss} />
                ) : null}
              </MobileCardMeta>
            </MobileRecordCard>
          ))}
        </MobileCardList>
        <div className="hidden md:block">
        <Table compact className={gridTableDenseClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[20%]">Item</TableHead>
              <TableHead className="w-[12%]">Category</TableHead>
              <TableHead className="w-[8%]">In Stock</TableHead>
              <TableHead className="w-[6%]">Out</TableHead>
              <TableHead className="w-[7%]">Repair</TableHead>
              <TableHead className="w-[7%]">Broken</TableHead>
              <TableHead className="w-[9%]">Buy Cost</TableHead>
              <TableHead className="w-[9%]">Sale Price</TableHead>
              <TableHead className="w-[10%]">Profit / Loss</TableHead>
              <TableHead className="w-[12%] text-right">Stock Value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {skuMatrix.map((row) => (
              <TableRow key={row.id} className="text-xs">
                <TableCell className="truncate font-medium text-slate-900">
                  {row.name}
                </TableCell>
                <TableCell className="truncate text-slate-600">
                  {formatCategoryLabel(row.category)}
                </TableCell>
                <TableCell className="font-mono font-semibold tabular-nums">
                  {row.hqQuantity}
                </TableCell>
                <TableCell className="font-mono tabular-nums text-sky-700">
                  {row.schoolQuantity}
                </TableCell>
                <TableCell className="font-mono tabular-nums text-amber-700">
                  {row.repairQuantity}
                </TableCell>
                <TableCell className="font-mono tabular-nums text-slate-400">
                  {row.scrappedQuantity}
                </TableCell>
                <TableCell className="tabular-nums">
                  {row.unitPrice > 0 ? formatCurrency(row.unitPrice) : "—"}
                </TableCell>
                <TableCell className="tabular-nums">
                  {row.saleCost !== null ? formatCurrency(row.saleCost) : "—"}
                </TableCell>
                <TableCell>
                  <ProfitLossPill
                    diff={row.schoolQuantity > 0 ? row.profitLoss : null}
                  />
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums text-emerald-700">
                  {row.hqValue > 0 ? formatCurrency(row.hqValue) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      </TableSection>

      <TableSection title="Funder Summary" count={funderImpact.length}>
        <MobileCardList>
          {funderImpact.map((f) => (
            <MobileRecordCard
              key={`m-f-${f.id}`}
              href={`/funders/${f.id}`}
              showChevron
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-900">
                    {f.name}
                  </p>
                  {f.organization ? (
                    <p className="truncate text-[11px] text-slate-500">
                      {f.organization}
                    </p>
                  ) : null}
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(f.totalValue)}
                </span>
              </div>
              <MobileCardMeta>
                <span className="font-mono tabular-nums">
                  {f.deployments} orders
                </span>
                <span className="font-mono font-semibold text-sky-700 tabular-nums">
                  {f.activeOut} active out
                </span>
              </MobileCardMeta>
            </MobileRecordCard>
          ))}
        </MobileCardList>
        <div className="hidden md:block">
        <Table className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[22%]">Funder</TableHead>
              <TableHead className="w-[30%]">Organization</TableHead>
              <TableHead className="w-[11%]">Orders</TableHead>
              <TableHead className="w-[14%]">Active Items Out</TableHead>
              <TableHead className="w-[13%]">Total Value</TableHead>
              <TableHead className="w-[10%] text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {funderImpact.map((f) => (
              <TableRow key={f.id} className="text-xs">
                <TableCell className="truncate font-medium text-slate-900">
                  <Link
                    href={`/funders/${f.id}`}
                    className="hover:text-sky-700 hover:underline"
                  >
                    {f.name}
                  </Link>
                </TableCell>
                <TableCell className="truncate text-slate-500">
                  {f.organization ?? "—"}
                </TableCell>
                <TableCell className="font-mono tabular-nums">
                  {f.deployments}
                </TableCell>
                <TableCell className="font-mono font-semibold tabular-nums text-sky-700">
                  {f.activeOut}
                </TableCell>
                <TableCell className="font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(f.totalValue)}
                </TableCell>
                <TableCell className="text-right">
                  <Link
                    href={`/funders/${f.id}`}
                    className={rowActionClassName}
                  >
                    View
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </div>
      </TableSection>

      {yearlyDeployments.length > 0 ? (
        <TableSection
          title="Deployments by Year"
          count={yearlyDeployments.length}
        >
          <MobileCardList>
            {yearlyDeployments.map((yr) => (
              <MobileRecordCard
                key={`m-yr-${yr.year}`}
                href={`/deployments?range=year_${yr.year}`}
                showChevron
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                    {yr.year}
                  </p>
                  <span className="shrink-0 font-semibold tabular-nums text-emerald-700">
                    {formatCurrency(yr.totalValue)}
                  </span>
                </div>
                <MobileCardMeta>
                  <span className="font-mono tabular-nums">{yr.orders} orders</span>
                  <span className="font-mono text-sky-700 tabular-nums">
                    School: {yr.schoolOrders}
                  </span>
                  <span className="font-mono text-violet-700 tabular-nums">
                    Sale: {yr.saleOrders}
                  </span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {yr.units} items
                  </span>
                </MobileCardMeta>
              </MobileRecordCard>
            ))}
          </MobileCardList>
          <div className="hidden md:block">
          <Table className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[12%]">Year</TableHead>
                <TableHead className="w-[11%]">Orders</TableHead>
                <TableHead className="w-[11%]">School</TableHead>
                <TableHead className="w-[10%]">Sale</TableHead>
                <TableHead className="w-[10%]">Other</TableHead>
                <TableHead className="w-[13%]">Desks / Sets</TableHead>
                <TableHead className="w-[10%]">Items</TableHead>
                <TableHead className="w-[13%]">Total Value</TableHead>
                <TableHead className="w-[10%] text-right print:hidden">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {yearlyDeployments.map((yr) => (
                <TableRow key={yr.year} className="text-xs">
                  <TableCell className="font-mono font-semibold tabular-nums text-slate-900">
                    {yr.year}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">
                    {yr.orders}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-sky-700">
                    {yr.schoolOrders}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-violet-700">
                    {yr.saleOrders}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-slate-500">
                    {yr.otherOrders}
                  </TableCell>
                  <TableCell className="font-mono tabular-nums text-slate-700">
                    {yr.stations}
                    {yr.miniSets > 0 ? ` · ${yr.miniSets} mini` : ""}
                  </TableCell>
                  <TableCell className="font-mono font-semibold tabular-nums text-slate-800">
                    {yr.units}
                  </TableCell>
                  <TableCell className="font-semibold tabular-nums text-emerald-700">
                    {formatCurrency(yr.totalValue)}
                  </TableCell>
                  <TableCell className="text-right print:hidden">
                    <div className="inline-flex items-center gap-2">
                      <a
                        href={`/api/export?type=allocations&range=year_${yr.year}`}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                      >
                        CSV
                      </a>
                      <Link
                        href={`/deployments?range=year_${yr.year}`}
                        className={rowActionClassName}
                      >
                        View
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </TableSection>
      ) : null}
    </div>
  );
}
