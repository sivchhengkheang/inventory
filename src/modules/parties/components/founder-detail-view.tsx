"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import {
  CodePill,
  filterPillClassName,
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
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";

type FounderDetailProps = {
  founder: {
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

export function FounderDetailView({ founder }: FounderDetailProps) {
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [query, setQuery] = useState("");

  const uniqueSchools = new Map<
    string,
    { id: string; name: string; province: string | null }
  >();
  const uniqueLabIds = new Set<string>();

  for (const s of founder.stations) {
    if (s.location.school) {
      uniqueSchools.set(s.location.school.id, s.location.school);
      uniqueLabIds.add(s.location.id);
    }
  }
  for (const d of founder.deployments) {
    if (d.school) uniqueSchools.set(d.school.id, d.school);
    if (d.labLocation) uniqueLabIds.add(d.labLocation.id);
  }
  for (const c of founder.components) {
    if (c.location.school) {
      uniqueSchools.set(c.location.school.id, {
        ...c.location.school,
        province: null,
      });
      uniqueLabIds.add(c.location.id);
    }
  }

  const activeUnits = founder.components.filter(
    (c) => c.status === "DEPLOYED" || c.status === "IN_TRANSIT_OUT"
  );

  const totalInvestment = founder.deployments.reduce((sum, d) => {
    const depUnitPrice = d.unitPrice ? Number(d.unitPrice) : null;
    if (d.components.length > 0) {
      return (
        sum +
        d.components.reduce((sub, c) => {
          const p =
            depUnitPrice ??
            (c.item.unitPrice ? Number(c.item.unitPrice) : 0);
          return sub + p;
        }, 0)
      );
    }
    return sum + (depUnitPrice ? depUnitPrice * Math.max(1, d.stationCount) : 0);
  }, 0);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of founder.components) {
      counts.set(c.item.category, (counts.get(c.item.category) ?? 0) + 1);
    }
    return counts;
  }, [founder.components]);

  const categoryFilters = useMemo(() => {
    const baseOrder = ITEM_CATEGORY_META.map((c) => c.value);
    const extras = Array.from(categoryCounts.keys())
      .filter((c) => !baseOrder.includes(c))
      .sort();
    return [...baseOrder, ...extras];
  }, [categoryCounts]);

  const q = query.trim().toLowerCase();
  const filteredComponents = useMemo(() => {
    return founder.components.filter((c) => {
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
  }, [founder.components, selectedCategory, q]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={founder.name}
        backHref="/founders"
        subtitle={
          [founder.organization, founder.phone, founder.email]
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

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="clay-surface rounded-2xl border border-white/80 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">Schools</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {uniqueSchools.size}
          </p>
        </div>
        <div className="clay-surface rounded-2xl border border-white/80 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">Labs</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-700">
            {uniqueLabIds.size}
          </p>
        </div>
        <div className="clay-surface rounded-2xl border border-white/80 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">Items Out</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
            {activeUnits.length}
            <span className="ml-1.5 text-xs font-normal text-slate-400">
              / {founder.components.length} total
            </span>
          </p>
        </div>
        <div className="clay-surface rounded-2xl border border-white/80 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">Total Value</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(totalInvestment)}
          </p>
        </div>
      </div>

      {founder.notes ? (
        <SurfaceSection title="Founder Notes" bodyClassName="text-xs text-slate-700">
          {founder.notes}
        </SurfaceSection>
      ) : null}

      <TableSection title="Orders Sent" count={founder.deployments.length}>
        <Table>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Deployment</TableHead>
              <TableHead>School · Lab</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Items Sent</TableHead>
              <TableHead>Handover Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {founder.deployments.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No sponsored deployments recorded yet
                </TableCell>
              </TableRow>
            ) : (
              founder.deployments.map((d, idx) => (
                <TableRow key={d.id} className="h-9 text-xs">
                  <TableCell className="text-center font-mono text-slate-400">
                    {idx + 1}
                  </TableCell>
                  <TableCell>
                    <CodePill>{d.deploymentNo}</CodePill>
                  </TableCell>
                  <TableCell>
                    {d.school ? (
                      <Link
                        href={`/schools/${d.school.id}`}
                        className="font-medium text-sky-700 hover:underline"
                      >
                        {d.school.name}
                        {d.labLocation ? ` · ${d.labLocation.name}` : ""}
                      </Link>
                    ) : (
                      d.labLocation?.name ?? "External"
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={d.allocationType} />
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {d.components.length || d.stationCount} items
                  </TableCell>
                  <TableCell className="font-mono text-muted-foreground">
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
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={filterPillClassName(selectedCategory === "ALL")}
              >
                <span>All</span>
                <span
                  className={cn(
                    "font-mono text-xs tabular-nums",
                    selectedCategory === "ALL" ? "text-sky-100" : "text-slate-400"
                  )}
                >
                  {founder.components.length}
                </span>
              </button>
              {categoryFilters.map((cat) => {
                const count = categoryCounts.get(cat) ?? 0;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={filterPillClassName(active)}
                  >
                    <span>{formatCategoryLabel(cat)}</span>
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        active ? "text-sky-100" : "text-slate-400"
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter S/N, item, school, lab..."
              className="h-9 w-64 text-xs"
            />
          </div>
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Serial Number</TableHead>
              <TableHead>Item / Model</TableHead>
              <TableHead>School · Lab</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Warranty</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredComponents.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  {q || selectedCategory !== "ALL"
                    ? "No items match this category or filter"
                    : "No serialized units linked to this sponsor"}
                </TableCell>
              </TableRow>
            ) : (
              filteredComponents.map((c, idx) => {
                const w = formatWarrantySummary(
                  c.warrantyEnd ? new Date(c.warrantyEnd) : null
                );
                return (
                  <TableRow key={c.id} className="h-9 text-xs">
                    <TableCell className="text-center font-mono text-slate-400">
                      {idx + 1}
                    </TableCell>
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
                    <TableCell className="font-medium">
                      <span>{c.item.name}</span>
                      {c.item.model ? (
                        <span className="ml-1.5 text-muted-foreground">
                          · {c.item.model}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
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
                    <TableCell>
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
