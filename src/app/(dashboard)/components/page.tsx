import Link from "next/link";
import { ChevronRight, Cpu } from "lucide-react";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  buildSpecTags,
  CodePill,
  PageHeader,
  rowActionClassName,
  SpecTags,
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
import { formatCurrency } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import { ComponentsFilterBar } from "@/modules/inventory/components/components-filter-bar";
import { listComponentUnits } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function ComponentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; category?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { q = "", status = "ALL", category = "ALL" } = await searchParams;
  const units = await listComponentUnits({ q, status, category });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Serial Search"
        subtitle="Find any item by S/N across stock, schools, and repairs"
      />

      <ComponentsFilterBar
        initialQ={q}
        initialStatus={status}
        initialCategory={category}
      />

      {units.length === 0 ? (
        <EmptyState icon={Cpu} title="No matching components" />
      ) : (
        <TableSection
          commandBar={
            <>
              <span className="text-xs font-medium text-slate-700">
                Serialized Units
              </span>
              <span className="text-xs text-slate-500">
                <strong className="font-mono font-medium text-slate-700">
                  {units.length}
                </strong>{" "}
                units
              </span>
            </>
          }
        >
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-8 text-center">No.</TableHead>
                <TableHead>Item / Model</TableHead>
                <TableHead>S/N</TableHead>
                <TableHead>Specs</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Warranty</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {units.map((unit, idx) => {
                const warranty = formatWarrantySummary(unit.warrantyEnd);
                const model = unit.model ?? unit.item.model ?? null;
                const specTags = buildSpecTags(
                  [
                    unit.cpu ?? unit.item.cpu,
                    unit.ram ?? unit.item.ram,
                    unit.storage ?? unit.item.storage,
                  ],
                  unit.item.specs
                );
                const price =
                  unit.deployment?.unitPrice?.toString() ??
                  unit.item.unitPrice?.toString() ??
                  null;
                const locationLabel = unit.location.school
                  ? unit.location.school.name.toLowerCase() ===
                    unit.location.name.toLowerCase()
                    ? unit.location.school.name
                    : `${unit.location.school.name} · ${unit.location.name}`
                  : unit.deployment?.recipientName
                    ? `${unit.deployment.recipientName}${
                        unit.deployment.recipientPhone
                          ? ` (${unit.deployment.recipientPhone})`
                          : ""
                      }`
                    : unit.location.name;

                return (
                  <TableRow key={unit.id} className="h-11 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="max-w-[125px]">
                      <div className="truncate font-semibold text-slate-900" title={unit.item.name}>
                        {unit.item.name}
                      </div>
                      {model ? (
                        <div className="truncate text-[11px] text-slate-500" title={model}>
                          {model}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <CodePill
                        href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                        className="px-1.5 py-0.5 text-[10.5px]"
                      >
                        {unit.serialNumber}
                      </CodePill>
                    </TableCell>
                    <TableCell className="max-w-[145px] whitespace-normal">
                      <SpecTags tags={specTags} />
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium tabular-nums text-slate-800">
                      {price ? formatCurrency(price) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <StatusBadge value={unit.status} />
                        {unit.returnedAt ? <StatusBadge value="RETURNED" /> : null}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[105px] truncate text-slate-700" title={locationLabel}>
                      {unit.location.school ? (
                        <Link
                          href={`/schools/${unit.location.school.id}`}
                          className="hover:text-sky-700 hover:underline"
                        >
                          {locationLabel}
                        </Link>
                      ) : (
                        locationLabel
                      )}
                    </TableCell>
                    <TableCell>
                      {unit.warrantyEnd ? (
                        <StatusBadge
                          value={warranty.valid ? "VALID" : "EXPIRED"}
                          label={warranty.label}
                          tone={warranty.valid ? "green" : "red"}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                        className={`${rowActionClassName} h-7 px-2.5 text-[11px]`}
                      >
                        View
                        <ChevronRight className="h-3 w-3" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableSection>
      )}
    </div>
  );
}
