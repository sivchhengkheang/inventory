import Link from "next/link";
import { CopyButton } from "@/components/shared/copy-button";
import {
  gridTableClassName,
  PageHeader,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
import { ReturnUnitButton } from "@/components/shared/return-unit-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import type { getComponentTimeline } from "@/modules/inventory/ledger.service";

type UnitDetailData = NonNullable<
  Awaited<ReturnType<typeof getComponentTimeline>>
>;

export function UnitDetailView({
  unit,
  backHref = "/inventory",
}: {
  unit: UnitDetailData;
  backHref?: string;
}) {
  const warranty = formatWarrantySummary(unit.warrantyEnd);

  return (
    <div className="space-y-4">
      <PageHeader
        title={unit.serialNumber}
        monoTitle
        backHref={backHref}
        badge={
          <>
            <CopyButton value={unit.serialNumber} />
            <StatusBadge value={unit.status} />
            {unit.returnedAt ? <StatusBadge value="RETURNED" /> : null}
          </>
        }
        subtitle={`${unit.item.sku} · ${unit.item.name}`}
        actions={
          unit.status === "DEPLOYED" ? (
            <div className="flex flex-wrap items-center gap-2">
              <ReturnUnitButton
                componentUnitId={unit.id}
                serialNumber={unit.serialNumber}
              />
              <Link
                href={`/service/new?componentId=${unit.id}`}
                className={cn(buttonVariants({ size: "sm" }), "h-8 text-xs")}
              >
                Collect Faulty
              </Link>
            </div>
          ) : undefined
        }
      />

      <SurfaceSection bodyClassName="grid gap-3 text-xs sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Location</p>
          <p className="mt-0.5 font-medium">
            {unit.location.school
              ? `${unit.location.school.name} · ${unit.location.name}`
              : unit.location.name}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Sponsor</p>
          <p className="mt-0.5 font-medium">
            {unit.funder ? (
              <Link
                href={`/funders/${unit.funder.id}`}
                className="text-sky-700 hover:underline"
              >
                {unit.funder.name}
              </Link>
            ) : (
              "—"
            )}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Warranty</p>
          <p className="mt-0.5 font-medium">
            {unit.warrantyEnd ? (
              <StatusBadge
                value={warranty.valid ? "VALID" : "EXPIRED"}
                label={warranty.label}
                tone={warranty.valid ? "green" : "red"}
              />
            ) : (
              "Not started"
            )}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Received / Handover</p>
          <p className="tabular-nums mt-0.5">
            {formatDate(unit.receivedAt)} / {formatDate(unit.warrantyStart)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Brand / Model / Barcode</p>
          <p className="mt-0.5 font-medium">
            {[unit.brand ?? unit.item.brand, unit.model ?? unit.item.model]
              .filter(Boolean)
              .join(" ") || "—"}
            {(unit.barcode ?? unit.assetTag) ? (
              <span className="ml-1.5 font-mono text-slate-600">
                · {unit.barcode ?? unit.assetTag}
              </span>
            ) : null}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">CPU</p>
          <p className="mt-0.5 font-medium">
            {unit.cpu ?? unit.item.cpu ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">RAM / Storage</p>
          <p className="mt-0.5 font-mono">
            {unit.ram ?? unit.item.ram ?? "—"} /{" "}
            {unit.storage ?? unit.item.storage ?? "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">OS / Ports</p>
          <p className="mt-0.5 font-medium">
            {[unit.os ?? unit.item.os, unit.item.specs]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Allocation / Recipient</p>
          <p className="mt-0.5 font-medium">
            {unit.deployment
              ? `${unit.deployment.allocationType} · ${unit.deployment.recipientName ?? unit.funder?.name ?? unit.deployment.deploymentNo}${unit.deployment.recipientPhone ? ` (${unit.deployment.recipientPhone})` : ""}`
              : (unit.funder?.name ?? "—")}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Price / Returned</p>
          <p className="tabular-nums mt-0.5">
            {formatCurrency(
              unit.deployment?.unitPrice?.toString() ??
                unit.item.unitPrice?.toString(),
            )}
            {unit.returnedAt
              ? ` · Returned ${formatDate(unit.returnedAt)}`
              : ""}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-muted-foreground">Remark / Note</p>
          <p className="mt-0.5 text-slate-700">
            {unit.remark ?? unit.notes ?? "—"}
          </p>
        </div>
      </SurfaceSection>

      {unit.replacedAsOld.length > 0 || unit.replacedAsNew.length > 0 ? (
        <SurfaceSection
          title="Replacement Links"
          bodyClassName="space-y-1 text-xs"
        >
          {unit.replacedAsOld.map((r) => (
            <p key={r.id} className="text-muted-foreground">
              Replaced by{" "}
              <Link
                href={`/inventory/units/${encodeURIComponent(r.newComponent.serialNumber)}`}
                className="font-mono text-sky-700 hover:underline"
              >
                {r.newComponent.serialNumber}
              </Link>{" "}
              ({r.replacementType.replaceAll("_", " ")})
            </p>
          ))}
          {unit.replacedAsNew.map((r) => (
            <p key={r.id} className="text-muted-foreground">
              Replaced faulty{" "}
              <Link
                href={`/inventory/units/${encodeURIComponent(r.oldComponent.serialNumber)}`}
                className="font-mono text-sky-700 hover:underline"
              >
                {r.oldComponent.serialNumber}
              </Link>{" "}
              ({r.replacementType.replaceAll("_", " ")})
            </p>
          ))}
        </SurfaceSection>
      ) : null}

      <TableSection title="Movement Ledger" count={unit.movements.length}>
        <Table className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[17%]">Time</TableHead>
              <TableHead className="w-[15%]">Type</TableHead>
              <TableHead className="w-[27%]">Route</TableHead>
              <TableHead className="w-[25%]">Ref / Note</TableHead>
              <TableHead className="w-[16%] text-right">By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {unit.movements.map((m) => (
              <TableRow key={m.id} className="text-xs">
                <TableCell className="tabular-nums whitespace-nowrap text-slate-500">
                  {formatDateTime(m.createdAt)}
                </TableCell>
                <TableCell>
                  <StatusBadge value={m.movementType} />
                </TableCell>
                <TableCell className="truncate">
                  {m.fromLocation?.name ?? "Office"} →{" "}
                  {m.toLocation?.name ?? "Consumed"}
                </TableCell>
                <TableCell className="truncate text-slate-500">
                  {[m.referenceId, m.note].filter(Boolean).join(" · ") || "—"}
                </TableCell>
                <TableCell className="truncate text-right text-slate-500">
                  {m.performedBy.name}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSection>

      {unit.tickets.length > 0 ? (
        <TableSection title="Service Tickets" count={unit.tickets.length}>
          <Table className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[18%]">Ticket</TableHead>
                <TableHead className="w-[30%]">School / Recipient</TableHead>
                <TableHead className="w-[18%]">Status</TableHead>
                <TableHead className="w-[18%]">Decision</TableHead>
                <TableHead className="w-[16%] text-right">Collected</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unit.tickets.map((t) => (
                <TableRow key={t.id} className="text-xs">
                  <TableCell className="font-mono font-medium">
                    <Link
                      href={`/service/${t.id}`}
                      className="text-sky-700 hover:underline"
                    >
                      {t.ticketNo}
                    </Link>
                  </TableCell>
                  <TableCell className="truncate">
                    {t.school?.name ?? t.recipientName ?? "External"}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={t.status} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={t.decision} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-slate-500">
                    {formatDate(t.collectedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableSection>
      ) : null}
    </div>
  );
}
