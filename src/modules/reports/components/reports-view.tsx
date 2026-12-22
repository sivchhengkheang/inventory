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
import type { ReconciledSummary } from "@/modules/inventory/components/stock-levels-view";

export function ReportsView({
  reconciled,
  skuMatrix,
  funderImpact,
  auditCount,
}: {
  reconciled: ReconciledSummary;
  skuMatrix: Array<{
    id: string;
    sku: string;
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
                  render={<a href="/api/export?type=inventory" />}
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
            value: formatCurrency(reconciled.bulkHqValue),
            sublabel: `${reconciled.bulkHqCount} pcs`,
            icon: <Package className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Total Stock Value",
            value: formatCurrency(reconciled.totalHqValue),
            sublabel: "S/N + bulk",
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

      <TableSection title="Items Valuation" count={skuMatrix.length}>
        <Table compact className={gridTableDenseClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[20%]">Item</TableHead>
              <TableHead className="w-[12%]">Category</TableHead>
              <TableHead className="w-[8%]">In Stock</TableHead>
              <TableHead className="w-[6%]">Out</TableHead>
              <TableHead className="w-[7%]">Repair</TableHead>
              <TableHead className="w-[7%]">Broken</TableHead>
              <TableHead className="w-[9%]">Price</TableHead>
              <TableHead className="w-[9%]">Cost</TableHead>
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
      </TableSection>

      <TableSection title="Funder Summary" count={funderImpact.length}>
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
      </TableSection>
    </div>
  );
}
