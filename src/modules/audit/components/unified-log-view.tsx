"use client";

import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Download,
  History,
  Search,
  ShieldCheck,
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
import {
  DEFAULT_PAGE_SIZE,
  TablePagination,
} from "@/components/shared/table-pagination";
import { YearGroupHeaderRow } from "@/components/shared/year-group";
import { useGlobalYear } from "@/components/layout/global-year-provider";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatDateTime } from "@/lib/utils";
import { filterByYear, groupByYear } from "@/lib/year-group";

export interface MovementLogRow {
  id: string;
  movementType: string;
  quantity: number;
  referenceId: string | null;
  note: string | null;
  createdAt: Date | string;
  item: { name: string };
  componentUnit: { id: string; serialNumber: string } | null;
  fromLocation: { name: string; code: string } | null;
  toLocation: { name: string; code: string } | null;
  performedBy: { name: string };
}

export interface AuditLogRow {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  summary: string;
  beforeData: unknown;
  afterData: unknown;
  reason: string | null;
  createdAt: Date | string;
  performedBy: {
    id: string;
    name: string;
    email: string | null;
    role: string;
  };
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

const ENTITY_OPTIONS = [
  { value: "ALL", label: "All Events" },
  { value: "ItemCatalog", label: "Product" },
  { value: "StockMovement", label: "Stock Movement" },
  { value: "StockBalance", label: "Stock Balance" },
  { value: "Deployment", label: "Deployment" },
  { value: "ServiceTicket", label: "Service Ticket" },
  { value: "ComponentUnit", label: "Unit" },
  { value: "funder", label: "Funder" },
  { value: "School", label: "School" },
];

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

function resolveAuditValue(
  value: unknown,
  entityNames: Record<string, string>,
): unknown {
  if (typeof value === "string") {
    return entityNames[value] ? `${entityNames[value]}` : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveAuditValue(item, entityNames));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (typeof v === "string" && entityNames[v] && k.endsWith("Id")) {
        const cleanKey = k.replace(/Id$/, "");
        out[cleanKey] = entityNames[v];
      } else {
        out[k] = resolveAuditValue(v, entityNames);
      }
    }
    return out;
  }
  return value;
}

function formatAuditDiff(
  value: unknown,
  entityNames: Record<string, string> = {},
): string {
  const resolved = resolveAuditValue(value, entityNames);
  if (!resolved || typeof resolved !== "object") return "—";
  const entries = Object.entries(resolved as Record<string, unknown>);
  if (entries.length === 0) return "—";
  return entries
    .slice(0, 3)
    .map(([k, v]) => {
      if (Array.isArray(v)) {
        return `${k}: [${v.slice(0, 2).join(", ")}${v.length > 2 ? ` +${v.length - 2}` : ""}]`;
      }
      return `${k}: ${String(v)}`;
    })
    .join(" · ");
}

type LogTabKey = "movements" | "audit";

export function UnifiedLogView({
  movements,
  logs,
  entityNames = {},
  initialTab,
  initialQuery = "",
  initialEntity = "ALL",
}: {
  movements: MovementLogRow[];
  logs: AuditLogRow[];
  entityNames?: Record<string, string>;
  initialTab?: string;
  initialQuery?: string;
  initialEntity?: string;
}) {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<LogTabKey>(
    initialTab === "audit" ? "audit" : "movements",
  );

  const { selectedYear } = useGlobalYear();

  // Stock Movements tab state
  const [movQuery, setMovQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const movYearFilter = selectedYear;
  const [movCollapsedYears, setMovCollapsedYears] = useState<
    Record<string, boolean>
  >({});
  const [movSortField, setMovSortField] = useState<
    "time" | "type" | "qty" | null
  >(null);
  const [movSortDir, setMovSortDir] = useState<SortDirection>("desc");
  const [movPage, setMovPage] = useState(1);
  const [movPageSize, setMovPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  // Activity Audit tab state
  const [auditQuery, setAuditQuery] = useState(initialQuery);
  const [entityFilter, setEntityFilter] = useState(initialEntity || "ALL");
  const auditYearFilter = selectedYear;
  const [auditCollapsedYears, setAuditCollapsedYears] = useState<
    Record<string, boolean>
  >({});
  const [auditSortField, setAuditSortField] = useState<
    "time" | "user" | "action" | null
  >(null);
  const [auditSortDir, setAuditSortDir] = useState<SortDirection>("desc");
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [selectedAuditLog, setSelectedAuditLog] = useState<AuditLogRow | null>(
    null,
  );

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
  const auditExportHref = qs
    ? `/api/export?type=audit&${qs}`
    : "/api/export?type=audit";

  const yearScopedMovements = useMemo(
    () => filterByYear(movements, movYearFilter, (m) => m.createdAt),
    [movements, movYearFilter],
  );
  const yearScopedLogs = useMemo(
    () => filterByYear(logs, auditYearFilter, (log) => log.createdAt),
    [logs, auditYearFilter],
  );

  const presentTypes = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string }> = [];
    for (const m of yearScopedMovements) {
      if (!seen.has(m.movementType)) {
        seen.add(m.movementType);
        list.push({
          value: m.movementType,
          label: formatMovementLabel(m.movementType),
        });
      }
    }
    return list;
  }, [yearScopedMovements]);

  function toggleMovSort(field: "time" | "type" | "qty") {
    setMovPage(1);
    if (movSortField === field) {
      setMovSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setMovSortField(field);
      setMovSortDir(field === "time" ? "desc" : "asc");
    }
  }

  function toggleAuditSort(field: "time" | "user" | "action") {
    setAuditPage(1);
    if (auditSortField === field) {
      setAuditSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setAuditSortField(field);
      setAuditSortDir(field === "time" ? "desc" : "asc");
    }
  }

  const filteredMovements = useMemo(() => {
    const q = movQuery.trim().toLowerCase();
    const list = yearScopedMovements.filter((m) => {
      if (typeFilter !== "ALL" && m.movementType !== typeFilter) return false;
      if (!q) return true;
      return (
        m.item.name.toLowerCase().includes(q) ||
        (m.componentUnit?.serialNumber ?? "").toLowerCase().includes(q) ||
        (m.fromLocation?.name ?? "").toLowerCase().includes(q) ||
        (m.toLocation?.name ?? "").toLowerCase().includes(q) ||
        (m.referenceId ?? "").toLowerCase().includes(q) ||
        (m.note ?? "").toLowerCase().includes(q) ||
        m.performedBy.name.toLowerCase().includes(q)
      );
    });
    if (!movSortField) return list;
    const mult = movSortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (movSortField === "time") {
        return (
          (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
          mult
        );
      }
      if (movSortField === "type") {
        return a.movementType.localeCompare(b.movementType) * mult;
      }
      return (a.quantity - b.quantity) * mult;
    });
  }, [yearScopedMovements, typeFilter, movQuery, movSortField, movSortDir]);

  const movEffSize =
    movPageSize <= 0 ? Math.max(1, filteredMovements.length) : movPageSize;
  const movTotalPages = Math.max(
    1,
    Math.ceil(filteredMovements.length / movEffSize),
  );
  const movSafePage = Math.min(movPage, movTotalPages);
  const movStartIndex = (movSafePage - 1) * movEffSize;
  const pagedMovements = filteredMovements.slice(
    movStartIndex,
    movStartIndex + movEffSize,
  );
  const groupedMovements = useMemo(
    () => groupByYear(pagedMovements, (m) => m.createdAt),
    [pagedMovements],
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    const list = yearScopedLogs.filter((log) => {
      if (entityFilter !== "ALL" && log.entityType !== entityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.entityId.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.reason ?? "").toLowerCase().includes(q) ||
        log.performedBy.name.toLowerCase().includes(q)
      );
    });
    if (!auditSortField) return list;
    const mult = auditSortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (auditSortField === "time") {
        return (
          (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) *
          mult
        );
      }
      if (auditSortField === "user") {
        return a.performedBy.name.localeCompare(b.performedBy.name) * mult;
      }
      return a.action.localeCompare(b.action) * mult;
    });
  }, [yearScopedLogs, entityFilter, auditQuery, auditSortField, auditSortDir]);

  const auditEffSize =
    auditPageSize <= 0 ? Math.max(1, filteredAuditLogs.length) : auditPageSize;
  const auditTotalPages = Math.max(
    1,
    Math.ceil(filteredAuditLogs.length / auditEffSize),
  );
  const auditSafePage = Math.min(auditPage, auditTotalPages);
  const auditStartIndex = (auditSafePage - 1) * auditEffSize;
  const pagedAuditLogs = filteredAuditLogs.slice(
    auditStartIndex,
    auditStartIndex + auditEffSize,
  );
  const groupedAuditLogs = useMemo(
    () => groupByYear(pagedAuditLogs, (log) => log.createdAt),
    [pagedAuditLogs],
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Log"
        actions={
          activeTab === "movements" ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={exportHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
                )}
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Export CSV
              </a>
            </div>
          ) : undefined
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          const tab = next as LogTabKey;
          setActiveTab(tab);
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            url.searchParams.set("tab", tab);
            window.history.replaceState(null, "", url.toString());
          }
        }}
        className="space-y-3"
      >
        <TabsList>
          <TabsTrigger value="movements">
            <History className="h-3.5 w-3.5" />
            Stock Movements
          </TabsTrigger>
          <TabsTrigger value="audit">
            <ShieldCheck className="h-3.5 w-3.5" />
            Activity Audit
          </TabsTrigger>
        </TabsList>

        <TabsContent value="movements">
          <TableSection
            commandBar={
              <>
                <ResponsiveFilterTabs
                  value={typeFilter}
                  onValueChange={(next) => {
                    setTypeFilter(next);
                    setMovPage(1);
                  }}
                  mobilePrefix="Type"
                  ariaLabel="Filter movements by type"
                  options={[
                    { value: "ALL", label: "All" },
                    ...presentTypes.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    })),
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={movQuery}
                      onChange={(e) => {
                        setMovQuery(e.target.value);
                        setMovPage(1);
                      }}
                      placeholder="Search item, S/N, route, staff..."
                      className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                    />
                  </div>
                </div>
              </>
            }
          >
            {filteredMovements.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={History}
                  title={
                    movQuery.trim() ||
                    typeFilter !== "ALL" ||
                    movYearFilter !== "ALL"
                      ? "No movements match this filter"
                      : "No movements recorded"
                  }
                />
              </div>
            ) : (
              <>
                <MobileCardList>
                  {groupedMovements.map((group) => {
                    const isCollapsed = Boolean(movCollapsedYears[group.key]);
                    const groupQty = group.items.reduce(
                      (sum, m) => sum + (m.quantity || 0),
                      0,
                    );
                    return (
                      <Fragment key={`m-mov-${group.key}`}>
                        <MobileGroupHeader
                          label={group.label}
                          count={group.items.length}
                          unitLabel="entries"
                          collapsed={isCollapsed}
                          onToggle={() =>
                            setMovCollapsedYears((prev) => ({
                              ...prev,
                              [group.key]: !prev[group.key],
                            }))
                          }
                          summary={
                            <span className="font-medium text-slate-600">
                              {groupQty} qty
                            </span>
                          }
                        />
                        {isCollapsed
                          ? null
                          : group.items.map((m) => {
                              const routeText = `${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Consumed"}`;
                              const unitHref = m.componentUnit
                                ? `/inventory/units/${encodeURIComponent(m.componentUnit.serialNumber)}`
                                : undefined;
                              return (
                                <MobileRecordCard
                                  key={`m-mov-${m.id}`}
                                  href={unitHref}
                                  showChevron={Boolean(unitHref)}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-[13px] font-semibold text-slate-900">
                                        {m.item.name}
                                      </p>
                                      {m.componentUnit ? (
                                        <p className="truncate font-mono text-[11px] font-medium text-sky-700">
                                          {m.componentUnit.serialNumber}
                                        </p>
                                      ) : null}
                                    </div>
                                    <StatusBadge
                                      value={m.movementType}
                                      className="shrink-0"
                                    />
                                  </div>
                                  <div className="space-y-0.5 pt-0.5 text-[10.5px] text-slate-500">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate">{routeText}</span>
                                      <span className="shrink-0 font-mono font-semibold text-slate-700 tabular-nums">
                                        ×{m.quantity}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                                      <span className="truncate">
                                        {m.performedBy.name}
                                      </span>
                                      <span className="shrink-0 tabular-nums">
                                        {formatDateTime(m.createdAt)}
                                      </span>
                                    </div>
                                  </div>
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
                          label="Time"
                          active={movSortField === "time"}
                          direction={movSortDir}
                          onSort={() => toggleMovSort("time")}
                          className="w-[15%]"
                        />
                        <SortableTableHead
                          label="Type"
                          active={movSortField === "type"}
                          direction={movSortDir}
                          onSort={() => toggleMovSort("type")}
                          className="w-[12%]"
                        />
                        <TableHead className="w-[20%]">Item / S/N</TableHead>
                        <TableHead className="w-[21%]">Route</TableHead>
                        <SortableTableHead
                          label="Qty"
                          active={movSortField === "qty"}
                          direction={movSortDir}
                          onSort={() => toggleMovSort("qty")}
                          className="w-[7%]"
                        />
                        <TableHead className="w-[14%]">Ref / Note</TableHead>
                        <TableHead className="w-[11%]">By</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupedMovements.map((group) => {
                        const isCollapsed = Boolean(
                          movCollapsedYears[group.key],
                        );
                        const groupQty = group.items.reduce(
                          (sum, m) => sum + (m.quantity || 0),
                          0,
                        );
                        return (
                          <Fragment key={group.key}>
                            <YearGroupHeaderRow
                              colSpan={7}
                              yearLabel={group.label}
                              count={group.items.length}
                              unitLabel="entries"
                              collapsed={isCollapsed}
                              onToggle={() =>
                                setMovCollapsedYears((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }))
                              }
                              summary={
                                <span className="font-medium text-slate-600">
                                  {groupQty} total qty
                                </span>
                              }
                            />
                            {isCollapsed
                              ? null
                              : group.items.map((m) => {
                                  const routeText = `${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Consumed"}`;
                                  const noteText =
                                    [m.referenceId, m.note]
                                      .filter(Boolean)
                                      .join(" · ") || "—";

                                  return (
                                    <TableRow key={m.id} className="text-xs">
                                      <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-slate-500">
                                        {formatDateTime(m.createdAt)}
                                      </TableCell>
                                      <TableCell>
                                        <StatusBadge value={m.movementType} />
                                      </TableCell>
                                      <TableCell>
                                        <div className="truncate font-semibold text-slate-900">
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
                                        className="truncate text-slate-600"
                                        title={routeText}
                                      >
                                        {routeText}
                                      </TableCell>
                                      <TableCell className="font-semibold tabular-nums text-slate-900">
                                        {m.quantity}
                                      </TableCell>
                                      <TableCell
                                        className="truncate text-slate-500"
                                        title={
                                          noteText === "—"
                                            ? undefined
                                            : noteText
                                        }
                                      >
                                        {noteText}
                                      </TableCell>
                                      <TableCell className="truncate font-medium text-slate-700">
                                        {m.performedBy.name}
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

                <TablePagination
                  start={movStartIndex + 1}
                  end={Math.min(
                    movStartIndex + pagedMovements.length,
                    filteredMovements.length,
                  )}
                  total={filteredMovements.length}
                  unitLabel="entries"
                  page={movSafePage}
                  totalPages={movTotalPages}
                  pageSize={movPageSize}
                  onPageSizeChange={(size) => {
                    setMovPageSize(size);
                    setMovPage(1);
                  }}
                  onPageChange={setMovPage}
                />
              </>
            )}
          </TableSection>
        </TabsContent>

        <TabsContent value="audit">
          <TableSection
            commandBar={
              <>
                <ResponsiveFilterTabs
                  value={entityFilter}
                  onValueChange={(next) => {
                    setEntityFilter(next);
                    setAuditPage(1);
                  }}
                  mobilePrefix="Entity"
                  ariaLabel="Filter activity log by entity"
                  options={ENTITY_OPTIONS}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={auditQuery}
                      onChange={(e) => {
                        setAuditQuery(e.target.value);
                        setAuditPage(1);
                      }}
                      placeholder="Search user, action, summary..."
                      className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                    />
                  </div>
                  <a
                    href={auditExportHref}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "h-8 shrink-0 gap-1.5 rounded-lg border-slate-200/90 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
                    )}
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" />
                    Export CSV
                  </a>
                </div>
              </>
            }
          >
            {filteredAuditLogs.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={ShieldCheck}
                  title="No activity entries match this filter"
                />
              </div>
            ) : (
              <>
                <MobileCardList>
                  {groupedAuditLogs.map((group) => {
                    const isCollapsed = Boolean(auditCollapsedYears[group.key]);
                    return (
                      <Fragment key={`m-aud-${group.key}`}>
                        <MobileGroupHeader
                          label={group.label}
                          count={group.items.length}
                          unitLabel="events"
                          collapsed={isCollapsed}
                          onToggle={() =>
                            setAuditCollapsedYears((prev) => ({
                              ...prev,
                              [group.key]: !prev[group.key],
                            }))
                          }
                        />
                        {isCollapsed
                          ? null
                          : group.items.map((log) => (
                              <MobileRecordCard
                                key={`m-aud-${log.id}`}
                                onClick={() => setSelectedAuditLog(log)}
                                showChevron
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-mono text-[11px] font-semibold text-slate-700">
                                      {log.entityType}
                                    </p>
                                    <p className="truncate text-[13px] font-medium text-slate-900">
                                      {log.summary}
                                    </p>
                                  </div>
                                  <StatusBadge
                                    value={log.action}
                                    tone="gray"
                                    className="shrink-0"
                                  />
                                </div>
                                <MobileCardMeta>
                                  <span>{log.performedBy.name}</span>
                                  <span className="ml-auto tabular-nums text-[10.5px] text-slate-400">
                                    {formatDateTime(log.createdAt)}
                                  </span>
                                </MobileCardMeta>
                              </MobileRecordCard>
                            ))}
                      </Fragment>
                    );
                  })}
                </MobileCardList>

                <div className="hidden md:block">
                <Table compact className={gridTableClassName}>
                  <TableHeader>
                    <TableRow className="h-8.5 bg-transparent">
                      <SortableTableHead
                        label="Time"
                        active={auditSortField === "time"}
                          direction={auditSortDir}
                          onSort={() => toggleAuditSort("time")}
                          className="w-[14%]"
                        />
                        <SortableTableHead
                          label="User"
                          active={auditSortField === "user"}
                          direction={auditSortDir}
                          onSort={() => toggleAuditSort("user")}
                          className="w-[14%]"
                        />
                        <TableHead className="w-[12%]">Entity</TableHead>
                        <SortableTableHead
                          label="Action"
                          active={auditSortField === "action"}
                          direction={auditSortDir}
                          onSort={() => toggleAuditSort("action")}
                          className="w-[14%]"
                        />
                        <TableHead className="w-[24%]">Summary</TableHead>
                        <TableHead className="w-[22%]">Changes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupedAuditLogs.map((group) => {
                        const isCollapsed = Boolean(
                          auditCollapsedYears[group.key],
                        );
                        return (
                          <Fragment key={group.key}>
                            <YearGroupHeaderRow
                              colSpan={6}
                              yearLabel={group.label}
                              count={group.items.length}
                              unitLabel="events"
                              collapsed={isCollapsed}
                              onToggle={() =>
                                setAuditCollapsedYears((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }))
                              }
                            />
                            {isCollapsed
                              ? null
                              : group.items.map((log) => (
                                  <TableRow
                                    key={log.id}
                                    onClick={() => setSelectedAuditLog(log)}
                                    className="cursor-pointer text-xs transition-colors hover:bg-sky-50/40"
                                  >
                                    <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-slate-500">
                                      {formatDateTime(log.createdAt)}
                                    </TableCell>
                                    <TableCell>
                                      <div className="truncate font-semibold text-slate-900">
                                        {log.performedBy.name}
                                      </div>
                                      <div className="font-mono text-[10px] text-slate-400">
                                        {log.performedBy.role}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      <CodePill className="text-[11px]">
                                        {log.entityType}
                                      </CodePill>
                                    </TableCell>
                                    <TableCell className="truncate">
                                      <StatusBadge
                                        value={log.action}
                                        tone="gray"
                                      />
                                    </TableCell>
                                    <TableCell className="text-slate-800">
                                      <div
                                        className="truncate"
                                        title={log.summary}
                                      >
                                        {log.summary}
                                      </div>
                                      {log.reason ? (
                                        <div
                                          className="truncate text-[10.5px] text-slate-400"
                                          title={log.reason}
                                        >
                                          Reason: {log.reason}
                                        </div>
                                      ) : null}
                                    </TableCell>
                                    <TableCell className="text-[10.5px] text-slate-500">
                                      {log.beforeData ? (
                                        <div
                                          className="truncate"
                                          title={JSON.stringify(log.beforeData)}
                                        >
                                          <span className="font-semibold text-slate-600">
                                            Before:
                                          </span>{" "}
                                          {formatAuditDiff(log.beforeData, entityNames)}
                                        </div>
                                      ) : null}
                                      {log.afterData ? (
                                        <div
                                          className="truncate"
                                          title={JSON.stringify(log.afterData)}
                                        >
                                          <span className="font-semibold text-emerald-700">
                                            After:
                                          </span>{" "}
                                          {formatAuditDiff(log.afterData, entityNames)}
                                        </div>
                                      ) : !log.beforeData ? (
                                        "—"
                                      ) : null}
                                    </TableCell>
                                  </TableRow>
                                ))}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <TablePagination
                  start={auditStartIndex + 1}
                  end={Math.min(
                    auditStartIndex + pagedAuditLogs.length,
                    filteredAuditLogs.length,
                  )}
                  total={filteredAuditLogs.length}
                  unitLabel="events"
                  page={auditSafePage}
                  totalPages={auditTotalPages}
                  pageSize={auditPageSize}
                  onPageSizeChange={(size) => {
                    setAuditPageSize(size);
                    setAuditPage(1);
                  }}
                  onPageChange={setAuditPage}
                />
              </>
            )}
          </TableSection>
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(selectedAuditLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedAuditLog(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 pr-8 text-sm font-semibold">
              <span>Activity Detail</span>
              {selectedAuditLog ? (
                <StatusBadge value={selectedAuditLog.action} tone="gray" />
              ) : null}
            </DialogTitle>
          </DialogHeader>
          {selectedAuditLog ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-2">
                <div>
                  <span className="block text-[10.5px] text-slate-400">
                    Time
                  </span>
                  <span className="tabular-nums font-medium text-slate-800">
                    {formatDateTime(selectedAuditLog.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="block text-[10.5px] text-slate-400">
                    User
                  </span>
                  <span className="font-medium text-slate-800">
                    {selectedAuditLog.performedBy.name} (
                    {selectedAuditLog.performedBy.role})
                  </span>
                </div>
                <div>
                  <span className="block text-[10.5px] text-slate-400">
                    Entity
                  </span>
                  <span className="font-mono text-slate-800">
                    {selectedAuditLog.entityType}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10.5px] text-slate-400">
                    Entity ID
                  </span>
                  <span className="block truncate font-mono text-slate-700">
                    {selectedAuditLog.entityId}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[10.5px] font-medium text-slate-500">
                  Summary
                </span>
                <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-800">
                  {selectedAuditLog.summary}
                </p>
              </div>

              {selectedAuditLog.reason ? (
                <div className="space-y-1">
                  <span className="block text-[10.5px] font-medium text-slate-500">
                    Reason
                  </span>
                  <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-700">
                    {selectedAuditLog.reason}
                  </p>
                </div>
              ) : null}

              {selectedAuditLog.beforeData ? (
                <div className="space-y-1">
                  <span className="block text-[10.5px] font-medium text-slate-500">
                    Before
                  </span>
                  <pre className="max-h-40 overflow-auto rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-slate-700">
                    {JSON.stringify(
                      resolveAuditValue(selectedAuditLog.beforeData, entityNames),
                      null,
                      2,
                    )}
                  </pre>
                </div>
              ) : null}

              {selectedAuditLog.afterData ? (
                <div className="space-y-1">
                  <span className="block text-[10.5px] font-medium text-emerald-700">
                    After
                  </span>
                  <pre className="max-h-40 overflow-auto rounded-lg border border-emerald-200/80 bg-emerald-50/40 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-slate-800">
                    {JSON.stringify(
                      resolveAuditValue(selectedAuditLog.afterData, entityNames),
                      null,
                      2,
                    )}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
