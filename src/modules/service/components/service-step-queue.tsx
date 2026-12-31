"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Printer,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { CodePill, PageHeader } from "@/components/shared/page-palette";
import { ProofPhotoViewerButton } from "@/components/shared/proof-photo-field";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  InspectTicketActionPanel,
  NotifyTicketActionPanel,
  RepairBenchActionPanel,
  ReplaceTicketActionPanel,
  ReturnTicketActionPanel,
  ServiceSlipDialog,
} from "@/modules/service/components/service-step-actions";
import {
  formatPartUsageLabel,
  getTicketContactSummary,
  getTicketHolderLabel,
  type BulkSparePartOption,
  type ReplacementCandidateOption,
  type SerializedSparePartOption,
  type ServiceStepAdvanceInfo,
  type ServiceStepCounts,
  type ServiceTicketDetailData,
  type TechnicianOption,
} from "@/modules/service/service-workflow";

type StepStageKey = "INSPECT" | "NOTIFY" | "REPAIR" | "RETURN";

const STEP_ORDER: Array<{ key: "RECEIVE" | StepStageKey; label: string }> = [
  { key: "RECEIVE", label: "1. Receive" },
  { key: "INSPECT", label: "2. Inspect" },
  { key: "NOTIFY", label: "3. Notify" },
  { key: "REPAIR", label: "4. Repair & Test" },
  { key: "RETURN", label: "5. Return" },
];

const STEP_COPY: Record<
  StepStageKey,
  {
    stepIndex: number;
    title: string;
    subtitle: string;
    emptyTitle: string;
  }
> = {
  INSPECT: {
    stepIndex: 1,
    title: "Inspect",
    subtitle: "Step 2/5 · Choose repair, replace, or out of warranty",
    emptyTitle: "No units to inspect",
  },
  NOTIFY: {
    stepIndex: 2,
    title: "Notify",
    subtitle: "Step 3/5 · Confirm plan with owner",
    emptyTitle: "No pending calls",
  },
  REPAIR: {
    stepIndex: 3,
    title: "Repair & Test",
    subtitle: "Step 4/5 · Log parts and test unit",
    emptyTitle: "No units in repair",
  },
  RETURN: {
    stepIndex: 4,
    title: "Return",
    subtitle: "Step 5/5 · Return unit with sign-off or keep in stock",
    emptyTitle: "No units to return",
  },
};

export function ServiceStepQueue({
  stage,
  tickets,
  initialTicketId,
  currentStaff = null,
  bulkSpareParts = [],
  serializedSpareParts = [],
  replacementCandidates = [],
}: {
  stage: StepStageKey;
  tickets: ServiceTicketDetailData[];
  initialTicketId?: string;
  stepCounts?: ServiceStepCounts;
  technicians?: TechnicianOption[];
  currentStaff?: { id: string; name: string; role: string } | null;
  bulkSpareParts?: BulkSparePartOption[];
  serializedSpareParts?: SerializedSparePartOption[];
  replacementCandidates?: ReplacementCandidateOption[];
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [advanceBanner, setAdvanceBanner] =
    useState<ServiceStepAdvanceInfo | null>(null);
  const [slipTicket, setSlipTicket] = useState<ServiceTicketDetailData | null>(
    null,
  );

  const meta = STEP_COPY[stage];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter((t) => {
      const holder = getTicketHolderLabel(t).toLowerCase();
      return (
        t.ticketNo.toLowerCase().includes(q) ||
        t.componentUnit.serialNumber.toLowerCase().includes(q) ||
        t.componentUnit.item.name.toLowerCase().includes(q) ||
        holder.includes(q) ||
        t.reportedIssue.toLowerCase().includes(q)
      );
    });
  }, [tickets, query]);

  const effectiveSelectedId = selectedId ?? initialTicketId ?? "";
  const activeTicket =
    filtered.find((t) => t.id === effectiveSelectedId) ?? filtered[0] ?? null;

  const activeHolder = activeTicket ? getTicketHolderLabel(activeTicket) : "";
  const activeContact = activeTicket
    ? getTicketContactSummary(activeTicket)
    : { name: null, phone: null };
  const activeWarranty = activeTicket
    ? formatWarrantySummary(
        activeTicket.componentUnit.warrantyEnd
          ? new Date(activeTicket.componentUnit.warrantyEnd)
          : null,
      )
    : null;
  const activePartsCost = activeTicket
    ? activeTicket.partUsages.reduce(
        (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
        0,
      )
    : 0;
  const activeFee = activeTicket?.repairFee
    ? Number(activeTicket.repairFee)
    : 0;
  const activeTotalCharge = activePartsCost + activeFee;
  const activeInBench =
    activeTicket?.status === "IN_REPAIR" ||
    activeTicket?.status === "QC_TESTING";
  const activeCandidates = activeTicket
    ? replacementCandidates.filter(
        (c) => c.itemId === activeTicket.componentUnit.itemId,
      )
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={meta.title}
        subtitle={meta.subtitle}
        backHref="/service"
        mobileBackOnly
        badge={
          <StatusBadge
            value={tickets.length > 0 ? "INSPECTING" : "CLOSED"}
            label={`${tickets.length} waiting`}
            tone={tickets.length > 0 ? "amber" : "gray"}
          />
        }
      />

      {advanceBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs text-emerald-950">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong className="font-mono">{advanceBanner.ticketNo}</strong>{" "}
              ({advanceBanner.serialNumber} · {advanceBanner.holder}) ·{" "}
              {advanceBanner.statusText}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 bg-white px-2.5 text-[11px]"
              onClick={() => setSlipTicket(advanceBanner.slipData)}
            >
              <Printer className="h-3 w-3" />
              Print Slip
            </Button>
            {advanceBanner.nextHref === "/service" ? (
              <>
                <Link
                  href={`/service/${advanceBanner.ticketId}`}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "h-7 bg-white px-2.5 text-[11px]",
                  )}
                >
                  View Ticket
                </Link>
                {stage === "RETURN" ? (
                  <Link
                    href="/service/new"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "h-7 bg-white px-2.5 text-[11px]",
                    )}
                  >
                    Receive Another
                  </Link>
                ) : null}
              </>
            ) : null}
            <Link
              href={advanceBanner.nextHref}
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-7 px-2.5 text-[11px]",
              )}
            >
              {advanceBanner.nextLabel}
              <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setAdvanceBanner(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {tickets.length === 0 ? (
        <div className="rounded-xl border border-slate-200/85 bg-white p-6">
          <EmptyState
            icon={Wrench}
            title={meta.emptyTitle}
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {stage === "INSPECT" ? (
                  <Link
                    href="/service/new"
                    className={buttonVariants({ size: "sm" })}
                  >
                    Receive Unit
                  </Link>
                ) : null}
                <Link
                  href="/service"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Overview
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="grid items-start gap-3.5 lg:grid-cols-[290px_1fr]">
          {/* Left rail: compact search + tiny 2-line queue rows */}
          <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
            <div className="border-b border-slate-100 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ticket or S/N..."
                  className="h-8 bg-white pl-8 pr-7 font-mono text-xs"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear filter"
                    onClick={() => setQuery("")}
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {filtered.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-400">
                No matching tickets
              </p>
            ) : (
              <div className="max-h-[calc(100vh-250px)] divide-y divide-slate-100 overflow-y-auto">
                {filtered.map((t) => {
                  const selected = activeTicket?.id === t.id;
                  const holder = getTicketHolderLabel(t);
                  const w = formatWarrantySummary(
                    t.componentUnit.warrantyEnd
                      ? new Date(t.componentUnit.warrantyEnd)
                      : null,
                  );

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedId(t.id)}
                      className={cn(
                        "block w-full px-2.5 py-1.5 text-left transition-colors",
                        selected
                          ? "ui-nav-active bg-sky-50/80 ring-1 ring-inset ring-sky-200/70"
                          : "hover:bg-slate-50/90",
                      )}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate font-mono text-[11px] font-semibold text-slate-900">
                          {t.ticketNo}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-[10px] font-medium",
                            w.valid ? "text-emerald-700" : "text-rose-600",
                          )}
                        >
                          {w.valid ? "Valid" : "Expired"}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10.5px] text-slate-500">
                        <span className="font-mono text-slate-600">
                          {t.componentUnit.serialNumber}
                        </span>{" "}
                        · {holder}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right workspace: unified 2-line header + concise note + inline action */}
          {activeTicket ? (
            <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
              <div className="space-y-2 border-b border-slate-100 bg-slate-50/75 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-900">
                      {activeTicket.ticketNo}
                    </span>
                    <CodePill
                      href={`/inventory/units/${encodeURIComponent(activeTicket.componentUnit.serialNumber)}`}
                      className="px-2 py-0.5 text-[11px]"
                    >
                      {activeTicket.componentUnit.serialNumber}
                    </CodePill>
                    <span className="font-semibold text-slate-900">
                      {activeTicket.componentUnit.item.name}
                    </span>
                    <StatusBadge
                      value={
                        activeTicket.decision !== "PENDING"
                          ? activeTicket.decision
                          : activeTicket.status
                      }
                    />
                    {activeWarranty ? (
                      <StatusBadge
                        value={activeWarranty.valid ? "VALID" : "EXPIRED"}
                        label={activeWarranty.label}
                        tone={activeWarranty.valid ? "green" : "red"}
                      />
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeTicket.intakePhoto ? (
                      <ProofPhotoViewerButton
                        src={activeTicket.intakePhoto}
                        deploymentNo={`${activeTicket.ticketNo}-intake`}
                        signedBy={`Collected ${formatDate(activeTicket.collectedAt)}`}
                        compact
                      />
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      onClick={() => setSlipTicket(activeTicket)}
                    >
                      <Printer className="h-3 w-3" />
                      Print Slip
                    </Button>
                    <Link
                      href={`/service/${activeTicket.id}`}
                      className={cn(
                        buttonVariants({ variant: "outline", size: "sm" }),
                        "h-7 px-2.5 text-[11px]",
                      )}
                    >
                      History
                      <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
                    <span>
                      <span className="text-slate-400">Owner:</span>{" "}
                      <strong className="font-medium text-slate-800">
                        {activeHolder}
                      </strong>
                      {activeTicket.station
                        ? ` (${activeTicket.station.stationCode})`
                        : ""}
                    </span>
                    <span>
                      <span className="text-slate-400">Contact:</span>{" "}
                      {activeContact.name ?? "—"}
                      {activeContact.phone ? ` · ${activeContact.phone}` : ""}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      {formatDate(activeTicket.collectedAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {currentStaff ? (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700"
                        title="Recorded automatically when you submit this step"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Staff: {currentStaff.name}
                      </span>
                    ) : activeTicket.technician?.name ? (
                      <span>
                        <span className="text-slate-400">Staff:</span>{" "}
                        <strong className="font-medium text-slate-800">
                          {activeTicket.technician.name}
                        </strong>
                      </span>
                    ) : null}
                    {activeTicket.technician?.name &&
                    currentStaff &&
                    activeTicket.technician.name !== currentStaff.name ? (
                      <span className="text-slate-400">
                        (Last: {activeTicket.technician.name})
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="space-y-3 p-4 text-xs">
                {/* 5-step progress strip */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[10.5px]">
                  {STEP_ORDER.map((step, idx) => {
                    const done = idx < meta.stepIndex;
                    const current = idx === meta.stepIndex;
                    return (
                      <div key={step.key} className="flex items-center gap-1">
                        {idx > 0 ? (
                          <span className="text-slate-300">→</span>
                        ) : null}
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                            done && "bg-emerald-50 text-emerald-700",
                            current && "bg-slate-900 text-white",
                            !done && !current && "text-slate-400",
                          )}
                        >
                          {done ? <Check className="h-2.5 w-2.5" /> : null}
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* History notes from earlier steps */}
                <div className="min-w-0 space-y-1 rounded-lg border border-slate-100 bg-slate-50/55 px-3 py-2 text-[11.5px]">
                  <p className="min-w-0 break-words [overflow-wrap:anywhere] text-slate-800">
                    <span className="font-medium text-slate-500">Problem:</span>{" "}
                    {activeTicket.reportedIssue}
                  </p>
                  {(() => {
                    const sup =
                      activeTicket.componentUnit.supplier ??
                      activeTicket.componentUnit.item.supplier ??
                      null;
                    if (!sup) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                        <span>
                          <span className="font-medium text-slate-500">
                            Supplier:
                          </span>{" "}
                          <Link
                            href="/purchasing?tab=suppliers"
                            className="font-medium text-sky-700 hover:underline"
                          >
                            {sup.name}
                          </Link>
                        </span>
                        {sup.phone ? (
                          <a
                            href={`tel:${sup.phone.replace(/\s+/g, "")}`}
                            className="font-mono text-slate-600 hover:text-sky-700 hover:underline"
                          >
                            {sup.phone}
                          </a>
                        ) : null}
                        {sup.rmaTerms ? (
                          <span className="text-slate-500">
                            RMA: {sup.rmaTerms}
                          </span>
                        ) : null}
                      </div>
                    );
                  })()}
                  {activeTicket.inspectionNotes && stage !== "INSPECT" ? (
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-slate-600">
                      <span className="font-medium text-slate-500">
                        Check Note:
                      </span>{" "}
                      {activeTicket.inspectionNotes}
                    </p>
                  ) : null}
                  {activeTicket.schoolNotificationNote &&
                  (stage === "REPAIR" || stage === "RETURN") ? (
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-slate-600">
                      <span className="font-medium text-slate-500">
                        Call Note:
                      </span>{" "}
                      {activeTicket.schoolNotificationNote}
                    </p>
                  ) : null}
                  {(activeTicket.qcNotes || activeTotalCharge > 0) &&
                  stage === "RETURN" ? (
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-emerald-700">
                      <span className="font-medium">Test Note:</span>{" "}
                      {activeTicket.qcNotes ?? "Passed"}
                      {activeTotalCharge > 0
                        ? ` · ${formatCurrency(activeTotalCharge)}`
                        : ""}
                    </p>
                  ) : null}
                  {activeTicket.replacement ? (
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-amber-800">
                      <span className="font-medium">Replacement:</span>{" "}
                      {activeTicket.replacement.oldComponent ? (
                        <>
                          <span className="font-mono">
                            {activeTicket.replacement.oldComponent.serialNumber}
                          </span>
                          {" → "}
                        </>
                      ) : null}
                      <Link
                        href={`/inventory/units/${encodeURIComponent(activeTicket.replacement.newComponent.serialNumber)}`}
                        className="font-mono font-medium text-sky-700 hover:underline"
                      >
                        {activeTicket.replacement.newComponent.serialNumber}
                      </Link>
                    </p>
                  ) : null}
                  {activeTicket.partUsages.length > 0 ? (
                    <p className="min-w-0 break-words [overflow-wrap:anywhere] text-slate-600">
                      <span className="font-medium text-slate-500">
                        Parts Used:
                      </span>{" "}
                      {activeTicket.partUsages.map((p, idx) => (
                        <span key={p.id}>
                          {idx > 0 ? ", " : ""}
                          {p.componentUnit ? (
                            <>
                              <span>{p.item.name} (</span>
                              <Link
                                href={`/inventory/units/${encodeURIComponent(p.componentUnit.serialNumber)}`}
                                className="font-mono text-sky-700 hover:underline"
                              >
                                S/N {p.componentUnit.serialNumber}
                              </Link>
                              <span>)</span>
                            </>
                          ) : (
                            formatPartUsageLabel(p)
                          )}
                        </span>
                      ))}
                      {activePartsCost > 0 ? (
                        <span className="ml-1 font-mono text-slate-500 tabular-nums">
                          · {formatCurrency(activePartsCost)}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                </div>

                {stage === "INSPECT" ? (
                  <InspectTicketActionPanel
                    key={activeTicket.id}
                    ticket={activeTicket}
                    onDone={(info) => {
                      if (info) setAdvanceBanner(info);
                    }}
                  />
                ) : null}

                {stage === "NOTIFY" ? (
                  <NotifyTicketActionPanel
                    key={activeTicket.id}
                    ticket={activeTicket}
                    onDone={(info) => {
                      if (info) setAdvanceBanner(info);
                    }}
                  />
                ) : null}

                {stage === "REPAIR" && activeInBench ? (
                  <RepairBenchActionPanel
                    key={activeTicket.id}
                    ticket={activeTicket}
                    bulkSpareParts={bulkSpareParts}
                    serializedSpareParts={serializedSpareParts}
                    replacementCandidates={activeCandidates}
                    onDone={(info) => {
                      if (info) setAdvanceBanner(info);
                    }}
                  />
                ) : null}

                {stage === "REPAIR" && !activeInBench ? (
                  <ReplaceTicketActionPanel
                    key={activeTicket.id}
                    ticket={activeTicket}
                    replacementCandidates={activeCandidates}
                    onDone={(info) => {
                      if (info) setAdvanceBanner(info);
                    }}
                  />
                ) : null}

                {stage === "RETURN" ? (
                  <ReturnTicketActionPanel
                    key={activeTicket.id}
                    ticket={activeTicket}
                    onDone={(info) => {
                      if (info) setAdvanceBanner(info);
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      <ServiceSlipDialog
        ticket={slipTicket}
        open={Boolean(slipTicket)}
        onOpenChange={(open) => {
          if (!open) setSlipTicket(null);
        }}
      />
    </div>
  );
}
