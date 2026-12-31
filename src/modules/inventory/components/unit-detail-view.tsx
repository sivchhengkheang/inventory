import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CopyButton } from "@/components/shared/copy-button";
import {
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  SpecTags,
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
import { buildItemSpecsValue, parseSpecLines } from "@/lib/spec-lines";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import { getAllocationTypeMeta } from "@/modules/deployments/allocation-types";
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
  const subtitleText = [
    unit.item.name,
    unit.brand ?? unit.item.brand,
    unit.model ?? unit.item.model,
  ]
    .filter(Boolean)
    .join(" · ");

  const specTags = parseSpecLines(
    buildItemSpecsValue({
      cpu: unit.cpu ?? unit.item.cpu,
      ram: unit.ram ?? unit.item.ram,
      storage: unit.storage ?? unit.item.storage,
      os: unit.os ?? unit.item.os,
      specs: unit.item.specs,
    }),
  );

  const buyCost =
    unit.purchasePrice?.toString() ??
    unit.unitCost?.toString() ??
    unit.item.unitPrice?.toString() ??
    null;

  const salePrice =
    unit.saleCost?.toString() ??
    unit.deployment?.unitPrice?.toString() ??
    unit.item.saleCost?.toString() ??
    null;

  const recipientLabel = unit.deployment
    ? `${getAllocationTypeMeta(unit.deployment.allocationType).label} · ${
        unit.deployment.recipientName ??
        unit.funder?.name ??
        unit.deployment.deploymentNo
      }${unit.deployment.recipientPhone ? ` (${unit.deployment.recipientPhone})` : ""}`
    : (unit.funder?.name ?? "—");

  const locationLabel = unit.location.school
    ? `${unit.location.school.name} · ${unit.location.name}`
    : unit.location.name;

  const supplier = unit.supplier ?? unit.item.supplier ?? null;
  const supplierFromItemDefault = !unit.supplier && Boolean(unit.item.supplier);

  return (
    <div className="min-w-0 space-y-3 overflow-x-hidden md:space-y-4">
      <div className="grid grid-cols-1 items-start gap-2 min-[1740px]:grid-cols-[1fr_minmax(0,80rem)_1fr] min-[1740px]:gap-4">
        <div className="hidden md:block min-[1740px]:flex min-[1740px]:justify-start">
          <Link
            href={backHref}
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-ml-2 h-7 gap-1.5 text-slate-600 min-[1740px]:ml-0",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="mx-auto w-full min-w-0 max-w-7xl">
          <PageHeader
            title={unit.serialNumber}
            monoTitle
            backHref={backHref}
            mobileBackOnly
            badge={
              <span className="inline-flex items-center gap-1.5">
                <CopyButton value={unit.serialNumber} />
                <span className="hidden items-center gap-1.5 md:inline-flex">
                  <StatusBadge value={unit.status} />
                  {unit.returnedAt ? <StatusBadge value="RETURNED" /> : null}
                </span>
              </span>
            }
            subtitle={
              <span className="hidden md:inline">{subtitleText}</span>
            }
            actions={
              <div className="flex flex-nowrap items-center gap-1.5 md:flex-wrap md:gap-2">
                <span className="inline-flex items-center gap-1.5 md:hidden">
                  <StatusBadge value={unit.status} />
                  {unit.returnedAt ? <StatusBadge value="RETURNED" /> : null}
                </span>
                {unit.status === "DEPLOYED" ? (
                  <div className="hidden flex-wrap items-center gap-2 md:flex">
                    <ReturnUnitButton
                      componentUnitId={unit.id}
                      serialNumber={unit.serialNumber}
                    />
                    <Link
                      href={`/service/new?componentId=${unit.id}`}
                      className={cn(
                        buttonVariants({ size: "sm" }),
                        "h-8.5 rounded-lg text-xs",
                      )}
                    >
                      Collect Faulty
                    </Link>
                  </div>
                ) : null}
              </div>
            }
          />
        </div>

        <div className="hidden min-[1740px]:block" aria-hidden="true" />
      </div>

      <div className="mx-auto w-full min-w-0 max-w-7xl space-y-3 md:space-y-4">
        {/* Mobile: Product subtitle & Action Card */}
        <div className="space-y-2.5 rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:hidden">
          <p className="break-words text-[13px] font-medium text-slate-700 [overflow-wrap:anywhere]">
            {subtitleText}
          </p>
          {unit.status === "DEPLOYED" ? (
            <div className="flex items-center gap-2">
              <ReturnUnitButton
                componentUnitId={unit.id}
                serialNumber={unit.serialNumber}
                className="h-10 flex-1 rounded-xl text-[12.5px] font-medium"
              />
              <Link
                href={`/service/new?componentId=${unit.id}`}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "h-10 flex-1 rounded-xl text-[12.5px] font-semibold",
                )}
              >
                Collect Faulty
              </Link>
            </div>
          ) : null}
        </div>

        {/* Mobile: iOS Inset Grouped Info Card */}
        <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl bg-white text-[12.5px] shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] sm:hidden">
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Location</span>
            <span className="min-w-0 truncate text-right font-medium text-slate-900">
              {unit.location.school ? (
                <Link
                  href={`/schools/${unit.location.school.id}`}
                  className="text-[#0E7490] hover:underline"
                >
                  {locationLabel}
                </Link>
              ) : (
                locationLabel
              )}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Sponsor</span>
            <span className="min-w-0 truncate text-right font-medium">
              {unit.funder ? (
                <Link
                  href={`/funders/${unit.funder.id}`}
                  className="text-[#0E7490] hover:underline"
                >
                  {unit.funder.name}
                </Link>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Warranty</span>
            {unit.warrantyEnd ? (
              <StatusBadge
                value={warranty.valid ? "VALID" : "EXPIRED"}
                label={warranty.label}
                tone={warranty.valid ? "green" : "red"}
              />
            ) : (
              <span className="font-medium text-slate-500">Not started</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Dates</span>
            <span className="min-w-0 text-right text-[12px] tabular-nums text-slate-700">
              <span>In {formatDate(unit.receivedAt)}</span>
              {unit.warrantyStart ? (
                <span className="block text-[11px] text-slate-400">
                  Sent {formatDate(unit.warrantyStart)}
                </span>
              ) : null}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Recipient</span>
            <span className="min-w-0 truncate text-right font-medium text-slate-900">
              {recipientLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Order</span>
            {unit.deployment ? (
              <CodePill
                href={`/deployments?q=${encodeURIComponent(unit.deployment.deploymentNo)}`}
                className="text-[11.5px]"
              >
                {unit.deployment.deploymentNo}
              </CodePill>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Buy / Sale</span>
            <span className="font-mono font-medium tabular-nums text-slate-900">
              {buyCost ? formatCurrency(buyCost) : "—"}
              <span className="mx-1 font-sans text-slate-300">/</span>
              {salePrice ? formatCurrency(salePrice) : "—"}
            </span>
          </div>
          {supplier ? (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="shrink-0 text-slate-500">Supplier</span>
              <span className="min-w-0 truncate text-right">
                <Link
                  href="/purchasing?tab=suppliers"
                  className="font-medium text-[#0E7490] hover:underline"
                >
                  {supplier.name}
                </Link>
                {supplier.phone ? (
                  <a
                    href={`tel:${supplier.phone.replace(/\s+/g, "")}`}
                    className="block font-mono text-[11px] text-slate-500"
                  >
                    {supplier.phone}
                  </a>
                ) : null}
              </span>
            </div>
          ) : null}
          {unit.remark || unit.notes ? (
            <div className="space-y-1 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">Note</p>
              <p className="break-words text-slate-800 [overflow-wrap:anywhere]">
                {unit.remark ?? unit.notes}
              </p>
            </div>
          ) : null}
          {supplier?.rmaTerms ? (
            <div className="space-y-1 px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">
                Supplier RMA Terms
              </p>
              <p className="break-words text-slate-700 [overflow-wrap:anywhere]">
                {supplier.rmaTerms}
              </p>
            </div>
          ) : null}
          {specTags.length > 0 ? (
            <div className="space-y-1.5 px-3.5 py-3">
              <p className="text-[11px] font-medium text-slate-500">Specs</p>
              <SpecTags tags={specTags} inline />
            </div>
          ) : null}
        </div>

        {/* Desktop Metadata Card */}
        <SurfaceSection
          className="hidden sm:block"
          bodyClassName="space-y-4 p-4 sm:p-5 text-xs"
        >
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">Location</p>
              <p className="mt-0.5 truncate font-medium text-slate-900">
                {unit.location.school ? (
                  <Link
                    href={`/schools/${unit.location.school.id}`}
                    className="hover:text-sky-700 hover:underline"
                    title={locationLabel}
                  >
                    {locationLabel}
                  </Link>
                ) : (
                  locationLabel
                )}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">Sponsor</p>
              <p className="mt-0.5 truncate font-medium">
                {unit.funder ? (
                  <Link
                    href={`/funders/${unit.funder.id}`}
                    className="text-sky-700 hover:underline"
                  >
                    {unit.funder.name}
                  </Link>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-400">Warranty</p>
              <div className="mt-0.5">
                {unit.warrantyEnd ? (
                  <StatusBadge
                    value={warranty.valid ? "VALID" : "EXPIRED"}
                    label={warranty.label}
                    tone={warranty.valid ? "green" : "red"}
                  />
                ) : (
                  <span className="font-medium text-slate-500">Not started</span>
                )}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-400">Dates</p>
              <p className="mt-0.5 tabular-nums text-slate-700">
                <span>In {formatDate(unit.receivedAt)}</span>
                {unit.warrantyStart ? (
                  <span className="text-slate-400">
                    {" "}
                    · Sent {formatDate(unit.warrantyStart)}
                  </span>
                ) : null}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">Recipient</p>
              <p
                className="mt-0.5 truncate font-medium text-slate-800"
                title={recipientLabel}
              >
                {recipientLabel}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-400">Order</p>
              <div className="mt-0.5">
                {unit.deployment ? (
                  <CodePill
                    href={`/deployments?q=${encodeURIComponent(unit.deployment.deploymentNo)}`}
                    className="text-[11.5px]"
                  >
                    {unit.deployment.deploymentNo}
                  </CodePill>
                ) : (
                  <span className="text-slate-400">—</span>
                )}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-400">
                Buy Cost / Sale Price
              </p>
              <p className="mt-0.5 font-mono font-medium tabular-nums text-slate-900">
                {buyCost ? formatCurrency(buyCost) : "—"}
                <span className="mx-1 font-sans text-slate-300">/</span>
                {salePrice ? formatCurrency(salePrice) : "—"}
                {unit.returnedAt ? (
                  <span className="ml-1.5 font-sans text-[11px] font-normal text-slate-400">
                    · Returned {formatDate(unit.returnedAt)}
                  </span>
                ) : null}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">Supplier</p>
              {supplier ? (
                <div className="mt-0.5 space-y-0.5">
                  <Link
                    href="/purchasing?tab=suppliers"
                    className="block truncate font-medium text-sky-700 hover:underline"
                    title={
                      supplierFromItemDefault
                        ? `${supplier.name} (default catalog supplier)`
                        : supplier.name
                    }
                  >
                    {supplier.name}
                  </Link>
                  {supplier.phone ? (
                    <a
                      href={`tel:${supplier.phone.replace(/\s+/g, "")}`}
                      className="block truncate font-mono text-[11px] text-slate-500 hover:text-sky-700 hover:underline"
                    >
                      {supplier.phone}
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="mt-0.5 text-slate-400">—</p>
              )}
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-400">Note</p>
              <p
                className="mt-0.5 truncate text-slate-600"
                title={unit.remark ?? unit.notes ?? undefined}
              >
                {unit.remark ?? unit.notes ?? "—"}
              </p>
            </div>
          </div>

          {supplier?.rmaTerms ? (
            <div className="space-y-1 border-t border-slate-100 pt-3">
              <p className="text-[11px] font-medium text-slate-400">
                Supplier Warranty / RMA Terms
              </p>
              <p className="text-slate-700">{supplier.rmaTerms}</p>
            </div>
          ) : null}

          {specTags.length > 0 ? (
            <div className="space-y-1.5 border-t border-slate-100 pt-3">
              <p className="text-[11px] font-medium text-slate-400">Specs</p>
              <SpecTags tags={specTags} inline />
            </div>
          ) : null}
        </SurfaceSection>

        {unit.replacedAsOld.length > 0 || unit.replacedAsNew.length > 0 ? (
          <SurfaceSection
            title="Replacements"
            bodyClassName="space-y-1.5 p-4 text-xs"
          >
            {unit.replacedAsOld.map((r) => (
              <p key={r.id} className="text-slate-600">
                Replaced by{" "}
                <Link
                  href={`/inventory/units/${encodeURIComponent(r.newComponent.serialNumber)}`}
                  className="font-mono font-semibold text-sky-700 hover:underline"
                >
                  {r.newComponent.serialNumber}
                </Link>{" "}
                <span className="text-slate-400">
                  ({r.replacementType.replaceAll("_", " ").toLowerCase()})
                </span>
              </p>
            ))}
            {unit.replacedAsNew.map((r) => (
              <p key={r.id} className="text-slate-600">
                Replaced{" "}
                <Link
                  href={`/inventory/units/${encodeURIComponent(r.oldComponent.serialNumber)}`}
                  className="font-mono font-semibold text-sky-700 hover:underline"
                >
                  {r.oldComponent.serialNumber}
                </Link>{" "}
                <span className="text-slate-400">
                  ({r.replacementType.replaceAll("_", " ").toLowerCase()})
                </span>
              </p>
            ))}
          </SurfaceSection>
        ) : null}

        <TableSection title="History" count={unit.movements.length}>
          <MobileCardList>
            {unit.movements.map((m) => {
              const refText =
                [m.referenceId, m.note].filter(Boolean).join(" · ") || null;
              return (
                <MobileRecordCard key={`m-mov-${m.id}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-[12.5px] font-medium text-slate-800">
                      {m.fromLocation?.name ?? "Office"} →{" "}
                      {m.toLocation?.name ?? "Consumed"}
                    </p>
                    <StatusBadge value={m.movementType} className="shrink-0" />
                  </div>
                  <MobileCardMeta>
                    <span className="tabular-nums">
                      {formatDateTime(m.createdAt)}
                    </span>
                    <span>{m.performedBy.name}</span>
                    {refText ? (
                      <span className="break-words text-slate-400 [overflow-wrap:anywhere]">
                        {refText}
                      </span>
                    ) : null}
                  </MobileCardMeta>
                </MobileRecordCard>
              );
            })}
          </MobileCardList>
          <div className="hidden md:block">
          <Table compact className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[17%]">Time</TableHead>
                <TableHead className="w-[15%]">Type</TableHead>
                <TableHead className="w-[27%]">Route</TableHead>
                <TableHead className="w-[26%]">Reference</TableHead>
                <TableHead className="w-[15%] text-right">By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unit.movements.map((m) => {
                const refText =
                  [m.referenceId, m.note].filter(Boolean).join(" · ") || "—";
                return (
                  <TableRow key={m.id} className="text-xs">
                    <TableCell className="tabular-nums whitespace-nowrap text-slate-500">
                      {formatDateTime(m.createdAt)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={m.movementType} />
                    </TableCell>
                    <TableCell className="truncate text-slate-700">
                      {m.fromLocation?.name ?? "Office"} →{" "}
                      {m.toLocation?.name ?? "Consumed"}
                    </TableCell>
                    <TableCell
                      className="truncate text-slate-500"
                      title={refText === "—" ? undefined : refText}
                    >
                      {refText}
                    </TableCell>
                    <TableCell className="truncate text-right text-slate-500">
                      {m.performedBy.name}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </TableSection>

        {unit.tickets.length > 0 ? (
          <TableSection title="Repairs" count={unit.tickets.length}>
            <MobileCardList>
              {unit.tickets.map((t) => (
                <MobileRecordCard
                  key={`m-t-${t.id}`}
                  href={`/service/${t.id}`}
                  showChevron
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-sky-700">
                        {t.ticketNo}
                      </p>
                      <p className="truncate text-[12.5px] text-slate-700">
                        {t.school?.name ?? t.recipientName ?? "External"}
                      </p>
                      {t.replacement ? (
                        <p className="mt-0.5 break-words font-mono text-[11px] text-amber-700 [overflow-wrap:anywhere]">
                          Replaced {t.replacement.oldComponent.serialNumber} →{" "}
                          {t.replacement.newComponent.serialNumber}
                        </p>
                      ) : null}
                      {t.partUsages.length > 0 ? (
                        <p className="mt-0.5 break-words font-mono text-[11px] text-slate-500 [overflow-wrap:anywhere]">
                          Parts:{" "}
                          {t.partUsages
                            .map((p) =>
                              p.componentUnit?.serialNumber
                                ? `${p.item.name} (${p.componentUnit.serialNumber})`
                                : `${p.item.name} ×${p.quantity}`,
                            )
                            .join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge value={t.status} className="shrink-0" />
                  </div>
                  <MobileCardMeta>
                    <StatusBadge value={t.decision} />
                    <span className="ml-auto tabular-nums">
                      {formatDate(t.collectedAt)}
                    </span>
                  </MobileCardMeta>
                </MobileRecordCard>
              ))}
            </MobileCardList>
            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
              <TableHeader>
                <TableRow className="h-8.5 bg-transparent">
                  <TableHead className="w-[15%]">Ticket</TableHead>
                  <TableHead className="w-[20%]">Holder</TableHead>
                  <TableHead className="w-[29%]">Parts / Replacement</TableHead>
                  <TableHead className="w-[12%]">Status</TableHead>
                  <TableHead className="w-[12%]">Action</TableHead>
                  <TableHead className="w-[12%] text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unit.tickets.map((t) => (
                  <TableRow key={t.id} className="text-xs">
                    <TableCell className="font-mono font-medium">
                      <CodePill href={`/service/${t.id}`}>{t.ticketNo}</CodePill>
                    </TableCell>
                    <TableCell className="truncate text-slate-700">
                      {t.school?.name ?? t.recipientName ?? "External"}
                    </TableCell>
                    <TableCell className="min-w-0">
                      {t.replacement || t.partUsages.length > 0 ? (
                        <div className="space-y-0.5">
                          {t.replacement ? (
                            <p className="font-mono text-[11px] text-amber-700">
                              Replaced{" "}
                              <Link
                                href={`/inventory/units/${encodeURIComponent(t.replacement.oldComponent.serialNumber)}`}
                                className="hover:underline"
                              >
                                {t.replacement.oldComponent.serialNumber}
                              </Link>
                              {" → "}
                              <Link
                                href={`/inventory/units/${encodeURIComponent(t.replacement.newComponent.serialNumber)}`}
                                className="hover:underline"
                              >
                                {t.replacement.newComponent.serialNumber}
                              </Link>
                            </p>
                          ) : null}
                          {t.partUsages.length > 0 ? (
                            <p className="font-mono text-[11px] text-slate-500">
                              Parts:{" "}
                              {t.partUsages.map((p, idx) => (
                                <span key={p.id}>
                                  {idx > 0 ? ", " : ""}
                                  {p.componentUnit?.serialNumber ? (
                                    <>
                                      {p.item.name} (
                                      <Link
                                        href={`/inventory/units/${encodeURIComponent(p.componentUnit.serialNumber)}`}
                                        className="text-sky-700 hover:underline"
                                      >
                                        {p.componentUnit.serialNumber}
                                      </Link>
                                      )
                                    </>
                                  ) : (
                                    `${p.item.name} ×${p.quantity}`
                                  )}
                                </span>
                              ))}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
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
            </div>
          </TableSection>
        ) : null}
      </div>
    </div>
  );
}
