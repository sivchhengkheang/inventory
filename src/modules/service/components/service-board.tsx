"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ChevronRight,
  Columns3,
  Download,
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
import { buildExportHref } from "@/lib/export-url";
import { cn, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  resolveTicketStage,
  type ServiceStepCounts,
} from "@/modules/service/service-workflow";

interface TicketRow {
  id: string;
  ticketNo: string;
  status: string;
  decision: string;
  collectedAt: Date | string;
  schoolNotifiedAt: Date | string | null;
  cancelledAt?: Date | string | null;
  reportedIssue: string;
  recipientName?: string | null;
  school: { id: string; name: string } | null;
  station: { id: string; stationCode: string } | null;
  originLocation?: { id: string; name: string } | null;
  componentUnit: {
    id: string;
    serialNumber: string;
    warrantyEnd: Date | string | null;
    item: { sku: string; name: string };
    deployment?: { allocationType: string; deploymentNo: string } | null;
  };
  technician: { id?: string; name: string } | null;
}

type StageFilterKey = "ALL" | "INSPECT" | "NOTIFY" | "REPAIR" | "RETURN";

const STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "OPEN", label: "Open" },
  { value: "CLOSED", label: "Closed" },
  { value: "CANCELLED", label: "Cancelled" },
];

const KANBAN_COLUMNS = [
  {
    key: "INSPECT",
    title: "Inspect",
    href: "/service/inspect",
    accent: "border-amber-200 bg-amber-50/40",
  },
  {
    key: "NOTIFY",
    title: "Notify",
    href: "/service/notify",
    accent: "border-sky-200 bg-sky-50/40",
  },
  {
    key: "REPAIR",
    title: "Repair & Test",
    href: "/service/repair",
    accent: "border-indigo-200 bg-indigo-50/40",
  },
  {
    key: "RETURN",
    title: "Return",
    href: "/service/return",
    accent: "border-emerald-200 bg-emerald-50/40",
  },
  {
    key: "CLOSED",
    title: "Done",
    href: "/service",
    accent: "border-slate-200 bg-slate-50/60",
  },
] as const;

function getTicketHolder(t: TicketRow): string {
  return (
    t.school?.name ?? t.recipientName ?? t.originLocation?.name ?? "External"
  );
}

export function ServiceBoard({
  tickets,
}: {
  tickets: TicketRow[];
  stepCounts?: ServiceStepCounts;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [stageFilter, setStageFilter] = useState<StageFilterKey>("ALL");
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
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

  function toggleStageCard(stage: Exclude<StageFilterKey, "ALL">) {
    setStageFilter((prev) => {
      const next = prev === stage ? "ALL" : stage;
      if (next !== "ALL") setStatusFilter("OPEN");
      else setStatusFilter("ALL");
      return next;
    });
  }

  const counts = useMemo(() => {
    let inspect = 0;
    let notify = 0;
    let repair = 0;
    let returnReady = 0;
    let closed = 0;
    let cancelled = 0;
    let open = 0;

    for (const t of tickets) {
      if (t.cancelledAt) {
        cancelled += 1;
        continue;
      }
      const st = resolveTicketStage(t);
      if (st === "CLOSED") {
        closed += 1;
        continue;
      }
      open += 1;
      if (st === "INSPECT") inspect += 1;
      else if (st === "NOTIFY") notify += 1;
      else if (st === "REPAIR") repair += 1;
      else if (st === "RETURN") returnReady += 1;
    }

    return {
      ALL: tickets.length,
      OPEN: open,
      CLOSED: closed,
      CANCELLED: cancelled,
      INSPECT: inspect,
      NOTIFY: notify,
      REPAIR: repair,
      RETURN: returnReady,
    };
  }, [tickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tickets.filter((t) => {
      const stage = resolveTicketStage(t);
      if (statusFilter === "OPEN" && (stage === "CLOSED" || t.cancelledAt)) {
        return false;
      }
      if (
        statusFilter === "CLOSED" &&
        (Boolean(t.cancelledAt) || t.status !== "CLOSED")
      ) {
        return false;
      }
      if (statusFilter === "CANCELLED" && !t.cancelledAt) return false;
      if (stageFilter !== "ALL" && stage !== stageFilter) return false;

      if (!q) return true;
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.componentUnit.serialNumber.toLowerCase().includes(q) ||
        t.componentUnit.item.name.toLowerCase().includes(q) ||
        getTicketHolder(t).toLowerCase().includes(q) ||
        t.reportedIssue.toLowerCase().includes(q)
      );
    });

    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === "ticket") return a.ticketNo.localeCompare(b.ticketNo) * mult;
      if (sortField === "school") {
        return getTicketHolder(a).localeCompare(getTicketHolder(b)) * mult;
      }
      if (sortField === "status") {
        const sa = a.cancelledAt ? "CANCELLED" : a.status;
        const sb = b.cancelledAt ? "CANCELLED" : b.status;
        return sa.localeCompare(sb) * mult;
      }
      return (
        (new Date(a.collectedAt).getTime() - new Date(b.collectedAt).getTime()) *
        mult
      );
    });
  }, [tickets, statusFilter, stageFilter, query, sortField, sortDirection]);

  const stageLinks: Array<{
    key: Exclude<StageFilterKey, "ALL">;
    label: string;
    count: number;
  }> = [
    { key: "INSPECT", label: "Inspect", count: counts.INSPECT },
    { key: "NOTIFY", label: "Notify", count: counts.NOTIFY },
    { key: "REPAIR", label: "Repair & Test", count: counts.REPAIR },
    { key: "RETURN", label: "Return", count: counts.RETURN },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title="Service"
        subtitle="Track broken units from receive to return"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <a
              href={buildExportHref("service", searchParams)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 gap-1.5 px-3 text-xs",
              )}
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              Export
            </a>
            <Link
              href="/service/new"
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-8 px-3 text-xs",
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              Receive
            </Link>
          </div>
        }
      />

      <TableSection
        filterBar={
          <div className="flex w-full flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search serial, ticket, or owner..."
                className="h-8 w-64 text-xs sm:w-72"
              />
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("kanban");
                      setStageFilter("ALL");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      viewMode === "kanban"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800",
                    )}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    Board
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      viewMode === "list"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-500 hover:text-slate-800",
                    )}
                  >
                    <List className="h-3.5 w-3.5" />
                    List
                  </button>
                </div>
                <span className="text-xs text-slate-500">
                  <strong className="font-mono font-medium text-slate-700">
                    {filtered.length}
                  </strong>{" "}
                  {filtered.length === 1 ? "ticket" : "tickets"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
              {STATUS_FILTERS.map((s) => {
                const count = counts[s.value as keyof typeof counts] ?? 0;
                const active = stageFilter === "ALL" && statusFilter === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => {
                      setStageFilter("ALL");
                      setStatusFilter(s.value);
                    }}
                    className={cn(
                      filterPillClassName(active),
                      "h-7 px-2.5 text-[11px]",
                    )}
                  >
                    <span>{s.label}</span>
                    <span className="ml-1 font-mono text-[10px] opacity-75">
                      {count}
                    </span>
                  </button>
                );
              })}

              {viewMode === "list"
                ? stageLinks.map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => toggleStageCard(st.key)}
                      className={cn(
                        filterPillClassName(stageFilter === st.key),
                        "h-7 px-2.5 text-[11px]",
                      )}
                    >
                      <span>{st.label}</span>
                      <span className="ml-1 font-mono text-[10px] opacity-75">
                        {st.count}
                      </span>
                    </button>
                  ))
                : null}
            </div>
          </div>
        }
      >
        {viewMode === "kanban" ? (
          <div className="grid gap-2.5 p-3 md:grid-cols-5">
            {KANBAN_COLUMNS.map((col) => {
              const colTickets = filtered.filter((t) => {
                if (t.cancelledAt && col.key === "CLOSED") return true;
                if (t.cancelledAt) return false;
                return resolveTicketStage(t) === col.key;
              });
              return (
                <div
                  key={col.key}
                  className={cn(
                    "flex flex-col rounded-xl border p-2",
                    col.accent,
                  )}
                >
                  <Link
                    href={col.href}
                    className="mb-1.5 flex items-center justify-between px-1 hover:opacity-80"
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                      {col.title}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-white/80 px-1.5 py-px font-mono text-[10px] font-semibold text-slate-600">
                      {colTickets.length}
                      {col.key !== "CLOSED" ? (
                        <ArrowUpRight className="h-2.5 w-2.5 text-slate-400" />
                      ) : null}
                    </span>
                  </Link>
                  <div className="space-y-1.5">
                    {colTickets.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-slate-400">
                        Empty
                      </p>
                    ) : (
                      colTickets.map((t) => {
                        const showBadge =
                          Boolean(t.cancelledAt) ||
                          col.key === "REPAIR" ||
                          (col.key === "CLOSED" && t.status !== "CLOSED");
                        return (
                          <Link
                            key={t.id}
                            href={`/service/${t.id}`}
                            className="block rounded-lg border border-white bg-white px-2.5 py-2 text-xs shadow-xs transition hover:border-sky-300"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate font-mono text-[11px] font-semibold text-sky-700">
                                {t.ticketNo}
                              </span>
                              {showBadge ? (
                                <StatusBadge
                                  value={
                                    t.cancelledAt
                                      ? "CANCELLED"
                                      : col.key === "REPAIR" &&
                                          t.decision !== "PENDING"
                                        ? t.decision
                                        : t.status
                                  }
                                />
                              ) : null}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] font-medium text-slate-800">
                              {t.componentUnit.item.name} ·{" "}
                              <span className="font-mono text-slate-500">
                                {t.componentUnit.serialNumber}
                              </span>
                            </p>
                            <div className="mt-1 flex items-center justify-between gap-1 text-[10.5px] text-slate-400">
                              <span className="truncate text-slate-600">
                                {getTicketHolder(t)}
                              </span>
                              <span className="shrink-0 tabular-nums">
                                {formatDate(t.collectedAt)}
                              </span>
                            </div>
                          </Link>
                        );
                      })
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
                query.trim() || statusFilter !== "ALL" || stageFilter !== "ALL"
                  ? "No matching tickets"
                  : "No tickets"
              }
            />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <SortableTableHead
                  label="Ticket"
                  active={sortField === "ticket"}
                  direction={sortDirection}
                  onSort={() => toggleSort("ticket")}
                />
                <TableHead>Unit</TableHead>
                <SortableTableHead
                  label="Owner"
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
                <TableHead>Staff</TableHead>
                <SortableTableHead
                  label="Date"
                  active={sortField === "collected"}
                  direction={sortDirection}
                  onSort={() => toggleSort("collected")}
                />
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => {
                const warranty = formatWarrantySummary(
                  t.componentUnit.warrantyEnd
                    ? new Date(t.componentUnit.warrantyEnd)
                    : null,
                );
                const holder = getTicketHolder(t);
                return (
                  <TableRow
                    key={t.id}
                    onClick={() => router.push(`/service/${t.id}`)}
                    className={cn(
                      "h-10 cursor-pointer text-xs transition-colors hover:bg-sky-50/50",
                      t.cancelledAt ? "bg-slate-50/70 opacity-75" : undefined,
                    )}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <CodePill
                        href={`/service/${t.id}`}
                        className="px-1.5 py-0.5 text-[10.5px]"
                      >
                        {t.ticketNo}
                      </CodePill>
                    </TableCell>
                    <TableCell className="max-w-[165px]">
                      <div className="truncate font-medium text-slate-900">
                        {t.componentUnit.item.name}
                      </div>
                      <div
                        className="mt-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <CodePill
                          href={`/inventory/units/${encodeURIComponent(t.componentUnit.serialNumber)}`}
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {t.componentUnit.serialNumber}
                        </CodePill>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[145px]">
                      <div className="truncate text-slate-700" title={holder}>
                        {holder}
                      </div>
                      {t.componentUnit.deployment ? (
                        <div className="mt-0.5">
                          <StatusBadge
                            value={t.componentUnit.deployment.allocationType}
                          />
                        </div>
                      ) : null}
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
                      <StatusBadge
                        value={t.cancelledAt ? "CANCELLED" : t.status}
                      />
                    </TableCell>
                    <TableCell className="max-w-[90px] truncate text-muted-foreground">
                      {t.technician?.name ?? "Unassigned"}
                    </TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-muted-foreground">
                      {formatDate(t.collectedAt)}
                    </TableCell>
                    <TableCell className="text-slate-400">
                      <ChevronRight className="h-3.5 w-3.5" />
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
