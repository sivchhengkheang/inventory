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
        subtitle="Stock valuation and funder summary"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-9 gap-1.5 px-3 text-xs",
                )}
              >
                <Download className="h-3.5 w-3.5 text-sky-600" />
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
              className="h-9 gap-1.5 px-3 text-xs"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">S/N Value</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {formatCurrency(reconciled.serializedHqValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {reconciled.serializedHqCount} unit(s) in stock
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Cpu className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Bulk Value</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {formatCurrency(reconciled.bulkHqValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {reconciled.bulkHqCount} pcs in stock
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Package className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Stock Value</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {formatCurrency(reconciled.totalHqValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              S/N + Bulk combined
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <DollarSign className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Out / Logs</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {reconciled.serializedOutCount + reconciled.bulkOutCount} out
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {reconciled.deployedSaleValue > 0
                ? `Sale P/L: ${formatSignedCurrency(reconciled.deployedProfitLoss)}`
                : `${reconciled.scrappedCount} broken · ${auditCount} logs`}
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Send className="h-4 w-4" />
          </span>
        </div>
      </div>

      <TableSection title="Items Valuation" count={skuMatrix.length}>
        <Table compact>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead>Item</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>In Stock</TableHead>
              <TableHead>Out</TableHead>
              <TableHead>Repair</TableHead>
              <TableHead>Broken</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Cost</TableHead>
              <TableHead>Profit / Loss</TableHead>
              <TableHead>Stock Value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {skuMatrix.map((row) => (
              <TableRow key={row.id} className="h-10 text-xs">
                <TableCell className="font-medium text-slate-900">
                  {row.name}
                </TableCell>
                <TableCell className="text-slate-600">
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
                <TableCell className="font-semibold tabular-nums text-emerald-700">
                  {row.hqValue > 0 ? formatCurrency(row.hqValue) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSection>

      <TableSection title="Funder Summary" count={funderImpact.length}>
        <Table>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead>Funder</TableHead>
              <TableHead>Organization</TableHead>
              <TableHead>Orders</TableHead>
              <TableHead>Active Items Out</TableHead>
              <TableHead>Total Value</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {funderImpact.map((f) => (
              <TableRow key={f.id} className="h-10 text-xs">
                <TableCell className="font-medium text-slate-900">
                  <Link
                    href={`/funders/${f.id}`}
                    className="hover:text-sky-700 hover:underline"
                  >
                    {f.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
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
                <TableCell>
                  <Link
                    href={`/funders/${f.id}`}
                    className={rowActionClassName}
                  >
                    View
                    <ChevronRight className="h-3.5 w-3.5" />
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
