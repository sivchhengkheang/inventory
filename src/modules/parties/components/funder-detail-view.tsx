"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, Search, X } from "lucide-react";
import {
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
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
import { formatCategoryLabel, ITEM_CATEGORY_META } from "@/lib/categories";
import { cn, formatDate } from "@/lib/utils";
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
    <div className="min-w-0 space-y-3 overflow-x-hidden md:space-y-4">
      <div className="grid grid-cols-1 items-start gap-2 min-[1740px]:grid-cols-[1fr_minmax(0,80rem)_1fr] min-[1740px]:gap-4">
        <div className="hidden md:block print:hidden min-[1740px]:flex min-[1740px]:justify-start">
          <Link
            href="/funders"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-ml-2 h-7 gap-1.5 text-slate-600 sm:h-7 min-[1740px]:ml-0",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="mx-auto w-full min-w-0 max-w-7xl print:max-w-none">
          <PageHeader
            title={funder.name}
            backHref="/funders"
            mobileBackOnly
            subtitle={
              [funder.organization, funder.phone, funder.email].filter(Boolean)
                .length > 0 ? (
                <span className="hidden md:inline">
                  {[funder.organization, funder.phone, funder.email]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : undefined
            }
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Print"
                className="h-9 w-9 rounded-full border-black/[0.06] bg-white p-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:h-8.5 md:w-auto md:rounded-lg md:border-slate-200/90 md:px-3 md:text-xs md:shadow-none print:hidden"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4 md:h-3.5 md:w-3.5" />
                <span className="hidden md:inline">Print</span>
              </Button>
            }
          />
        </div>

        <div className="hidden min-[1740px]:block" aria-hidden="true" />
      </div>

      {/* Mobile: Clean funder contact info strip */}
      {[funder.organization, funder.phone, funder.email].filter(Boolean).length >
      0 ? (
        <div className="rounded-2xl bg-white px-3.5 py-2.5 text-[12px] text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:hidden print:hidden">
          <p className="break-words [overflow-wrap:anywhere]">
            {[funder.organization, funder.phone, funder.email]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      ) : null}

      <div className="mx-auto w-full min-w-0 max-w-7xl space-y-3 md:space-y-4 print:max-w-none">
      {funder.notes ? (
        <SurfaceSection
          title="Funder Notes"
          bodyClassName="break-words text-xs text-slate-700 [overflow-wrap:anywhere]"
        >
          {funder.notes}
        </SurfaceSection>
      ) : null}

      <TableSection title="Orders Sent" count={funder.deployments.length}>
        <MobileCardList>
          {funder.deployments.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              No sponsored deployments recorded yet
            </p>
          ) : (
            funder.deployments.map((d) => {
              const count = d.components.length || d.stationCount;
              const dest = d.school
                ? `${d.school.name}${d.labLocation ? ` · ${d.labLocation.name}` : ""}`
                : (d.labLocation?.name ?? "External");
              return (
                <MobileRecordCard
                  key={`m-d-${d.id}`}
                  href={d.school ? `/schools/${d.school.id}` : undefined}
                  showChevron={Boolean(d.school)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-slate-800">
                        {d.deploymentNo}
                      </p>
                      <p className="truncate text-[12.5px] font-medium text-sky-700">
                        {dest}
                      </p>
                    </div>
                    <StatusBadge value={d.allocationType} className="shrink-0" />
                  </div>
                  <MobileCardMeta>
                    <span className="tabular-nums">
                      {count} {count === 1 ? "item" : "items"}
                    </span>
                    <span className="ml-auto tabular-nums">
                      {formatDate(d.handoverDate)}
                    </span>
                  </MobileCardMeta>
                </MobileRecordCard>
              );
            })
          )}
        </MobileCardList>
        <div className="hidden md:block">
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
                    {(() => {
                      const count = d.components.length || d.stationCount;
                      return `${count} ${count === 1 ? "item" : "items"}`;
                    })()}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-slate-500">
                    {formatDate(d.handoverDate)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        </div>
      </TableSection>

      <TableSection
        title="Items List by Category"
        count={filteredComponents.length}
        filterBar={
          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <ResponsiveFilterTabs
              value={selectedCategory}
              onValueChange={setSelectedCategory}
              mobilePrefix="Category"
              ariaLabel="Filter items by category"
              options={[
                { value: "ALL", label: "All" },
                ...categoryFilters.map((cat) => ({
                  value: cat,
                  label: formatCategoryLabel(cat),
                })),
              ]}
            />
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
        <MobileCardList>
          {filteredComponents.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              {q || selectedCategory !== "ALL"
                ? "No items match this category or filter"
                : "No serialized units linked to this sponsor"}
            </p>
          ) : (
            filteredComponents.map((c) => {
              const w = formatWarrantySummary(
                c.warrantyEnd ? new Date(c.warrantyEnd) : null,
              );
              return (
                <MobileRecordCard
                  key={`m-c-${c.id}`}
                  href={`/inventory/units/${encodeURIComponent(c.serialNumber)}`}
                  showChevron
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-slate-900">
                        {c.item.name}
                      </p>
                      <p className="truncate font-mono text-[11px] font-semibold text-sky-700">
                        {c.serialNumber}
                      </p>
                    </div>
                    <StatusBadge value={c.status} className="shrink-0" />
                  </div>
                  <MobileCardMeta>
                    <span>{formatCategoryLabel(c.item.category)}</span>
                    <span className="truncate">
                      {c.location.school
                        ? `${c.location.school.name} · ${c.location.name}`
                        : c.location.name}
                    </span>
                    {c.warrantyEnd ? (
                      <StatusBadge
                        value={w.valid ? "VALID" : "EXPIRED"}
                        label={w.label}
                        tone={w.valid ? "green" : "red"}
                      />
                    ) : null}
                  </MobileCardMeta>
                </MobileRecordCard>
              );
            })
          )}
        </MobileCardList>
        <div className="hidden md:block">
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
        </div>
      </TableSection>
      </div>
    </div>
  );
}
