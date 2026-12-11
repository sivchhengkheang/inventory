"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Columns3,
  List,
  Plus,
  Wrench,
} from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { cn, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";

interface TicketRow {
  id: string;
  ticketNo: string;
  status: string;
  decision: string;
  collectedAt: Date | string;
  reportedIssue: string;
  school: { id: string; name: string };
  station: { id: string; stationCode: string } | null;
  componentUnit: {
    id: string;
    serialNumber: string;
    warrantyEnd: Date | string | null;
    item: { sku: string; name: string };
  };
  technician: { name: string } | null;
}

const STATUS_FILTERS = [
  { value: "OPEN", label: "Open" },
  { value: "ALL", label: "All" },
  { value: "COLLECTED", label: "Collected" },
  { value: "INSPECTING", label: "Inspecting" },
  { value: "AWAITING_APPROVAL", label: "School Notified" },
  { value: "IN_REPAIR", label: "In Repair" },
  { value: "READY_FOR_RETURN", label: "Ready" },
  { value: "CLOSED", label: "Closed" },
];

const KANBAN_COLUMNS = [
  {
    key: "intake",
    title: "Received",
    statuses: ["COLLECTED", "INSPECTING"],
    accent: "border-amber-200 bg-amber-50/40",
  },
  {
    key: "approval",
    title: "Waiting OK",
    statuses: ["AWAITING_APPROVAL"],
    accent: "border-sky-200 bg-sky-50/40",
  },
  {
    key: "repair",
    title: "Fixing",
    statuses: ["IN_REPAIR", "APPROVED"],
    accent: "border-indigo-200 bg-indigo-50/40",
  },
  {
    key: "ready",
    title: "Ready",
    statuses: ["READY_FOR_RETURN"],
    accent: "border-emerald-200 bg-emerald-50/40",
  },
  {
    key: "closed",
    title: "Done",
    statuses: ["CLOSED"],
    accent: "border-slate-200 bg-slate-50/60",
  },
];

export function ServiceBoard({ tickets }: { tickets: TicketRow[] }) {
  const [statusFilter, setStatusFilter] = useState("OPEN");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<
    "ticket" | "school" | "status" | "collected" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  function toggleSort(field: "ticket" | "school" | "status" | "collected") {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: tickets.length,
      OPEN: 0,
    };
    for (const t of tickets) {
      if (t.status !== "CLOSED") counts.OPEN += 1;
      counts[t.status] = (counts[t.status] ?? 0) + 1;
    }
    return counts;
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tickets.filter((t) => {
      if (statusFilter === "OPEN" && t.status === "CLOSED") return false;
      if (
        statusFilter !== "ALL" &&
        statusFilter !== "OPEN" &&
        t.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.componentUnit.serialNumber.toLowerCase().includes(q) ||
        t.componentUnit.item.name.toLowerCase().includes(q) ||
        t.school.name.toLowerCase().includes(q) ||
        t.reportedIssue.toLowerCase().includes(q)
      );
    });
    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === "ticket") return a.ticketNo.localeCompare(b.ticketNo) * mult;
      if (sortField === "school") return a.school.name.localeCompare(b.school.name) * mult;
      if (sortField === "status") return a.status.localeCompare(b.status) * mult;
      return (
        (new Date(a.collectedAt).getTime() - new Date(b.collectedAt).getTime()) *
        mult
      );
    });
  }, [tickets, statusFilter, query, sortField, sortDirection]);

  const kanbanBase = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (!q) return true;
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.componentUnit.serialNumber.toLowerCase().includes(q) ||
        t.componentUnit.item.name.toLowerCase().includes(q) ||
        t.school.name.toLowerCase().includes(q) ||
        t.reportedIssue.toLowerCase().includes(q)
      );
    });
  }, [tickets, query]);

  const openCount = statusCounts.OPEN ?? 0;
  const inRepairCount = statusCounts.IN_REPAIR ?? 0;
  const readyCount = statusCounts.READY_FOR_RETURN ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Service Tickets"
        subtitle="Broken items, inspection steps, and return to school"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <Link
              href="/service/new"
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-9 px-4 text-[13px]"
              )}
            >
              <Plus className="h-4 w-4" />
              Collect Faulty
            </Link>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Open Tickets</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-amber-700">
              {openCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Active workshop queue
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Clock className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">In Repair</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {inRepairCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Currently on bench
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Wrench className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Ready to Return
            </p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {readyCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Passed QC testing
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </div>
      </div>

      <TableSection
        filterBar={
          <div className="flex w-full flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ticket, serial, item, school..."
                className="h-9 w-64 text-[13px] sm:w-80"
              />
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      viewMode === "list"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    <List className="h-3.5 w-3.5" />
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("kanban")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      viewMode === "kanban"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    Kanban
                  </button>
                </div>
                <span className="text-[13px] text-slate-500">
                  <strong className="font-mono font-medium text-slate-700">
                    {viewMode === "kanban"
                      ? kanbanBase.length
                      : filtered.length}
                  </strong>{" "}
                  {(viewMode === "kanban" ? kanbanBase.length : filtered.length) ===
                  1
                    ? "ticket"
                    : "tickets"}
                </span>
              </div>
            </div>

            {viewMode === "list" ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                {STATUS_FILTERS.map((s) => {
                  const count = statusCounts[s.value] ?? 0;
                  if (
                    s.value !== "OPEN" &&
                    s.value !== "ALL" &&
                    count === 0 &&
                    statusFilter !== s.value
                  ) {
                    return null;
                  }
                  const active = statusFilter === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setStatusFilter(s.value)}
                      className={filterPillClassName(active)}
                    >
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        }
      >
        {viewMode === "kanban" ? (
          <div className="grid gap-3 p-4 md:grid-cols-5">
            {KANBAN_COLUMNS.map((col) => {
              const colTickets = kanbanBase.filter((t) =>
                col.statuses.includes(t.status)
              );
              return (
                <div
                  key={col.key}
                  className={cn(
                    "flex flex-col rounded-xl border p-2.5",
                    col.accent
                  )}
                >
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                      {col.title}
                    </span>
                    <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                      {colTickets.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {colTickets.length === 0 ? (
                      <p className="py-6 text-center text-[11px] text-slate-400">
                        No tickets
                      </p>
                    ) : (
                      colTickets.map((t) => (
                        <Link
                          key={t.id}
                          href={`/service/${t.id}`}
                          className="block rounded-lg border border-white bg-white p-2.5 text-xs shadow-xs transition hover:border-sky-300"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="whitespace-nowrap font-mono font-semibold text-sky-700">
                              {t.ticketNo}
                            </span>
                            <StatusBadge value={t.status} />
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-slate-600">
                            {t.componentUnit.serialNumber}
                          </p>
                          <p className="mt-0.5 truncate font-medium text-slate-800">
                            {t.school.name}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                            {t.reportedIssue}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                            <span>{t.technician?.name ?? "Unassigned"}</span>
                            <span className=""tabular-nums >
                              {formatDate(t.collectedAt)}
                            </span>
                          </div>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Wrench}
              title={
                query.trim() || statusFilter !== "OPEN"
                  ? "No service tickets match"
                  : "No open service tickets"
              }
            />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-10 text-center">No.</TableHead>
                <SortableTableHead
                  label="Ticket"
                  active={sortField === "ticket"}
                  direction={sortDirection}
                  onSort={() => toggleSort("ticket")}
                />
                <TableHead>Item / S/N</TableHead>
                <SortableTableHead
                  label="School"
                  active={sortField === "school"}
                  direction={sortDirection}
                  onSort={() => toggleSort("school")}
                />
                <TableHead>Warranty</TableHead>
                <SortableTableHead
                  label="Status"
                  active={sortField === "status"}
                  direction={sortDirection}
                  onSort={() => toggleSort("status")}
                />
                <TableHead>Tech</TableHead>
                <SortableTableHead
                  label="Collected"
                  active={sortField === "collected"}
                  direction={sortDirection}
                  onSort={() => toggleSort("collected")}
                />
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t, idx) => {
                const warranty = formatWarrantySummary(
                  t.componentUnit.warrantyEnd
                    ? new Date(t.componentUnit.warrantyEnd)
                    : null
                );
                return (
                  <TableRow key={t.id} className="h-11 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <CodePill
                        href={`/service/${t.id}`}
                        className="px-1.5 py-0.5 text-[10.5px]"
                      >
                        {t.ticketNo}
                      </CodePill>
                    </TableCell>
                    <TableCell className="max-w-[145px]">
                      <div className="truncate font-semibold text-slate-900">
                        {t.componentUnit.item.name}
                      </div>
                      <div className="mt-0.5">
                        <CodePill
                          href={`/inventory/units/${encodeURIComponent(t.componentUnit.serialNumber)}`}
                          className="px-1.5 py-0 text-[10.5px]"
                        >
                          {t.componentUnit.serialNumber}
                        </CodePill>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[115px] truncate text-slate-700">
                      {t.school.name}
                    </TableCell>
                    <TableCell>
                      {t.componentUnit.warrantyEnd ? (
                        <StatusBadge
                          value={warranty.valid ? "VALID" : "EXPIRED"}
                          label={warranty.label}
                          tone={warranty.valid ? "green" : "red"}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={t.status} />
                    </TableCell>
                    <TableCell className="max-w-[90px] truncate text-muted-foreground">
                      {t.technician?.name ?? "Unassigned"}
                    </TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-muted-foreground">
                      {formatDate(t.collectedAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/service/${t.id}`}
                        className={rowActionClassName}
                      >
                        View
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>
    </div>
  );
}
