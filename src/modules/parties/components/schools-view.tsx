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
  Search,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  gridTableClassName,
  OverviewStrip,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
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
      <PageHeader title="Schools & Labs" />

      <OverviewStrip
        columns={3}
        items={[
          {
            label: "Schools",
            value: schools.length,
            sublabel: "campuses",
            icon: <School className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Labs",
            value: totalLabs,
            sublabel: "active rooms",
            icon: <Building2 className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Items Out",
            value: totalItemsInLabs,
            sublabel: "across schools",
            icon: <Boxes className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
        ]}
      />

      <TableSection
        commandBar={
          <>
            <ResponsiveFilterTabs
              value={statusFilter}
              onValueChange={setStatusFilter}
              mobilePrefix="Status"
              ariaLabel="Filter schools by status"
              options={[
                { value: "ALL", label: "All" },
                { value: "GOOD", label: "All Good" },
                { value: "REPAIR", label: "In Repair" },
                { value: "EMPTY", label: "No Items" },
              ]}
            />

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search school, province, contact..."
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
                {filtered.length === 1 ? "school" : "schools"}
              </span>
              <span>{totalItemsInLabs} items deployed</span>
            </>
          ) : undefined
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
                      href="/locations"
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
          <>
            <div className="divide-y divide-slate-100 md:hidden">
              {filtered.map((s) => (
                <div
                  key={s.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a, button")) return;
                    router.push(`/schools/${s.id}`);
                  }}
                  className="cursor-pointer space-y-2 p-3.5 text-xs transition-colors active:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/schools/${s.id}`}
                        className="block truncate text-[13px] font-semibold text-slate-900 hover:text-sky-700"
                      >
                        {s.name}
                      </Link>
                      <p className="truncate text-[11px] text-slate-500">
                        {[s.province, s.focalPerson, s.phone]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                    </div>
                    {s.totalItems === 0 ? (
                      <StatusBadge value="NONE" label="No Items" tone="gray" />
                    ) : s.inRepairCount > 0 ? (
                      <StatusBadge
                        value="IN_REPAIR"
                        label={`${s.inRepairCount} Repair`}
                        tone="red"
                      />
                    ) : (
                      <StatusBadge value="ACTIVE" label="All Good" tone="green" />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>
                        <strong className="font-mono text-slate-800">
                          {s.labCount}
                        </strong>{" "}
                        {s.labCount === 1 ? "lab" : "labs"} ·{" "}
                        <strong className="font-mono text-slate-800">
                          {s.totalItems}
                        </strong>{" "}
                        items
                      </span>
                      {s.mapUrl ? (
                        <a
                          href={s.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/75"
                        >
                          <MapPin className="h-3 w-3" />
                          Map
                          <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                        </a>
                      ) : null}
                    </div>
                    <Link href={`/schools/${s.id}`} className={rowActionClassName}>
                      View
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block">
              <Table compact className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <SortableTableHead
                      label="School"
                      active={sortField === "name"}
                      direction={sortDirection}
                      onSort={() => toggleSort("name")}
                      className="w-[26%]"
                    />
                    <TableHead className="w-[16%]">Province &amp; Map</TableHead>
                    <TableHead className="w-[19%]">Focal Contact</TableHead>
                    <SortableTableHead
                      label="Labs"
                      active={sortField === "labs"}
                      direction={sortDirection}
                      onSort={() => toggleSort("labs")}
                      className="w-[7%]"
                    />
                    <SortableTableHead
                      label="Items"
                      active={sortField === "items"}
                      direction={sortDirection}
                      onSort={() => toggleSort("items")}
                      className="w-[7%]"
                    />
                    <TableHead className="w-[15%]">Status</TableHead>
                    <TableHead className="w-[10%] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((s) => (
                    <TableRow
                      key={s.id}
                      className="cursor-pointer text-xs"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a, button")) return;
                        router.push(`/schools/${s.id}`);
                      }}
                    >
                      <TableCell className="font-medium">
                        <Link
                          href={`/schools/${s.id}`}
                          className="block truncate text-slate-800 hover:text-sky-700"
                        >
                          {s.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-slate-600">
                        <div className="flex flex-wrap items-center justify-start gap-1.5">
                          <span>{s.province ?? "—"}</span>
                          {s.mapUrl ? (
                            <a
                              href={s.mapUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/75 hover:bg-emerald-100/80"
                            >
                              <MapPin className="h-3 w-3" />
                              Map
                              <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                            </a>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell
                        className="truncate text-slate-500"
                        title={[s.focalPerson, s.phone]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {[s.focalPerson, s.phone].filter(Boolean).join(" · ") ||
                          "—"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.labCount}
                      </TableCell>
                      <TableCell className="font-mono tabular-nums">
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
                          <StatusBadge
                            value="ACTIVE"
                            label="All Good"
                            tone="green"
                          />
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/schools/${s.id}`}
                          className={rowActionClassName}
                        >
                          View
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </TableSection>
    </div>
  );
}
