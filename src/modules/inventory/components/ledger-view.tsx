"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, ShieldCheck } from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatDateTime } from "@/lib/utils";

interface MovementRow {
  id: string;
  movementType: string;
  quantity: number;
  referenceId: string | null;
  note: string | null;
  createdAt: Date | string;
  item: { sku: string; name: string };
  componentUnit: { id: string; serialNumber: string } | null;
  fromLocation: { name: string; code: string } | null;
  toLocation: { name: string; code: string } | null;
  performedBy: { name: string };
}

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  IN: "Stock In",
  DEPLOY_OUT: "Deploy Out",
  COLLECT_IN: "Collect In",
  REPAIR_CONSUME: "Repair Part",
  WARRANTY_REPLACE_OUT: "Warranty Out",
  RETURN_TO_SCHOOL: "Return School",
  SALVAGE_IN: "Salvage In",
  TRANSFER: "Transfer",
  ADJUSTMENT: "Adjust",
  SCRAP: "Broken",
};

function formatMovementLabel(type: string): string {
  return (
    MOVEMENT_TYPE_LABELS[type] ??
    type
      .toLowerCase()
      .split("_")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}

export function LedgerView({ movements }: { movements: MovementRow[] }) {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const exportQuery = new URLSearchParams();
  const r = searchParams.get("range");
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (r) exportQuery.set("range", r);
  if (from) exportQuery.set("from", from);
  if (to) exportQuery.set("to", to);
  const qs = exportQuery.toString();
  const exportHref = qs
    ? `/api/export?type=movements&${qs}`
    : "/api/export?type=movements";

  const presentTypes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of movements) {
      counts.set(m.movementType, (counts.get(m.movementType) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([type, count]) => ({
      value: type,
      label: formatMovementLabel(type),
      count,
    }));
  }, [movements]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter !== "ALL" && m.movementType !== typeFilter) return false;
      if (!q) return true;
      return (
        m.item.sku.toLowerCase().includes(q) ||
        m.item.name.toLowerCase().includes(q) ||
        (m.componentUnit?.serialNumber ?? "").toLowerCase().includes(q) ||
        (m.fromLocation?.name ?? "").toLowerCase().includes(q) ||
        (m.toLocation?.name ?? "").toLowerCase().includes(q) ||
        (m.referenceId ?? "").toLowerCase().includes(q) ||
        (m.note ?? "").toLowerCase().includes(q) ||
        m.performedBy.name.toLowerCase().includes(q)
      );
    });
  }, [movements, typeFilter, query]);

  const effectiveSize =
    pageSize <= 0 ? Math.max(1, filtered.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filtered.length / effectiveSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * effectiveSize;
  const pagedMovements = filtered.slice(startIndex, startIndex + effectiveSize);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Movement Log"
        subtitle="All stock in, sent out, repair, and adjustment records"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <a
              href={exportHref}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 gap-1.5 px-3 text-xs"
              )}
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              Export CSV
            </a>
            <Link
              href="/settings/audit"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 gap-1.5 px-3 text-xs"
              )}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Activity Log
            </Link>
          </div>
        }
      />

      <TableSection
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search item, S/N, route, staff, note..."
                className="h-9 w-64 text-[13px] sm:w-72"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter("ALL");
                    setPage(1);
                  }}
                  className={filterPillClassName(typeFilter === "ALL")}
                >
                  <span>All</span>
                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      typeFilter === "ALL" ? "text-sky-100" : "text-slate-400"
                    )}
                  >
                    {movements.length}
                  </span>
                </button>
                {presentTypes.map((opt) => {
                  const active = typeFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setTypeFilter(opt.value);
                        setPage(1);
                      }}
                      className={filterPillClassName(active)}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={cn(
                          "font-mono text-xs tabular-nums",
                          active ? "text-sky-100" : "text-slate-400"
                        )}
                      >
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "entry" : "entries"}
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={ShieldCheck}
              title={
                query.trim() || typeFilter !== "ALL"
                  ? "No movements match this filter"
                  : "No movements recorded"
              }
            />
          </div>
        ) : (
          <>
            <Table className="[&_[data-slot=table-head]]:px-2.5 [&_[data-slot=table-cell]]:px-2.5">
              <TableHeader>
                <TableRow className="h-9 text-xs">
                  <TableHead className="w-10 text-center">No.</TableHead>
                  <TableHead className="w-[126px]">Time</TableHead>
                  <TableHead className="w-[100px]">Type</TableHead>
                  <TableHead>Item / S/N</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead className="w-11 text-right">Qty</TableHead>
                  <TableHead>Ref / Note</TableHead>
                  <TableHead className="w-[108px]">By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedMovements.map((m, idx) => {
                  const routeText = `${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Consumed"}`;
                  const noteText =
                    [m.referenceId, m.note].filter(Boolean).join(" · ") || "—";

                  return (
                    <TableRow key={m.id} className="h-10 text-xs">
                      <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                        {startIndex + idx + 1}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                        {formatDateTime(m.createdAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={m.movementType} />
                      </TableCell>
                      <TableCell className="min-w-0 max-w-[170px]">
                        <div className="truncate font-medium text-slate-900">
                          {m.item.name}
                        </div>
                        {m.componentUnit ? (
                          <div className="mt-0.5">
                            <CodePill
                              href={`/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`}
                              className="px-1.5 py-0 text-[10.5px]"
                            >
                              {m.componentUnit.serialNumber}
                            </CodePill>
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell
                        className="max-w-[165px] truncate text-muted-foreground"
                        title={routeText}
                      >
                        {routeText}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums">
                        {m.quantity}
                      </TableCell>
                      <TableCell
                        className="max-w-[165px] truncate text-muted-foreground"
                        title={noteText === "—" ? undefined : noteText}
                      >
                        {noteText}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-medium text-slate-700">
                        {m.performedBy.name}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 text-xs text-slate-600">
              <span>
                Showing{" "}
                <strong className="font-mono text-slate-900">
                  {startIndex + 1}–
                  {Math.min(startIndex + pagedMovements.length, filtered.length)}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-slate-900">
                  {filtered.length}
                </strong>{" "}
                entries
              </span>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-500">Rows:</span>
                  {[25, 50, 100, 0].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => {
                        setPageSize(size);
                        setPage(1);
                      }}
                      className={cn(
                        "rounded px-2 py-0.5 font-mono text-xs transition-colors",
                        pageSize === size
                          ? "bg-sky-600 font-semibold text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      )}
                    >
                      {size === 0 ? "All" : size}
                    </button>
                  ))}
                </div>

                {totalPages > 1 ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </Button>
                    <span className="px-1 font-mono tabular-nums">
                      {safePage} / {totalPages}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={safePage >= totalPages}
                      onClick={() =>
                        setPage((p) => Math.min(totalPages, p + 1))
                      }
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </>
        )}
      </TableSection>
    </div>
  );
}
