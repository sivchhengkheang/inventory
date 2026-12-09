import Link from "next/link";
import { Cpu } from "lucide-react";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  PageHeader,
  rowActionClassName,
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
        subtitle="Find any item by S/N across HQ, schools, and repairs"
        badge={
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-slate-600">
            {units.length}
          </span>
        }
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
          <Table>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>S/N</TableHead>
                <TableHead>Barcode</TableHead>
                <TableHead>CPU</TableHead>
                <TableHead>RAM</TableHead>
                <TableHead>Storage</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Recipient / Location</TableHead>
                <TableHead>1-Yr Warranty</TableHead>
                <TableHead>Remark</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {units.map((unit, idx) => {
                const warranty = formatWarrantySummary(unit.warrantyEnd);
                const model = unit.model ?? unit.item.model ?? "—";
                const barcode = unit.barcode ?? unit.assetTag ?? null;
                const cpu = unit.cpu ?? unit.item.cpu ?? "—";
                const ram = unit.ram ?? unit.item.ram ?? "—";
                const storage = unit.storage ?? unit.item.storage ?? "—";
                const price =
                  unit.deployment?.unitPrice?.toString() ??
                  unit.item.unitPrice?.toString() ??
                  null;
                return (
                  <TableRow key={unit.id} className="h-10 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {unit.item.name}
                    </TableCell>
                    <TableCell className="text-slate-600">{model}</TableCell>
                    <TableCell>
                      <CodePill
                        href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                      >
                        {unit.serialNumber}
                      </CodePill>
                    </TableCell>
                    <TableCell>
                      {barcode ? (
                        <CodePill>{barcode}</CodePill>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-slate-600">{cpu}</TableCell>
                    <TableCell className="font-mono text-slate-700">{ram}</TableCell>
                    <TableCell className="font-mono text-slate-700">{storage}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-slate-700">
                      {price ? formatCurrency(price) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <StatusBadge value={unit.status} />
                        {unit.returnedAt ? <StatusBadge value="RETURNED" /> : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      {unit.location.school ? (
                        <Link
                          href={`/schools/${unit.location.school.id}`}
                          className="hover:underline"
                        >
                          {unit.location.school.name} · {unit.location.name}
                        </Link>
                      ) : unit.deployment?.recipientName ? (
                        <span>
                          {unit.deployment.recipientName}
                          {unit.deployment.recipientPhone
                            ? ` (${unit.deployment.recipientPhone})`
                            : ""}
                        </span>
                      ) : (
                        unit.location.name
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
                    <TableCell
                      className="max-w-40 truncate text-muted-foreground"
                      title={unit.remark ?? unit.notes ?? undefined}
                    >
                      {unit.remark ?? unit.notes ?? "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                        className={rowActionClassName}
                      >
                        View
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
