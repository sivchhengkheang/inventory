"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Boxes, Building2, DollarSign, Printer, School, Search, X } from "lucide-react";
import {
  CodePill,
  filterTabClassName,
  filterTabTrackClassName,
  gridTableClassName,
  OverviewStrip,
  PageHeader,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCategoryLabel, ITEM_CATEGORY_META } from "@/lib/categories";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";

type FunderDetailProps = {
  funder: {
    id: string;
    name: string;
    organization: string | null;
    phone: string | null;
    email: string | null;
    notes: string | null;
    deployments: Array<{
      id: string;
      deploymentNo: string;
      handoverDate: Date | string;
      stationCount: number;
      allocationType: string;
      unitPrice: { toString(): string } | string | null;
      school: { id: string; name: string; province: string | null } | null;
      labLocation: { id: string; name: string } | null;
      components: Array<{
        id: string;
        serialNumber: string;
        status: string;
        item: {
          sku: string;
          name: string;
          category?: string;
          unitPrice: { toString(): string } | string | null;
        };
      }>;
    }>;
    stations: Array<{
      id: string;
      stationCode: string;
      location: {
        id: string;
        name: string;
        school: { id: string; name: string; province: string | null } | null;
      };
    }>;
    components: Array<{
      id: string;
      serialNumber: string;
      status: string;
      warrantyEnd: Date | string | null;
      item: {
        sku: string;
        name: string;
        model?: string | null;
        category: string;
        unitPrice: { toString(): string } | string | null;
      };
      location: {
        id: string;
        name: string;
        school: { id: string; name: string } | null;
      };
    }>;
  };
};

export function FunderDetailView({ funder }: FunderDetailProps) {
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [query, setQuery] = useState("");

  const uniqueSchools = new Map<
    string,
    { id: string; name: string; province: string | null }
  >();
  const uniqueLabIds = new Set<string>();

  for (const s of funder.stations) {
    if (s.location.school) {
      uniqueSchools.set(s.location.school.id, s.location.school);
      uniqueLabIds.add(s.location.id);
    }
  }
  for (const d of funder.deployments) {
    if (d.school) uniqueSchools.set(d.school.id, d.school);
    if (d.labLocation) uniqueLabIds.add(d.labLocation.id);
  }
  for (const c of funder.components) {
    if (c.location.school) {
      uniqueSchools.set(c.location.school.id, {
        ...c.location.school,
        province: null,
      });
      uniqueLabIds.add(c.location.id);
    }
  }

  const activeUnits = funder.components.filter(
    (c) => c.status === "DEPLOYED" || c.status === "IN_TRANSIT_OUT",
  );

  const totalInvestment = funder.deployments.reduce((sum, d) => {
    const depUnitPrice = d.unitPrice ? Number(d.unitPrice) : null;
    if (d.components.length > 0) {
      return (
        sum +
        d.components.reduce((sub, c) => {
          const p =
            depUnitPrice ?? (c.item.unitPrice ? Number(c.item.unitPrice) : 0);
          return sub + p;
        }, 0)
      );
    }
    return (
      sum + (depUnitPrice ? depUnitPrice * Math.max(1, d.stationCount) : 0)
    );
  }, 0);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of funder.components) {
      counts.set(c.item.category, (counts.get(c.item.category) ?? 0) + 1);
    }
    return counts;
  }, [funder.components]);

  const categoryFilters = useMemo(() => {
    const baseOrder = ITEM_CATEGORY_META.map((c) => c.value);
    const extras = Array.from(categoryCounts.keys())
      .filter((c) => !baseOrder.includes(c))
      .sort();
    return [...baseOrder, ...extras];
  }, [categoryCounts]);

  const q = query.trim().toLowerCase();
  const filteredComponents = useMemo(() => {
    return funder.components.filter((c) => {
      if (selectedCategory !== "ALL" && c.item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        c.serialNumber.toLowerCase().includes(q) ||
        c.item.name.toLowerCase().includes(q) ||
        (c.item.model ?? "").toLowerCase().includes(q) ||
        c.location.name.toLowerCase().includes(q) ||
        (c.location.school?.name ?? "").toLowerCase().includes(q) ||
        formatCategoryLabel(c.item.category).toLowerCase().includes(q)
      );
    });
  }, [funder.components, selectedCategory, q]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={funder.name}
        backHref="/funders"
        subtitle={
          [funder.organization, funder.phone, funder.email]
            .filter(Boolean)
            .join(" · ") || "No contact info recorded"
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs print:hidden"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
        }
      />

      <OverviewStrip
        items={[
          {
            label: "Schools",
            value: uniqueSchools.size,
            icon: <School className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Labs",
            value: uniqueLabIds.size,
            icon: <Building2 className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Items Out",
            value: activeUnits.length,
            sublabel: `/ ${funder.components.length} total`,
            icon: <Boxes className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
          {
            label: "Total Value",
            value: formatCurrency(totalInvestment),
            icon: <DollarSign className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
        ]}
      />

      {funder.notes ? (
        <SurfaceSection
          title="Funder Notes"
          bodyClassName="text-xs text-slate-700"
        >
          {funder.notes}
        </SurfaceSection>
      ) : null}

      <TableSection title="Orders Sent" count={funder.deployments.length}>
        <Table className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[18%]">Deployment</TableHead>
              <TableHead className="w-[34%]">School · Lab</TableHead>
              <TableHead className="w-[14%]">Type</TableHead>
              <TableHead className="w-[14%]">Items Sent</TableHead>
              <TableHead className="w-[20%] text-right">Handover Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {funder.deployments.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No sponsored deployments recorded yet
                </TableCell>
              </TableRow>
            ) : (
              funder.deployments.map((d) => (
                <TableRow key={d.id} className="text-xs">
                  <TableCell>
                    <CodePill>{d.deploymentNo}</CodePill>
                  </TableCell>
                  <TableCell className="truncate">
                    {d.school ? (
                      <Link
                        href={`/schools/${d.school.id}`}
                        className="font-medium text-sky-700 hover:underline"
                      >
                        {d.school.name}
                        {d.labLocation ? ` · ${d.labLocation.name}` : ""}
                      </Link>
                    ) : (
                      (d.labLocation?.name ?? "External")
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={d.allocationType} />
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {d.components.length || d.stationCount} items
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-slate-500">
                    {formatDate(d.handoverDate)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableSection>

      <TableSection
        title="Items List by Category"
        count={filteredComponents.length}
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <div className={filterTabTrackClassName}>
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={filterTabClassName(selectedCategory === "ALL")}
              >
                All
              </button>
              {categoryFilters.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={filterTabClassName(selectedCategory === cat)}
                >
                  {formatCategoryLabel(cat)}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter S/N, item, school, lab..."
                className="h-8 w-full rounded-lg border-slate-200/80 bg-white pr-7 pl-8 text-xs placeholder:text-slate-400"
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
        }
      >
        <Table className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[13%]">Category</TableHead>
              <TableHead className="w-[18%]">Serial Number</TableHead>
              <TableHead className="w-[21%]">Item / Model</TableHead>
              <TableHead className="w-[22%]">School · Lab</TableHead>
              <TableHead className="w-[12%]">Status</TableHead>
              <TableHead className="w-[14%] text-right">Warranty</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredComponents.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  {q || selectedCategory !== "ALL"
                    ? "No items match this category or filter"
                    : "No serialized units linked to this sponsor"}
                </TableCell>
              </TableRow>
            ) : (
              filteredComponents.map((c) => {
                const w = formatWarrantySummary(
                  c.warrantyEnd ? new Date(c.warrantyEnd) : null,
                );
                return (
                  <TableRow key={c.id} className="text-xs">
                    <TableCell>
                      <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {formatCategoryLabel(c.item.category)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <CodePill
                        href={`/inventory/units/${encodeURIComponent(c.serialNumber)}`}
                      >
                        {c.serialNumber}
                      </CodePill>
                    </TableCell>
                    <TableCell className="truncate font-medium">
                      <span>{c.item.name}</span>
                      {c.item.model ? (
                        <span className="ml-1.5 text-slate-400">
                          · {c.item.model}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="truncate text-slate-600">
                      {c.location.school ? (
                        <Link
                          href={`/schools/${c.location.school.id}`}
                          className="text-sky-700 hover:underline"
                        >
                          {c.location.school.name} · {c.location.name}
                        </Link>
                      ) : (
                        c.location.name
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={c.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      {c.warrantyEnd ? (
                        <StatusBadge
                          value={w.valid ? "VALID" : "EXPIRED"}
                          label={w.label}
                          tone={w.valid ? "green" : "red"}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableSection>
    </div>
  );
}
