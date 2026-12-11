"use client";

import Link from "next/link";
import {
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
  founderImpact,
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
  founderImpact: Array<{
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
        subtitle="Stock valuation and founder summary"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <a
              href="/api/export?type=inventory"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 gap-1.5 px-3 text-xs"
              )}
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              Export CSV
            </a>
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {formatCurrency(reconciled.serializedHqValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {reconciled.serializedHqCount} unit(s) in HQ
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Cpu className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Bulk Value</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
              {formatCurrency(reconciled.bulkHqValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {reconciled.bulkHqCount} pcs in HQ
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Package className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Total HQ Value
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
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
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Item</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">In HQ</TableHead>
              <TableHead className="text-right">Out</TableHead>
              <TableHead className="text-right">Repair</TableHead>
              <TableHead className="text-right">Broken</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Cost</TableHead>
              <TableHead className="text-right">Profit / Loss</TableHead>
              <TableHead className="text-right">HQ Value</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {skuMatrix.map((row, idx) => (
              <TableRow key={row.id} className="h-10 text-xs">
                <TableCell className="text-center font-mono text-slate-400">
                  {idx + 1}
                </TableCell>
                <TableCell className="font-medium text-slate-900">
                  {row.name}
                </TableCell>
                <TableCell className="text-slate-600">
                  {formatCategoryLabel(row.category)}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums">
                  {row.hqQuantity}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-sky-700">
                  {row.schoolQuantity}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-amber-700">
                  {row.repairQuantity}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums text-slate-400">
                  {row.scrappedQuantity}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {row.unitPrice > 0 ? formatCurrency(row.unitPrice) : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {row.schoolQuantity > 0 && row.saleCost !== null
                    ? formatCurrency(row.saleCost)
                    : "—"}
                </TableCell>
                <TableCell className="text-right">
                  <ProfitLossPill
                    diff={row.schoolQuantity > 0 ? row.profitLoss : null}
                  />
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums text-emerald-700">
                  {row.hqValue > 0 ? formatCurrency(row.hqValue) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSection>

      <TableSection title="Founder Summary" count={founderImpact.length}>
        <Table>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Founder</TableHead>
              <TableHead>Organization</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Active Items Out</TableHead>
              <TableHead className="text-right">Total Value</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {founderImpact.map((f, idx) => (
              <TableRow key={f.id} className="h-10 text-xs">
                <TableCell className="text-center font-mono text-slate-400">
                  {idx + 1}
                </TableCell>
                <TableCell className="font-medium text-slate-900">
                  <Link
                    href={`/founders/${f.id}`}
                    className="hover:text-sky-700 hover:underline"
                  >
                    {f.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {f.organization ?? "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {f.deployments}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums text-sky-700">
                  {f.activeOut}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold tabular-nums text-emerald-700">
                  {formatCurrency(f.totalValue)}
                </TableCell>
                <TableCell className="text-right">
                  <Link
                    href={`/founders/${f.id}`}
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
