"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  Search,
  ShieldCheck,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatDateTime } from "@/lib/utils";

export interface MovementLogRow {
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
    email: string;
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

function formatAuditDiff(value: unknown): string {
  if (!value || typeof value !== "object") return "—";
  const entries = Object.entries(value as Record<string, unknown>);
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
  initialTab,
  initialQuery = "",
  initialEntity = "ALL",
}: {
  movements: MovementLogRow[];
  logs: AuditLogRow[];
  initialTab?: string;
  initialQuery?: string;
  initialEntity?: string;
}) {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<LogTabKey>(
    initialTab === "audit" ? "audit" : "movements",
  );

  // Stock Movements tab state
  const [movQuery, setMovQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [movSortField, setMovSortField] = useState<
    "time" | "type" | "qty" | null
  >(null);
  const [movSortDir, setMovSortDir] = useState<SortDirection>("desc");
  const [movPage, setMovPage] = useState(1);
  const [movPageSize, setMovPageSize] = useState(50);

  // Activity Audit tab state
  const [auditQuery, setAuditQuery] = useState(initialQuery);
  const [entityFilter, setEntityFilter] = useState(initialEntity || "ALL");
  const [auditSortField, setAuditSortField] = useState<
    "time" | "user" | "action" | null
  >(null);
  const [auditSortDir, setAuditSortDir] = useState<SortDirection>("desc");
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(50);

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
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string }> = [];
    for (const m of movements) {
      if (!seen.has(m.movementType)) {
        seen.add(m.movementType);
        list.push({
          value: m.movementType,
          label: formatMovementLabel(m.movementType),
        });
      }
    }
    return list;
  }, [movements]);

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
    const list = movements.filter((m) => {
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
  }, [movements, typeFilter, movQuery, movSortField, movSortDir]);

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

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    const list = logs.filter((log) => {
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
  }, [logs, entityFilter, auditQuery, auditSortField, auditSortDir]);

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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Log"
        subtitle="Stock movements and system activity history"
        actions={
          activeTab === "movements" ? (
            <div className="flex flex-wrap items-center gap-2">
              <DateRangeFilter />
              <a
                href={exportHref}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-9 gap-1.5 px-3 text-xs",
                )}
              >
                <Download className="h-3.5 w-3.5 text-sky-600" />
                Export CSV
              </a>
            </div>
          ) : undefined
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as LogTabKey)}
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
            filterBar={
              <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={movQuery}
                      onChange={(e) => {
                        setMovQuery(e.target.value);
                        setMovPage(1);
                      }}
                      placeholder="Search item, S/N, route, staff..."
                      className="h-9 pl-8 text-[13px]"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setTypeFilter("ALL");
                        setMovPage(1);
                      }}
                      className={filterPillClassName(typeFilter === "ALL")}
                    >
                      All
                    </button>
                    {presentTypes.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setTypeFilter(opt.value);
                          setMovPage(1);
                        }}
                        className={filterPillClassName(
                          typeFilter === opt.value,
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="text-[13px] text-slate-500">
                  <strong className="font-mono font-medium text-slate-700">
                    {filteredMovements.length}
                  </strong>{" "}
                  {filteredMovements.length === 1 ? "entry" : "entries"}
                </span>
              </div>
            }
          >
            {filteredMovements.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={History}
                  title={
                    movQuery.trim() || typeFilter !== "ALL"
                      ? "No movements match this filter"
                      : "No movements recorded"
                  }
                />
              </div>
            ) : (
              <>
                <Table compact>
                  <TableHeader>
                    <TableRow className="h-9 text-xs">
                      <TableHead className="w-10 text-center">No.</TableHead>
                      <SortableTableHead
                        label="Time"
                        active={movSortField === "time"}
                        direction={movSortDir}
                        onSort={() => toggleMovSort("time")}
                        className="w-[122px]"
                      />
                      <SortableTableHead
                        label="Type"
                        active={movSortField === "type"}
                        direction={movSortDir}
                        onSort={() => toggleMovSort("type")}
                        className="w-[100px]"
                      />
                      <TableHead>Item / S/N</TableHead>
                      <TableHead>Route</TableHead>
                      <SortableTableHead
                        label="Qty"
                        align="right"
                        active={movSortField === "qty"}
                        direction={movSortDir}
                        onSort={() => toggleMovSort("qty")}
                        className="w-14"
                      />
                      <TableHead>Ref / Note</TableHead>
                      <TableHead className="w-[110px]">By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedMovements.map((m, idx) => {
                      const routeText = `${m.fromLocation?.name ?? "Office"} → ${m.toLocation?.name ?? "Consumed"}`;
                      const noteText =
                        [m.referenceId, m.note].filter(Boolean).join(" · ") ||
                        "—";

                      return (
                        <TableRow key={m.id} className="h-11 text-xs">
                          <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                            {movStartIndex + idx + 1}
                          </TableCell>
                          <TableCell className="tabular-nums whitespace-nowrap text-[11px] text-muted-foreground">
                            {formatDateTime(m.createdAt)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge value={m.movementType} />
                          </TableCell>
                          <TableCell className="min-w-0 max-w-[165px]">
                            <div className="truncate font-semibold text-slate-900">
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
                            className="max-w-[155px] truncate text-slate-600"
                            title={routeText}
                          >
                            {routeText}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums text-slate-900">
                            {m.quantity}
                          </TableCell>
                          <TableCell
                            className="max-w-[145px] truncate text-muted-foreground"
                            title={noteText === "—" ? undefined : noteText}
                          >
                            {noteText}
                          </TableCell>
                          <TableCell className="max-w-[110px] truncate font-medium text-slate-700">
                            {m.performedBy.name}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>

                <PaginationFooter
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
            filterBar={
              <div className="flex w-full flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative min-w-[200px] sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={auditQuery}
                      onChange={(e) => {
                        setAuditQuery(e.target.value);
                        setAuditPage(1);
                      }}
                      placeholder="Search user, action, summary, reason..."
                      className="h-9 pl-8 text-[13px]"
                    />
                  </div>
                  <span className="text-[13px] text-slate-500">
                    <strong className="font-mono font-medium text-slate-700">
                      {filteredAuditLogs.length}
                    </strong>{" "}
                    {filteredAuditLogs.length === 1 ? "event" : "events"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                  {ENTITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setEntityFilter(opt.value);
                        setAuditPage(1);
                      }}
                      className={filterPillClassName(
                        entityFilter === opt.value,
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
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
                <Table compact>
                  <TableHeader>
                    <TableRow className="h-9 text-xs">
                      <TableHead className="w-10 text-center">No.</TableHead>
                      <SortableTableHead
                        label="Time"
                        active={auditSortField === "time"}
                        direction={auditSortDir}
                        onSort={() => toggleAuditSort("time")}
                        className="w-[116px]"
                      />
                      <SortableTableHead
                        label="User"
                        active={auditSortField === "user"}
                        direction={auditSortDir}
                        onSort={() => toggleAuditSort("user")}
                        className="w-[95px]"
                      />
                      <TableHead>Entity</TableHead>
                      <SortableTableHead
                        label="Action"
                        active={auditSortField === "action"}
                        direction={auditSortDir}
                        onSort={() => toggleAuditSort("action")}
                      />
                      <TableHead>Summary</TableHead>
                      <TableHead>Changes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedAuditLogs.map((log, idx) => (
                      <TableRow key={log.id} className="h-11 text-xs">
                        <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                          {auditStartIndex + idx + 1}
                        </TableCell>
                        <TableCell className="tabular-nums whitespace-nowrap text-[10.5px] text-muted-foreground">
                          {formatDateTime(log.createdAt)}
                        </TableCell>
                        <TableCell className="max-w-[95px]">
                          <div className="truncate font-semibold text-slate-900">
                            {log.performedBy.name}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {log.performedBy.role}
                          </div>
                        </TableCell>
                        <TableCell>
                          <CodePill className="px-1.5 py-0.5 text-[10.5px]">
                            {log.entityType}
                          </CodePill>
                        </TableCell>
                        <TableCell className="max-w-[125px] truncate">
                          <StatusBadge value={log.action} tone="gray" />
                        </TableCell>
                        <TableCell className="max-w-[165px] text-slate-800">
                          <div className="truncate" title={log.summary}>
                            {log.summary}
                          </div>
                          {log.reason ? (
                            <div
                              className="truncate text-[10.5px] text-muted-foreground"
                              title={log.reason}
                            >
                              Reason: {log.reason}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-[155px] text-[10.5px] text-slate-500">
                          {log.beforeData ? (
                            <div
                              className="truncate"
                              title={JSON.stringify(log.beforeData)}
                            >
                              <span className="font-semibold text-slate-600">
                                Before:
                              </span>{" "}
                              {formatAuditDiff(log.beforeData)}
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
                              {formatAuditDiff(log.afterData)}
                            </div>
                          ) : !log.beforeData ? (
                            "—"
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <PaginationFooter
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
    </div>
  );
}

function PaginationFooter({
  start,
  end,
  total,
  unitLabel,
  page,
  totalPages,
  pageSize,
  onPageSizeChange,
  onPageChange,
}: {
  start: number;
  end: number;
  total: number;
  unitLabel: string;
  page: number;
  totalPages: number;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 text-xs text-slate-600">
      <span>
        Showing{" "}
        <strong className="font-mono text-slate-900">
          {start}–{end}
        </strong>{" "}
        of <strong className="font-mono text-slate-900">{total}</strong>{" "}
        {unitLabel}
      </span>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">Rows:</span>
          {[25, 50, 100, 0].map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => onPageSizeChange(size)}
              className={cn(
                "rounded px-2 py-0.5 font-mono text-xs transition-colors",
                pageSize === size
                  ? "bg-sky-600 font-semibold text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200",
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
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <span className="px-1 font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
