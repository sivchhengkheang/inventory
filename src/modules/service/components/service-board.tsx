"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  ChevronRight,
  Columns3,
  Download,
  List,
  Plus,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileCardMeta,
  MobileGroupHeader,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { YearGroupHeaderRow } from "@/components/shared/year-group";
import { useGlobalYear } from "@/components/layout/global-year-provider";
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
import { filterByYear, groupByYear } from "@/lib/year-group";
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
    item: { name: string };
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
    accent: "border-sky-300 bg-sky-50/60",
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
  const { selectedYear: yearFilter } = useGlobalYear();
  const [collapsedYears, setCollapsedYears] = useState<Record<string, boolean>>(
    {},
  );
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

  function toggleYearCollapse(key: string) {
    setCollapsedYears((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleStageCard(stage: Exclude<StageFilterKey, "ALL">) {
    setStageFilter((prev) => {
      const next = prev === stage ? "ALL" : stage;
      if (next !== "ALL") setStatusFilter("OPEN");
      else setStatusFilter("ALL");
      return next;
    });
  }

  const yearScopedTickets = useMemo(
    () => filterByYear(tickets, yearFilter, (t) => t.collectedAt),
    [tickets, yearFilter],
  );

  const counts = useMemo(() => {
    let inspect = 0;
    let notify = 0;
    let repair = 0;
    let returnReady = 0;
    let closed = 0;
    let cancelled = 0;
    let open = 0;

    for (const t of yearScopedTickets) {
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
      ALL: yearScopedTickets.length,
      OPEN: open,
      CLOSED: closed,
      CANCELLED: cancelled,
      INSPECT: inspect,
      NOTIFY: notify,
      REPAIR: repair,
      RETURN: returnReady,
    };
  }, [yearScopedTickets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = yearScopedTickets.filter((t) => {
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
  }, [yearScopedTickets, statusFilter, stageFilter, query, sortField, sortDirection]);

  const groupedByYear = useMemo(
    () => groupByYear(filtered, (t) => t.collectedAt),
    [filtered],
  );

  const stageLinks: Array<{
    key: Exclude<StageFilterKey, "ALL">;
    label: string;
  }> = [
    { key: "INSPECT", label: "Inspect" },
    { key: "NOTIFY", label: "Notify" },
    { key: "REPAIR", label: "Repair & Test" },
    { key: "RETURN", label: "Return" },
  ];

  return (
    <div className="space-y-2.5 md:space-y-4">
      <PageHeader
        title="Service"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildExportHref("service", searchParams)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
              )}
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export
            </a>
            <Link
              href="/service/new"
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs",
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              Receive
            </Link>
          </div>
        }
      />

      <TableSection
        commandBar={
          <>
            <ResponsiveFilterTabs
              value={stageFilter !== "ALL" ? `stage:${stageFilter}` : statusFilter}
              onValueChange={(next) => {
                if (next.startsWith("stage:")) {
                  toggleStageCard(next.slice(6) as Exclude<StageFilterKey, "ALL">);
                } else {
                  setStageFilter("ALL");
                  setStatusFilter(next);
                }
              }}
              mobilePrefix="Filter"
              ariaLabel="Filter service tickets"
              options={[
                ...STATUS_FILTERS.map((s) => ({
                  value: s.value,
                  label: s.label,
                })),
                ...(viewMode === "list"
                  ? stageLinks.map((st) => ({
                      value: `stage:${st.key}`,
                      label: st.label,
                    }))
                  : []),
              ]}
            />

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/85 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("kanban");
                    setStageFilter("ALL");
                  }}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-all",
                    viewMode === "kanban"
                      ? "bg-white font-semibold text-sky-700 shadow-xs ring-1 ring-slate-200/70"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                  )}
                >
                  <Columns3 className="h-3.5 w-3.5" />
                  Board
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-all",
                    viewMode === "list"
                      ? "bg-white font-semibold text-sky-700 shadow-xs ring-1 ring-slate-200/70"
                      : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ticket or S/N..."
                  className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          </>
        }
        footer={
          filtered.length > 0 ? (
            <>
              <span>
                Showing{" "}
                <strong className="font-medium text-slate-700">
                  {filtered.length}
                </strong>{" "}
                {filtered.length === 1 ? "ticket" : "tickets"}
              </span>
              <span>{counts.OPEN} open in workshop</span>
            </>
          ) : undefined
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
                    className={cn(
                      "flex items-center justify-between px-1 hover:opacity-80",
                      colTickets.length > 0 ? "mb-1.5" : "md:mb-1.5",
                    )}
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
                  <div
                    className={cn(
                      "space-y-1.5",
                      colTickets.length === 0 && "hidden md:block",
                    )}
                  >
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
          <>
            <MobileCardList>
              {groupedByYear.map((group) => {
                const isCollapsed = Boolean(collapsedYears[group.key]);
                const gOpen = group.items.filter(
                  (t) => !t.cancelledAt && resolveTicketStage(t) !== "CLOSED",
                ).length;

                return (
                  <Fragment key={`m-${group.key}`}>
                    <MobileGroupHeader
                      label={group.label}
                      count={group.items.length}
                      unitLabel="tickets"
                      collapsed={isCollapsed}
                      onToggle={() => toggleYearCollapse(group.key)}
                      summary={
                        gOpen > 0 ? (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700">
                            {gOpen} open
                          </span>
                        ) : (
                          <span className="text-slate-400">All closed</span>
                        )
                      }
                    />
                    {isCollapsed
                      ? null
                      : group.items.map((t) => {
                          const warranty = formatWarrantySummary(
                            t.componentUnit.warrantyEnd
                              ? new Date(t.componentUnit.warrantyEnd)
                              : null,
                          );
                          const holder = getTicketHolder(t);
                          return (
                            <MobileRecordCard
                              key={`m-${t.id}`}
                              href={`/service/${t.id}`}
                              muted={Boolean(t.cancelledAt)}
                              showChevron
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-semibold text-sky-700">
                                    {t.ticketNo}
                                  </p>
                                  <p className="mt-0.5 truncate text-[13px] font-medium text-slate-900">
                                    {t.componentUnit.item.name}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-slate-400">
                                    {t.componentUnit.serialNumber}
                                  </p>
                                </div>
                                <StatusBadge
                                  value={t.cancelledAt ? "CANCELLED" : t.status}
                                  className="shrink-0"
                                />
                              </div>
                              <MobileCardMeta>
                                <span className="truncate">{holder}</span>
                                <span className="tabular-nums">
                                  {formatDate(t.collectedAt)}
                                </span>
                                {t.technician?.name ? (
                                  <span className="truncate text-slate-400">
                                    {t.technician.name}
                                  </span>
                                ) : null}
                                {t.componentUnit.warrantyEnd ? (
                                  <StatusBadge
                                    value={warranty.valid ? "VALID" : "EXPIRED"}
                                    label={warranty.label}
                                    tone={warranty.valid ? "green" : "red"}
                                  />
                                ) : null}
                              </MobileCardMeta>
                            </MobileRecordCard>
                          );
                        })}
                  </Fragment>
                );
              })}
            </MobileCardList>

            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <SortableTableHead
                  label="Ticket"
                  active={sortField === "ticket"}
                  direction={sortDirection}
                  onSort={() => toggleSort("ticket")}
                  className="w-[15%]"
                />
                <TableHead className="w-[21%]">Unit</TableHead>
                <SortableTableHead
                  label="Owner"
                  active={sortField === "school"}
                  direction={sortDirection}
                  onSort={() => toggleSort("school")}
                  className="w-[18%]"
                />
                <TableHead className="w-[14%]">Warranty</TableHead>
                <SortableTableHead
                  label="Status"
                  active={sortField === "status"}
                  direction={sortDirection}
                  onSort={() => toggleSort("status")}
                  className="w-[11%]"
                />
                <TableHead className="w-[9%]">Staff</TableHead>
                <SortableTableHead
                  label="Date"
                  active={sortField === "collected"}
                  direction={sortDirection}
                  onSort={() => toggleSort("collected")}
                  className="w-[9%]"
                />
                <TableHead className="w-[3%] text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupedByYear.map((group) => {
                const isCollapsed = Boolean(collapsedYears[group.key]);
                const gOpen = group.items.filter(
                  (t) => !t.cancelledAt && resolveTicketStage(t) !== "CLOSED",
                ).length;

                return (
                  <Fragment key={group.key}>
                    <YearGroupHeaderRow
                      colSpan={8}
                      yearLabel={group.label}
                      count={group.items.length}
                      unitLabel="tickets"
                      collapsed={isCollapsed}
                      onToggle={() => toggleYearCollapse(group.key)}
                      summary={
                        gOpen > 0 ? (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700">
                            {gOpen} open
                          </span>
                        ) : (
                          <span className="text-slate-400">All closed</span>
                        )
                      }
                    />
                    {isCollapsed
                      ? null
                      : group.items.map((t) => {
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
                                "cursor-pointer text-xs transition-colors hover:bg-slate-50/75",
                                t.cancelledAt
                                  ? "bg-slate-50/70 opacity-75"
                                  : undefined,
                              )}
                            >
                              <TableCell onClick={(e) => e.stopPropagation()}>
                                <CodePill
                                  href={`/service/${t.id}`}
                                  className="text-[11px]"
                                >
                                  {t.ticketNo}
                                </CodePill>
                              </TableCell>
                              <TableCell>
                                <div className="truncate font-medium text-slate-900">
                                  {t.componentUnit.item.name}
                                </div>
                                <div
                                  className="mt-0.5 truncate"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <CodePill
                                    href={`/inventory/units/${encodeURIComponent(t.componentUnit.serialNumber)}`}
                                    className="text-[10.5px]"
                                  >
                                    {t.componentUnit.serialNumber}
                                  </CodePill>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div
                                  className="truncate text-slate-700"
                                  title={holder}
                                >
                                  {holder}
                                </div>
                                {t.componentUnit.deployment ? (
                                  <div className="mt-0.5">
                                    <StatusBadge
                                      value={
                                        t.componentUnit.deployment
                                          .allocationType
                                      }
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
                                  <span className="text-muted-foreground">
                                    —
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <StatusBadge
                                  value={t.cancelledAt ? "CANCELLED" : t.status}
                                />
                              </TableCell>
                              <TableCell className="truncate text-slate-500">
                                {t.technician?.name ?? "Unassigned"}
                              </TableCell>
                              <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-slate-500">
                                {formatDate(t.collectedAt)}
                              </TableCell>
                              <TableCell className="text-right text-slate-400">
                                <ChevronRight className="inline-block h-3.5 w-3.5" />
                              </TableCell>
                            </TableRow>
                          );
                        })}
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
            </div>
          </>
        )}
      </TableSection>
    </div>
  );
}
