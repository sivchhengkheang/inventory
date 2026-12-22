"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Search, ShieldCheck, X } from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterTabClassName,
  filterTabTrackClassName,
  gridTableClassName,
  PageHeader,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  DEFAULT_PAGE_SIZE,
  TablePagination,
} from "@/components/shared/table-pagination";
import { buttonVariants } from "@/components/ui/button";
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
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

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
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <a
              href={exportHref}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50"
              )}
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export CSV
            </a>
            <Link
              href="/settings/audit"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50"
              )}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
              Activity Log
            </Link>
          </div>
        }
      />

      <TableSection
        commandBar={
          <>
            <div className={filterTabTrackClassName}>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter("ALL");
                  setPage(1);
                }}
                className={filterTabClassName(typeFilter === "ALL")}
              >
                All
              </button>
              {presentTypes.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setTypeFilter(opt.value);
                    setPage(1);
                  }}
                  className={filterTabClassName(typeFilter === opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search item, S/N, route, staff..."
                className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </>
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
            <Table compact className={gridTableClassName}>
              <TableHeader>
                <TableRow className="h-8.5 bg-transparent">
                  <TableHead className="w-[15%]">Time</TableHead>
                  <TableHead className="w-[12%]">Type</TableHead>
                  <TableHead className="w-[20%]">Item / S/N</TableHead>
                  <TableHead className="w-[21%]">Route</TableHead>
                  <TableHead className="w-[7%]">Qty</TableHead>
                  <TableHead className="w-[14%]">Ref / Note</TableHead>
                  <TableHead className="w-[11%]">By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedMovements.map((m) => {
                  const routeText = `${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Consumed"}`;
                  const noteText =
                    [m.referenceId, m.note].filter(Boolean).join(" · ") || "—";

                  return (
                    <TableRow key={m.id} className="text-xs">
                      <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-slate-500">
                        {formatDateTime(m.createdAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={m.movementType} />
                      </TableCell>
                      <TableCell>
                        <div className="truncate font-medium text-slate-900">
                          {m.item.name}
                        </div>
                        {m.componentUnit ? (
                          <div className="mt-0.5 truncate">
                            <CodePill
                              href={`/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`}
                              className="text-[11px]"
                            >
                              {m.componentUnit.serialNumber}
                            </CodePill>
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell
                        className="truncate text-slate-500"
                        title={routeText}
                      >
                        {routeText}
                      </TableCell>
                      <TableCell className="font-medium tabular-nums">
                        {m.quantity}
                      </TableCell>
                      <TableCell
                        className="truncate text-slate-500"
                        title={noteText === "—" ? undefined : noteText}
                      >
                        {noteText}
                      </TableCell>
                      <TableCell className="truncate font-medium text-slate-700">
                        {m.performedBy.name}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <TablePagination
              start={startIndex + 1}
              end={Math.min(
                startIndex + pagedMovements.length,
                filtered.length,
              )}
              total={filtered.length}
              unitLabel="entries"
              page={safePage}
              totalPages={totalPages}
              pageSize={pageSize}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              onPageChange={setPage}
            />
          </>
        )}
      </TableSection>
    </div>
  );
}
