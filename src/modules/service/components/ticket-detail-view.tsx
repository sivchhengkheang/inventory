"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Clock,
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

  const isClosedOrCancelled =
    ticket.status === "CLOSED" || Boolean(ticket.cancelledAt);
  const inRepairBench =
    ticket.status === "IN_REPAIR" || ticket.status === "QC_TESTING";

  const partsTotalCost = ticket.partUsages.reduce(
    (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
    0,
  );
  const feeAmount = ticket.repairFee ? Number(ticket.repairFee) : 0;

  return (
    <div className="space-y-3">
      <PageHeader
        title={ticket.ticketNo}
        monoTitle
        backHref="/service"
        badge={
          <>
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
          </>
        }
        subtitle={
          <>
            {holderName}
            {ticket.station ? ` · ${ticket.station.stationCode}` : ""} ·{" "}
            <Link
              href={`/inventory/units/${encodeURIComponent(ticket.componentUnit.serialNumber)}`}
              className="font-mono text-sky-700 hover:underline"
            >
              {ticket.componentUnit.serialNumber}
            </Link>
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8.5 rounded-lg text-xs"
              onClick={() => setSlipOpen(true)}
            >
              <Printer className="h-3.5 w-3.5" />
              Print Slip
            </Button>

            {!isClosedOrCancelled ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Ticket menu"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "icon-sm" }),
                    "h-8.5 w-8.5 rounded-lg",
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

      {/* Next required action banner */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium",
          ticket.cancelledAt
            ? "border-rose-200 bg-rose-50/70 text-rose-900"
            : activeStep === 5
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
              : "border-sky-200 bg-sky-50/75 text-sky-950",
        )}
      >
        <span>{resolveNextActionMessage(ticket, activeStep)}</span>
      </div>

      {/* Unified 5-step progress strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200/75 overflow-hidden rounded-xl border border-slate-200/85 bg-white sm:grid-cols-5 sm:divide-x sm:divide-y-0">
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

      {/* Metadata strip */}
      <div className="grid gap-3 rounded-xl border border-slate-200/85 bg-white p-4 text-xs sm:grid-cols-4">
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
          <div className="min-w-0 space-y-1.5">
            <div>
              <p className="text-muted-foreground">
                Problem · Received {formatDateTime(ticket.collectedAt)}
                {ticket.createdBy ? ` by ${ticket.createdBy.name}` : ""}
              </p>
              <p className="mt-0.5 text-zinc-900">{ticket.reportedIssue}</p>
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
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          {activeStep === 1 ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-4">
              <p className="text-xs font-semibold">Inspect</p>
              <InspectTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 2 ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-4">
              <p className="text-xs font-semibold">
                Notify ({ticket.decision.replaceAll("_", " ")})
              </p>
              <NotifyTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 3 && inRepairBench ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-4">
              <p className="text-xs font-semibold">Repair &amp; Test</p>
              <RepairBenchActionPanel
                ticket={ticket}
                bulkSpareParts={bulkSpareParts}
                serializedSpareParts={serializedSpareParts}
                replacementCandidates={replacementCandidates}
              />
            </div>
          ) : null}

          {activeStep === 3 && !inRepairBench ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-4">
              <p className="text-xs font-semibold">Repair &amp; Test</p>
              <ReplaceTicketActionPanel
                ticket={ticket}
                replacementCandidates={replacementCandidates}
              />
            </div>
          ) : null}

          {activeStep === 4 ? (
            <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-4">
              <p className="text-xs font-semibold">Return</p>
              <ReturnTicketActionPanel ticket={ticket} />
            </div>
          ) : null}

          {activeStep === 5 ? (
            <div className="space-y-2 rounded-xl border border-slate-200/85 bg-white p-4 text-xs">
              <p className="font-semibold text-zinc-900">
                {ticket.cancelledAt
                  ? `Cancelled · ${formatDateTime(ticket.cancelledAt)}`
                  : `Closed · ${formatDateTime(ticket.closedAt)}`}
              </p>
              {ticket.cancelledAt ? (
                <p className="text-muted-foreground">
                  Reason:{" "}
                  {ticket.cancelReason ??
                    "Cancelled and restored to origin location."}
                </p>
              ) : ticket.replacement ? (
                <p className="text-muted-foreground">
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
                <p className="text-muted-foreground">
                  {ticket.qcNotes ?? "Completed and returned."}
                </p>
              )}
              {ticket.returnSignedBy || ticket.returnProofImage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                  <p className="text-slate-700">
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

        {/* Right column: Parts Cost & Activity History */}
        <div className="space-y-3 rounded-xl border border-slate-200/85 bg-white p-4 text-xs lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">
              History
            </h3>
            <Link
              href="/audit-log"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
            >
              Full Log
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {ticket.partUsages.length > 0 || feeAmount > 0 ? (
            <div className="space-y-1.5 border-b pb-2.5">
              {ticket.partUsages.length > 0 ? (
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">
                    Parts ({ticket.partUsages.length})
                  </span>
                  <span className="text-right font-medium text-zinc-900 tabular-nums">
                    {partsTotalCost > 0
                      ? formatCurrency(partsTotalCost)
                      : `${ticket.partUsages.reduce((s, p) => s + p.quantity, 0)} used`}
                  </span>
                </div>
              ) : null}
              {feeAmount > 0 || partsTotalCost > 0 ? (
                <div className="flex items-center justify-between font-medium">
                  <span className="text-muted-foreground">Total Cost</span>
                  <span className="tabular-nums text-slate-900">
                    {formatCurrency(partsTotalCost + feeAmount)}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2">
            {auditLogs.length === 0 ? (
              <p className="text-[11px] text-slate-400">No logged events yet</p>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-100 bg-slate-50/75 p-2 text-[11px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-slate-500">
                      <span className="font-semibold text-slate-800">
                        {log.performedBy.name}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums">
                        <Clock className="h-2.5 w-2.5" />
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-700">{log.summary}</p>
                    {log.reason ? (
                      <p className="mt-0.5 text-[10.5px] text-rose-700">
                        Reason: {log.reason}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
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
