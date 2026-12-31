"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  MoreHorizontal,
  Printer,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-palette";
import { ProofPhotoViewerButton } from "@/components/shared/proof-photo-field";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  CancelTicketDialog,
  InspectTicketActionPanel,
  NotifyTicketActionPanel,
  RepairBenchActionPanel,
  ReplaceTicketActionPanel,
  ReturnTicketActionPanel,
  ServiceSlipDialog,
} from "@/modules/service/components/service-step-actions";
import {
  getServiceAuditActionMeta,
  getTicketContactSummary,
  getTicketHolderLabel,
  resolveTicketStage,
  type BulkSparePartOption,
  type ReplacementCandidateOption,
  type SerializedSparePartOption,
  type ServiceAuditEntry,
  type ServiceTicketDetailData,
  type TechnicianOption,
} from "@/modules/service/service-workflow";

const STEPS = ["Receive", "Inspect", "Notify", "Repair & Test", "Return"] as const;
const SHORT_STEPS = ["Recv", "Inspect", "Notify", "Repair", "Return"] as const;

function resolveStepIndex(ticket: ServiceTicketDetailData): number {
  const stage = resolveTicketStage(ticket);
  if (stage === "CLOSED") return 5;
  if (stage === "RETURN") return 4;
  if (stage === "REPAIR") return 3;
  if (stage === "NOTIFY") return 2;
  return 1;
}

function resolveNextActionMessage(
  ticket: ServiceTicketDetailData,
  activeStep: number,
): string {
  if (ticket.cancelledAt) {
    return `Ticket cancelled on ${formatDateTime(ticket.cancelledAt)} — unit put back where it came from.`;
  }
  if (activeStep === 5) {
    return `Completed on ${formatDateTime(ticket.closedAt)} — all steps finished.`;
  }
  if (activeStep === 1) {
    return "Next Step: Check the unit below and save Inspect to unlock Notify.";
  }
  if (activeStep === 2) {
    return "Next Step: Call the school or owner and save Notify below.";
  }
  if (activeStep === 3) {
    const inBench =
      ticket.status === "IN_REPAIR" || ticket.status === "QC_TESTING";
    return inBench
      ? "Next Step: Add any parts used, write a test note, and mark Fixed (or Can't Fix) below."
      : "Next Step: Pick a new unit from stock and upload sign-off photo to close.";
  }
  return "Next Step: Upload receiver sign-off photo to return, or keep unit in office stock.";
}

export function TicketDetailView({
  ticket,
  currentStaff = null,
  auditLogs = [],
  bulkSpareParts,
  serializedSpareParts = [],
  replacementCandidates,
}: {
  ticket: ServiceTicketDetailData;
  technicians?: TechnicianOption[];
  currentStaff?: { id: string; name: string; role: string } | null;
  auditLogs?: ServiceAuditEntry[];
  bulkSpareParts: BulkSparePartOption[];
  serializedSpareParts?: SerializedSparePartOption[];
  replacementCandidates: ReplacementCandidateOption[];
}) {
  const activeStep = resolveStepIndex(ticket);
  const holderName = getTicketHolderLabel(ticket);
  const contact = getTicketContactSummary(ticket);
  const contactLabel = [contact.name, contact.phone].filter(Boolean).join(" · ");

  const warrantySummary = formatWarrantySummary(
    ticket.componentUnit.warrantyEnd
      ? new Date(ticket.componentUnit.warrantyEnd)
      : null,
  );
  const unitSupplier =
    ticket.componentUnit.supplier ?? ticket.componentUnit.item.supplier ?? null;

  const [cancelOpen, setCancelOpen] = useState(false);
  const [slipOpen, setSlipOpen] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(activeStep === 5);

  const isClosedOrCancelled =
    ticket.status === "CLOSED" || Boolean(ticket.cancelledAt);
  const inRepairBench =
    ticket.status === "IN_REPAIR" || ticket.status === "QC_TESTING";

  const partsTotalCost = ticket.partUsages.reduce(
    (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
    0,
  );
  const feeAmount = ticket.repairFee ? Number(ticket.repairFee) : 0;
  const partsAndReplacementCount =
    ticket.partUsages.length + (ticket.replacement ? 1 : 0);

  return (
    <div className="min-w-0 space-y-3 overflow-x-hidden">
      <PageHeader
        title={ticket.ticketNo}
        monoTitle
        backHref="/service"
        badge={
          <span className="hidden items-center gap-1.5 md:inline-flex">
            <StatusBadge
              value={ticket.cancelledAt ? "CANCELLED" : ticket.status}
            />
            {ticket.decision !== "PENDING" ? (
              <StatusBadge value={ticket.decision} />
            ) : null}
            {ticket.componentUnit.deployment ? (
              <StatusBadge
                value={ticket.componentUnit.deployment.allocationType}
              />
            ) : null}
          </span>
        }
        subtitle={
          <span className="hidden md:inline">
            {holderName}
            {ticket.station ? ` · ${ticket.station.stationCode}` : ""} ·{" "}
            <Link
              href={`/inventory/units/${encodeURIComponent(ticket.componentUnit.serialNumber)}`}
              className="font-mono text-sky-700 hover:underline"
            >
              {ticket.componentUnit.serialNumber}
            </Link>
          </span>
        }
        actions={
          <div className="flex flex-nowrap items-center gap-1.5 md:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Print Slip"
              className="h-9 w-9 rounded-full border-black/[0.06] bg-white p-0 text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:h-8.5 md:w-auto md:rounded-lg md:border-slate-200/90 md:px-3 md:text-xs md:shadow-none"
              onClick={() => setSlipOpen(true)}
            >
              <Printer className="h-4 w-4 md:h-3.5 md:w-3.5" />
              <span className="hidden md:inline">Print Slip</span>
            </Button>

            {!isClosedOrCancelled ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Ticket menu"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "icon-sm" }),
                    "h-9 w-9 rounded-full border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:h-8.5 md:w-8.5 md:rounded-lg md:border-slate-200/90 md:shadow-none",
                  )}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem
                    onClick={() => setCancelOpen(true)}
                    className="text-xs text-rose-600 focus:text-rose-700"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Ticket...
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
      />

      {/* Mobile-only clean badges & full serial row (avoids crowding header) */}
      <div className="space-y-1.5 rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            value={ticket.cancelledAt ? "CANCELLED" : ticket.status}
          />
          {ticket.decision !== "PENDING" ? (
            <StatusBadge value={ticket.decision} />
          ) : null}
          {ticket.componentUnit.deployment ? (
            <StatusBadge
              value={ticket.componentUnit.deployment.allocationType}
            />
          ) : null}
        </div>
        <p className="min-w-0 break-words text-[12px] text-slate-600 [overflow-wrap:anywhere]">
          <span className="font-medium text-slate-800">{holderName}</span>
          {ticket.station ? ` · ${ticket.station.stationCode}` : ""} ·{" "}
          <Link
            href={`/inventory/units/${encodeURIComponent(ticket.componentUnit.serialNumber)}`}
            className="font-mono font-medium text-[#0E7490] hover:underline"
          >
            {ticket.componentUnit.serialNumber}
          </Link>
        </p>
      </div>

      {/* Next required action banner */}
      <div
        className={cn(
          "flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[12px] leading-snug font-medium md:items-center md:rounded-xl md:py-2",
          ticket.cancelledAt
            ? "border-rose-200/80 bg-rose-50/80 text-rose-900"
            : activeStep === 5
              ? "border-emerald-200/80 bg-emerald-50/80 text-emerald-900"
              : "border-sky-200/80 bg-sky-50/80 text-sky-950",
        )}
      >
        {ticket.cancelledAt ? (
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 md:mt-0" />
        ) : activeStep === 5 ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 md:mt-0" />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7490] md:mt-0" />
        )}
        <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
          {resolveNextActionMessage(ticket, activeStep)}
        </span>
      </div>

      {/* Mobile: Sleek Horizontal 5-Step iOS Progress Rail */}
      <div className="rounded-2xl bg-white px-3 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] sm:hidden">
        <div className="relative flex items-start justify-between">
          <span
            aria-hidden="true"
            className="absolute top-3 right-[10%] left-[10%] h-[2px] bg-slate-200"
          />
          <span
            aria-hidden="true"
            className="absolute top-3 left-[10%] h-[2px] bg-emerald-500 transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.max(0, ((activeStep - 1) / (STEPS.length - 1)) * 80))}%`,
            }}
          />
          {SHORT_STEPS.map((label, idx) => {
            const done = idx < activeStep;
            const current = idx === activeStep;
            return (
              <div
                key={label}
                className="relative z-10 flex w-1/5 flex-col items-center gap-1.5"
              >
                <span
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold ring-2 ring-white transition-colors",
                    done
                      ? "bg-emerald-500 text-white"
                      : current
                        ? "bg-[#0E7490] text-white"
                        : "bg-slate-100 text-slate-400",
                  )}
                >
                  {done ? (
                    <Check className="h-3 w-3" strokeWidth={2.8} />
                  ) : (
                    idx + 1
                  )}
                </span>
                <span
                  className={cn(
                    "truncate text-[10px] leading-none",
                    current
                      ? "font-semibold text-slate-900"
                      : done
                        ? "font-medium text-slate-700"
                        : "font-medium text-slate-400",
                  )}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Desktop: Unified 5-step progress strip */}
      <div className="hidden grid-cols-5 divide-x divide-slate-200/75 overflow-hidden rounded-xl border border-slate-200/85 bg-white sm:grid">
        {STEPS.map((label, idx) => {
          const done = idx < activeStep;
          const current = idx === activeStep;
          return (
            <div
              key={label}
              className={cn(
                "flex items-center gap-2 px-3 py-2 text-xs transition-colors",
                done
                  ? "bg-white text-slate-700"
                  : current
                    ? "bg-sky-50/75 font-semibold text-slate-900"
                    : "bg-white text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold",
                  done
                    ? "bg-emerald-600 text-white"
                    : current
                      ? "bg-sky-600 text-white"
                      : "bg-slate-100 text-slate-400",
                )}
              >
                {done ? <Check className="h-2.5 w-2.5" /> : idx + 1}
              </span>
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </div>

      {/* Mobile: iOS Inset Grouped Unit Info Card */}
      <div className="divide-y divide-slate-200/70 overflow-hidden rounded-2xl bg-white text-[12.5px] shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] sm:hidden">
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="shrink-0 text-slate-500">Product</span>
          <span className="min-w-0 truncate text-right font-medium text-slate-900">
            {ticket.componentUnit.item.name}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="shrink-0 text-slate-500">Warranty</span>
          <StatusBadge
            value={warrantySummary.valid ? "VALID" : "EXPIRED"}
            label={warrantySummary.label}
            tone={warrantySummary.valid ? "green" : "red"}
          />
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="shrink-0 text-slate-500">Contact</span>
          <span className="min-w-0 truncate text-right font-medium text-slate-900">
            {contactLabel || "—"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
          <span className="shrink-0 text-slate-500">Staff</span>
          <div className="min-w-0 text-right">
            <p className="truncate font-medium text-slate-900">
              {!isClosedOrCancelled && currentStaff
                ? currentStaff.name
                : (ticket.technician?.name ?? "Unassigned")}
            </p>
            {!isClosedOrCancelled &&
            currentStaff &&
            ticket.technician?.name &&
            ticket.technician.name !== currentStaff.name ? (
              <p className="truncate text-[10.5px] text-slate-400">
                Last: {ticket.technician.name}
              </p>
            ) : null}
          </div>
        </div>
        {unitSupplier ? (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="shrink-0 text-slate-500">Supplier</span>
            <div className="min-w-0 truncate text-right">
              <Link
                href="/purchasing?tab=suppliers"
                className="font-medium text-[#0E7490] hover:underline"
              >
                {unitSupplier.name}
              </Link>
              {unitSupplier.phone ? (
                <span className="text-slate-400"> · {unitSupplier.phone}</span>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className="space-y-1.5 px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-slate-500">
              Problem · {formatDateTime(ticket.collectedAt)}
            </p>
            {ticket.intakePhoto ? (
              <ProofPhotoViewerButton
                src={ticket.intakePhoto}
                deploymentNo={`${ticket.ticketNo}-intake`}
                signedBy={`Collected ${formatDate(ticket.collectedAt)}`}
              />
            ) : null}
          </div>
          <p className="break-words text-[12.5px] leading-relaxed text-slate-900 [overflow-wrap:anywhere]">
            {ticket.reportedIssue}
          </p>
          {ticket.createdBy ? (
            <p className="text-[10.5px] text-slate-400">
              Received by {ticket.createdBy.name}
            </p>
          ) : null}
        </div>
      </div>

      {/* Desktop: Metadata strip */}
      <div className="hidden gap-3 rounded-xl border border-slate-200/85 bg-white p-4 text-xs sm:grid sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Product</p>
          <p className="mt-0.5 font-medium">
            {ticket.componentUnit.item.name}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Warranty</p>
          <div className="mt-0.5">
            <StatusBadge
              value={warrantySummary.valid ? "VALID" : "EXPIRED"}
              label={warrantySummary.label}
              tone={warrantySummary.valid ? "green" : "red"}
            />
          </div>
        </div>
        <div>
          <p className="text-muted-foreground">Contact</p>
          <p className="mt-0.5 font-medium">{contactLabel || "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Staff</p>
          <p className="mt-0.5 font-medium">
            {!isClosedOrCancelled && currentStaff
              ? currentStaff.name
              : (ticket.technician?.name ?? "Unassigned")}
          </p>
          {!isClosedOrCancelled &&
          currentStaff &&
          ticket.technician?.name &&
          ticket.technician.name !== currentStaff.name ? (
            <p className="mt-0.5 text-[10.5px] text-slate-400">
              Last: {ticket.technician.name}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-start justify-between gap-2 border-t pt-2 sm:col-span-4">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div>
              <p className="text-muted-foreground">
                Problem · Received {formatDateTime(ticket.collectedAt)}
                {ticket.createdBy ? ` by ${ticket.createdBy.name}` : ""}
              </p>
              <p className="mt-0.5 break-words text-zinc-900 [overflow-wrap:anywhere]">
                {ticket.reportedIssue}
              </p>
            </div>
            {unitSupplier ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                <span>
                  <span className="text-slate-400">Supplier:</span>{" "}
                  <Link
                    href="/purchasing?tab=suppliers"
                    className="font-medium text-sky-700 hover:underline"
                  >
                    {unitSupplier.name}
                  </Link>
                </span>
                {unitSupplier.phone ? (
                  <a
                    href={`tel:${unitSupplier.phone.replace(/\s+/g, "")}`}
                    className="font-mono text-slate-600 hover:text-sky-700 hover:underline"
                  >
                    {unitSupplier.phone}
                  </a>
                ) : null}
                {unitSupplier.rmaTerms ? (
                  <span className="text-slate-500">
                    RMA: {unitSupplier.rmaTerms}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          {ticket.intakePhoto ? (
            <ProofPhotoViewerButton
              src={ticket.intakePhoto}
              deploymentNo={`${ticket.ticketNo}-intake`}
              signedBy={`Collected ${formatDate(ticket.collectedAt)}`}
            />
          ) : null}
        </div>
      </div>

      {/* Active step + right-side Audit Trail */}
      <div className="grid min-w-0 items-start gap-3 md:gap-4 lg:grid-cols-5">
        <div className="min-w-0 space-y-3 lg:col-span-3">
          {activeStep === 1 ? (
            <div className="min-w-0 space-y-2.5 overflow-hidden rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="text-[13.5px] font-semibold text-slate-900 md:text-xs">
                Inspect
              </p>
              <InspectTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 2 ? (
            <div className="min-w-0 space-y-2.5 overflow-hidden rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="text-[13.5px] font-semibold text-slate-900 md:text-xs">
                Notify ({ticket.decision.replaceAll("_", " ")})
              </p>
              <NotifyTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 3 && inRepairBench ? (
            <div className="min-w-0 space-y-2.5 overflow-hidden rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="text-[13.5px] font-semibold text-slate-900 md:text-xs">
                Repair &amp; Test
              </p>
              <RepairBenchActionPanel
                ticket={ticket}
                bulkSpareParts={bulkSpareParts}
                serializedSpareParts={serializedSpareParts}
                replacementCandidates={replacementCandidates}
              />
            </div>
          ) : null}

          {activeStep === 3 && !inRepairBench ? (
            <div className="min-w-0 space-y-2.5 overflow-hidden rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="text-[13.5px] font-semibold text-slate-900 md:text-xs">
                Repair &amp; Test
              </p>
              <ReplaceTicketActionPanel
                ticket={ticket}
                replacementCandidates={replacementCandidates}
              />
            </div>
          ) : null}

          {activeStep === 4 ? (
            <div className="min-w-0 space-y-2.5 overflow-hidden rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="text-[13.5px] font-semibold text-slate-900 md:text-xs">
                Return
              </p>
              <ReturnTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 5 ? (
            <div className="min-w-0 space-y-2 overflow-hidden rounded-2xl bg-white p-3.5 text-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:p-4 md:shadow-none md:ring-0">
              <p className="font-semibold text-zinc-900">
                {ticket.cancelledAt
                  ? `Cancelled · ${formatDateTime(ticket.cancelledAt)}`
                  : `Closed · ${formatDateTime(ticket.closedAt)}`}
              </p>
              {ticket.cancelledAt ? (
                <p className="break-words text-muted-foreground [overflow-wrap:anywhere]">
                  Reason:{" "}
                  {ticket.cancelReason ??
                    "Cancelled and restored to origin location."}
                </p>
              ) : ticket.replacement ? (
                <p className="break-words text-muted-foreground [overflow-wrap:anywhere]">
                  Replaced with{" "}
                  <Link
                    href={`/inventory/units/${encodeURIComponent(ticket.replacement.newComponent.serialNumber)}`}
                    className="font-mono text-sky-700 hover:underline"
                  >
                    {ticket.replacement.newComponent.serialNumber}
                  </Link>{" "}
                  ({ticket.replacement.replacementType.replaceAll("_", " ")})
                </p>
              ) : (
                <p className="break-words text-muted-foreground [overflow-wrap:anywhere]">
                  {ticket.qcNotes ?? "Completed and returned."}
                </p>
              )}
              {ticket.returnSignedBy || ticket.returnProofImage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                  <p className="min-w-0 flex-1 break-words text-slate-700 [overflow-wrap:anywhere]">
                    Received by{" "}
                    <span className="font-medium text-slate-900">
                      {ticket.returnSignedBy ?? "Recipient"}
                    </span>
                    {ticket.returnContactPhone
                      ? ` · ${ticket.returnContactPhone}`
                      : ""}
                  </p>
                  {ticket.returnProofImage ? (
                    <ProofPhotoViewerButton
                      src={ticket.returnProofImage}
                      deploymentNo={`${ticket.ticketNo}-return`}
                      signedBy={ticket.returnSignedBy}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Right column: Parts Cost & Activity History (collapsed by default on mobile during steps 1–4) */}
        <div className="min-w-0 overflow-hidden rounded-2xl bg-white text-xs shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0 lg:col-span-2">
          {/* Mobile tap-to-toggle header */}
          <button
            type="button"
            onClick={() => setHistoryExpanded((prev) => !prev)}
            aria-expanded={historyExpanded}
            className="flex min-h-[48px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors active:bg-slate-50 lg:hidden"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="text-[13.5px] font-semibold text-slate-900">
                History
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-slate-600">
                {auditLogs.length}
              </span>
              {partsAndReplacementCount > 0 ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums text-amber-800 ring-1 ring-inset ring-amber-200/80">
                  {partsAndReplacementCount}{" "}
                  {partsAndReplacementCount === 1 ? "item" : "items"}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-500">
              {historyExpanded ? "Hide" : "Show"}
              <ChevronDown
                className={cn(
                  "h-4 w-4 text-slate-400 transition-transform duration-200",
                  historyExpanded && "rotate-180",
                )}
              />
            </span>
          </button>

          {/* Desktop always-visible header */}
          <div className="hidden items-center justify-between px-4 pt-4 pb-3 lg:flex">
            <h3 className="text-xs font-semibold text-slate-900">History</h3>
            <Link
              href="/audit-log"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
            >
              Full Log
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          <div
            className={cn(
              "space-y-3 border-t border-slate-200/70 px-3.5 pt-3 pb-3.5 lg:block lg:border-t-0 lg:px-4 lg:pt-0 lg:pb-4",
              historyExpanded ? "block" : "hidden",
            )}
          >
            <div className="flex justify-end lg:hidden">
              <Link
                href="/audit-log"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0E7490] hover:underline"
              >
                Full Log
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>

            {ticket.replacement || ticket.partUsages.length > 0 || feeAmount > 0 ? (
              <div className="space-y-2.5 border-b border-slate-200/70 pb-3">
                {ticket.replacement ? (
                  <div className="space-y-1 rounded-xl border border-amber-200/80 bg-amber-50/55 p-2.5 text-[11px] md:rounded-lg">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-semibold text-amber-950">
                        Unit Replaced
                      </span>
                      <StatusBadge
                        value="SERVICE_REPLACED"
                        label={
                          ticket.replacement.replacementType ===
                          "FIRST_YEAR_WARRANTY"
                            ? "1-Yr Warranty"
                            : "Paid"
                        }
                        tone="amber"
                        dot={false}
                      />
                    </div>
                    <p className="min-w-0 break-words text-slate-700 [overflow-wrap:anywhere]">
                      {ticket.replacement.oldComponent ? (
                        <>
                          <Link
                            href={`/inventory/units/${encodeURIComponent(ticket.replacement.oldComponent.serialNumber)}`}
                            className="font-mono font-medium text-slate-700 hover:text-sky-700 hover:underline"
                          >
                            {ticket.replacement.oldComponent.serialNumber}
                          </Link>
                          <span className="mx-1 text-slate-400">→</span>
                        </>
                      ) : (
                        <span className="text-slate-500">New unit: </span>
                      )}
                      <Link
                        href={`/inventory/units/${encodeURIComponent(ticket.replacement.newComponent.serialNumber)}`}
                        className="font-mono font-semibold text-sky-700 hover:underline"
                      >
                        {ticket.replacement.newComponent.serialNumber}
                      </Link>
                    </p>
                    <p className="truncate text-[10.5px] text-slate-500">
                      {ticket.replacement.newComponent.item.name}
                    </p>
                    {ticket.replacement.notes ? (
                      <p className="break-words text-[10.5px] text-slate-600 [overflow-wrap:anywhere]">
                        Note: {ticket.replacement.notes}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {ticket.partUsages.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        Parts Used ({ticket.partUsages.length})
                      </span>
                      <span className="text-right font-mono text-[11px] font-medium text-slate-900 tabular-nums">
                        {partsTotalCost > 0
                          ? formatCurrency(partsTotalCost)
                          : `${ticket.partUsages.reduce((s, p) => s + p.quantity, 0)} used`}
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {ticket.partUsages.map((part) => {
                        const lineCost = part.unitCost
                          ? Number(part.unitCost) * part.quantity
                          : null;
                        return (
                          <li
                            key={part.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200/75 bg-slate-50/75 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-medium text-slate-900 [overflow-wrap:anywhere]">
                                {part.item.name}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-slate-500">
                                {part.componentUnit ? (
                                  <Link
                                    href={`/inventory/units/${encodeURIComponent(part.componentUnit.serialNumber)}`}
                                    className="font-mono font-medium text-sky-700 hover:underline"
                                  >
                                    S/N {part.componentUnit.serialNumber}
                                  </Link>
                                ) : (
                                  <span className="font-mono tabular-nums">
                                    × {part.quantity}
                                  </span>
                                )}
                                {part.createdAt ? (
                                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                                    {formatDateTime(part.createdAt)}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[10.5px] font-medium text-slate-700 tabular-nums">
                              {lineCost !== null
                                ? formatCurrency(lineCost)
                                : "—"}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {feeAmount > 0 || partsTotalCost > 0 ? (
                  <div className="space-y-1 border-t border-slate-100 pt-2">
                    {feeAmount > 0 && partsTotalCost > 0 ? (
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>Service Fee</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(feeAmount)}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-muted-foreground">Total Cost</span>
                      <span className="font-mono tabular-nums text-slate-900">
                        {formatCurrency(partsTotalCost + feeAmount)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="min-w-0 space-y-2">
              {auditLogs.length === 0 ? (
                <p className="text-[11px] text-slate-400">No logged events yet</p>
              ) : (
                <div className="min-w-0 space-y-2">
                  {auditLogs.map((log) => {
                    const actionMeta = getServiceAuditActionMeta(log.action);
                    return (
                      <div
                        key={log.id}
                        className="min-w-0 rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-[11px] md:rounded-lg md:p-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-slate-500">
                          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <StatusBadge
                              value={log.action}
                              label={actionMeta.label}
                              tone={actionMeta.tone}
                              dot={false}
                            />
                            <span className="min-w-0 truncate font-semibold text-slate-800">
                              {log.performedBy.name}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums">
                            <Clock className="h-2.5 w-2.5" />
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 break-words leading-relaxed text-slate-700 [overflow-wrap:anywhere]">
                          {log.summary}
                        </p>
                        {log.reason ? (
                          <p className="mt-0.5 break-words text-[10.5px] text-rose-700 [overflow-wrap:anywhere]">
                            Reason: {log.reason}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ServiceSlipDialog
        ticket={ticket}
        open={slipOpen}
        onOpenChange={setSlipOpen}
      />

      <CancelTicketDialog
        ticket={ticket}
        open={cancelOpen}
        onOpenChange={setCancelOpen}
      />
    </div>
  );
}
