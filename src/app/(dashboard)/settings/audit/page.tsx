import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isDatabaseConfigured } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import { listAuditLogs } from "@/modules/audit/audit.service";

export const dynamic = "force-dynamic";

const ENTITY_OPTIONS = [
  { value: "ALL", label: "All Events" },
  { value: "StockMovement", label: "Stock Movement" },
  { value: "StockBalance", label: "Stock Balance" },
  { value: "Deployment", label: "Deployment" },
  { value: "ComponentUnit", label: "Unit" },
  { value: "PurchaseOrder", label: "Purchase Order" },
  { value: "StocktakeSession", label: "Stock Count" },
  { value: "Founder", label: "Founder" },
  { value: "School", label: "School" },
];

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

export default async function SettingsAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; entity?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { q = "", entity = "ALL" } = await searchParams;
  const logs = await listAuditLogs({
    q: q || undefined,
    entityType: entity,
    limit: 200,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Activity Log"
        subtitle="See who made changes, when, and why"
        badge={
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-slate-600">
            {logs.length}
          </span>
        }
      />

      <TableSection
        filterBar={
          <div className="flex w-full flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <form method="GET" className="flex items-center gap-2">
                {entity !== "ALL" ? (
                  <input type="hidden" name="entity" value={entity} />
                ) : null}
                <input
                  name="q"
                  defaultValue={q}
                  placeholder="Search user, action, summary, reason..."
                  className="h-9 w-64 rounded-lg border border-border bg-white px-3 text-[13px] outline-none focus:border-sky-500 sm:w-80"
                />
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Filter
                </button>
              </form>

              <span className="text-[13px] text-slate-500">
                <strong className="font-mono font-medium text-slate-700">
                  {logs.length}
                </strong>{" "}
                {logs.length === 1 ? "event" : "events"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
              {ENTITY_OPTIONS.map((opt) => {
                const active = entity === opt.value;
                const href =
                  opt.value === "ALL"
                    ? q
                      ? `/settings/audit?q=${encodeURIComponent(q)}`
                      : "/settings/audit"
                    : `/settings/audit?entity=${encodeURIComponent(opt.value)}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
                return (
                  <Link
                    key={opt.value}
                    href={href}
                    className={filterPillClassName(active)}
                  >
                    {opt.label}
                  </Link>
                );
              })}
            </div>
          </div>
        }
      >
        <Table className="[&_[data-slot=table-head]]:px-1.5 [&_[data-slot=table-cell]]:px-1.5">
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-8 text-center">No.</TableHead>
              <TableHead className="w-[116px]">Time</TableHead>
              <TableHead className="w-[100px]">User</TableHead>
              <TableHead>Entity</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Summary</TableHead>
              <TableHead>Changes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {logs.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-10 text-center text-xs text-muted-foreground"
                >
                  <div className="inline-flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-slate-400" />
                    No activity entries recorded yet
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              logs.map((log, idx) => (
                <TableRow key={log.id} className="h-10 text-xs">
                  <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-[10.5px] text-muted-foreground">
                    {formatDateTime(log.createdAt)}
                  </TableCell>
                  <TableCell className="max-w-[100px]">
                    <div className="truncate font-medium text-slate-900">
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
                  <TableCell className="max-w-[130px] truncate">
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
              ))
            )}
          </TableBody>
        </Table>
      </TableSection>
    </div>
  );
}
