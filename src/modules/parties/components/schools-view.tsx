"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Building2,
  ChevronRight,
  ExternalLink,
  MapPin,
  School,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import {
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
import { cn } from "@/lib/utils";

interface SchoolSummaryRow {
  id: string;
  name: string;
  code: string | null;
  province: string | null;
  focalPerson: string | null;
  phone: string | null;
  mapUrl?: string | null;
  labCount: number;
  totalItems: number;
  inRepairCount: number;
  deploymentsCount: number;
  ticketsCount: number;
}

type SchoolStatusFilter = "ALL" | "GOOD" | "REPAIR" | "EMPTY";

function getSchoolStatusKey(s: SchoolSummaryRow): SchoolStatusFilter {
  if (s.totalItems === 0) return "EMPTY";
  if (s.inRepairCount > 0) return "REPAIR";
  return "GOOD";
}

export function SchoolsView({ schools }: { schools: SchoolSummaryRow[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SchoolStatusFilter>("ALL");
  const [sortField, setSortField] = useState<"name" | "labs" | "items" | null>(
    null
  );
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  function toggleSort(field: "name" | "labs" | "items") {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = schools.filter((s) => {
      if (statusFilter !== "ALL" && getSchoolStatusKey(s) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.code ?? "").toLowerCase().includes(q) ||
        (s.province ?? "").toLowerCase().includes(q) ||
        (s.focalPerson ?? "").toLowerCase().includes(q) ||
        (s.phone ?? "").toLowerCase().includes(q)
      );
    });
    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === "name") return a.name.localeCompare(b.name) * mult;
      if (sortField === "labs") return (a.labCount - b.labCount) * mult;
      return (a.totalItems - b.totalItems) * mult;
    });
  }, [schools, query, statusFilter, sortField, sortDirection]);

  const totalLabs = schools.reduce((sum, s) => sum + s.labCount, 0);
  const totalItemsInLabs = schools.reduce((sum, s) => sum + s.totalItems, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Schools & Labs"
        subtitle="Partner schools created from Locations, lab rooms, and deployed items"
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Schools</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {schools.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Partner campuses
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <School className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Labs</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {totalLabs}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Active lab rooms
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Building2 className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Items in Labs</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {totalItemsInLabs}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Deployed across schools
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Boxes className="h-4 w-4" />
          </span>
        </div>
      </div>

      <TableSection
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search school, code, province, contact..."
                className="h-9 w-64 text-[13px] sm:w-72"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: "ALL", label: "All" },
                    { value: "GOOD", label: "All Good" },
                    { value: "REPAIR", label: "In Repair" },
                    { value: "EMPTY", label: "No Items" },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      className={filterPillClassName(active)}
                    >
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "school" : "schools"}
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={School}
              title={
                query.trim() || statusFilter !== "ALL"
                  ? "No schools match this filter"
                  : "No schools added yet"
              }
              action={
                schools.length === 0 ? (
                  <div className="flex flex-col items-center gap-2">
                    <p className="text-xs text-slate-500">
                      Add schools in Manage → Locations with type School Lab.
                    </p>
                    <Link
                      href="/settings/locations"
                      className={cn(
                        buttonVariants({ size: "sm" }),
                        "h-8 text-xs"
                      )}
                    >
                      Go to Locations
                    </Link>
                  </div>
                ) : undefined
              }
            />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-10 text-center">No.</TableHead>
                <SortableTableHead
                  label="School"
                  active={sortField === "name"}
                  direction={sortDirection}
                  onSort={() => toggleSort("name")}
                />
                <TableHead>Province &amp; Map</TableHead>
                <TableHead>Focal Contact</TableHead>
                <SortableTableHead
                  label="Labs"
                  align="right"
                  active={sortField === "labs"}
                  direction={sortDirection}
                  onSort={() => toggleSort("labs")}
                />
                <SortableTableHead
                  label="Items"
                  align="right"
                  active={sortField === "items"}
                  direction={sortDirection}
                  onSort={() => toggleSort("items")}
                />
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s, idx) => (
                <TableRow
                  key={s.id}
                  className="h-11 cursor-pointer text-xs"
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button")) return;
                    router.push(`/schools/${s.id}`);
                  }}
                >
                  <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="max-w-[230px] font-medium">
                    <Link
                      href={`/schools/${s.id}`}
                      className="inline-flex max-w-full items-center gap-2 text-slate-900 hover:text-sky-700"
                    >
                      <InitialAvatar name={s.name} />
                      <span className="truncate">{s.name}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{s.province ?? "—"}</span>
                      {s.mapUrl ? (
                        <a
                          href={s.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="clay-pill inline-flex h-6 items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100/80"
                        >
                          <MapPin className="h-3 w-3" />
                          Map
                          <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                        </a>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-[170px] truncate text-muted-foreground" title={[s.focalPerson, s.phone].filter(Boolean).join(" · ")}>
                    {[s.focalPerson, s.phone].filter(Boolean).join(" · ") || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.labCount}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {s.totalItems}
                  </TableCell>
                  <TableCell>
                    {s.totalItems === 0 ? (
                      <StatusBadge value="NONE" label="No Items" tone="gray" />
                    ) : s.inRepairCount > 0 ? (
                      <StatusBadge
                        value="IN_REPAIR"
                        label={`${s.inRepairCount} In Repair`}
                        tone="red"
                      />
                    ) : (
                      <StatusBadge value="ACTIVE" label="All Good" tone="green" />
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link href={`/schools/${s.id}`} className={rowActionClassName}>
                      View
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableSection>
    </div>
  );
}
