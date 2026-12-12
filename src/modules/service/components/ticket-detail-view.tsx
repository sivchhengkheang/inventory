"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, SurfaceSection } from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  consumeRepairPartAction,
  inspectTicketAction,
  notifySchoolAction,
  passRepairQcAction,
  replaceWithNewAction,
  returnRepairedComponentAction,
} from "@/modules/service/service.actions";

interface TicketDetailProps {
  ticket: {
    id: string;
    ticketNo: string;
    status: string;
    decision: string;
    reportedIssue: string;
    collectedAt: Date | string;
    warrantyEligible: boolean | null;
    inspectionNotes: string | null;
    schoolNotifiedAt: Date | string | null;
    schoolNotificationNote: string | null;
    qcPassedAt: Date | string | null;
    qcNotes: string | null;
    closedAt: Date | string | null;
    school: {
      id: string;
      name: string;
      focalPerson: string | null;
      phone: string | null;
    };
    station: { id: string; stationCode: string } | null;
    componentUnit: {
      id: string;
      serialNumber: string;
      status: string;
      warrantyStart: Date | string | null;
      warrantyEnd: Date | string | null;
      item: { sku: string; name: string };
      founder: { name: string } | null;
    };
    partUsages: Array<{
      id: string;
      quantity: number;
      unitCost: string | null;
      item: { sku: string; name: string };
    }>;
    replacement: {
      replacementType: string;
      newComponent: {
        id: string;
        serialNumber: string;
        item: { sku: string; name: string };
      };
    } | null;
  };
  bulkSpareParts: Array<{
    id: string;
    sku: string;
    name: string;
    hqQuantity: number;
  }>;
  replacementCandidates: Array<{
    id: string;
    serialNumber: string;
    location: { name: string };
  }>;
}

const STEPS = [
  "Collected",
  "Inspected",
  "School Notified",
  "Fix / Replace",
  "Returned",
];

function resolveActiveStep(ticket: TicketDetailProps["ticket"]): number {
  if (ticket.status === "CLOSED") return 5;
  if (ticket.status === "READY_TO_RETURN") return 4;
  if (
    ticket.status === "SCHOOL_NOTIFIED" ||
    ticket.status === "IN_REPAIR" ||
    ticket.status === "QC_TESTING"
  ) {
    return 3;
  }
  if (ticket.decision !== "PENDING" && !ticket.schoolNotifiedAt) return 2;
  return 1;
}

const DECISION_OPTIONS = [
  { value: "FIX", label: "Fix (Repairable)" },
  { value: "REPLACE_NEW", label: "Replace New (1-Yr Warranty)" },
  { value: "OUT_OF_WARRANTY", label: "Out of Warranty" },
];

const WARRANTY_OPTIONS = [
  { value: "YES", label: "Eligible (Within 1 Year)" },
  { value: "NO", label: "Not Eligible" },
];

const REPLACEMENT_TYPE_OPTIONS = [
  { value: "FIRST_YEAR_WARRANTY", label: "1st-Year Warranty" },
  { value: "PAID", label: "Paid Replacement" },
];

export function TicketDetailView({
  ticket,
  bulkSpareParts,
  replacementCandidates,
}: TicketDetailProps) {
  const [pending, startTransition] = useTransition();
  const activeStep = resolveActiveStep(ticket);

  const warrantySummary = formatWarrantySummary(
    ticket.componentUnit.warrantyEnd
      ? new Date(ticket.componentUnit.warrantyEnd)
      : null,
  );

  const [decision, setDecision] = useState(
    ticket.decision === "PENDING" ? "FIX" : ticket.decision,
  );
  const [warrantyEligible, setWarrantyEligible] = useState(
    ticket.warrantyEligible ?? warrantySummary.valid,
  );
  const [inspectionNotes, setInspectionNotes] = useState(
    ticket.inspectionNotes ?? "",
  );

  const [notifyNote, setNotifyNote] = useState(
    ticket.schoolNotificationNote ?? "",
  );

  const [partItemId, setPartItemId] = useState(bulkSpareParts[0]?.id ?? "");
  const [partQty, setPartQty] = useState("1");
  const [qcNotes, setQcNotes] = useState("Tested & passed");

  const [newComponentId, setNewComponentId] = useState(
    replacementCandidates[0]?.id ?? "",
  );
  const [replacementType, setReplacementType] = useState(
    warrantySummary.valid ? "FIRST_YEAR_WARRANTY" : "PAID",
  );
  const [replaceNotes, setReplaceNotes] = useState("");

  function handleInspect(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await inspectTicketAction({
        ticketId: ticket.id,
        decision,
        warrantyEligible,
        inspectionNotes,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Inspection saved");
    });
  }

  function handleNotify(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await notifySchoolAction({
        ticketId: ticket.id,
        schoolNotificationNote: notifyNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("School notification logged");
    });
  }

  function handleConsumePart(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await consumeRepairPartAction({
        ticketId: ticket.id,
        itemId: partItemId,
        quantity: Number(partQty),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Spare part consumed");
    });
  }

  function handlePassQc() {
    startTransition(async () => {
      const res = await passRepairQcAction({
        ticketId: ticket.id,
        qcNotes,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("QC passed — ready to return");
    });
  }

  function handleReturn(destination: "ORIGINAL_STATION" | "REFURBISHED_STOCK") {
    startTransition(async () => {
      const res = await returnRepairedComponentAction({
        ticketId: ticket.id,
        destination,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Ticket closed");
    });
  }

  function handleReplace(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await replaceWithNewAction({
        ticketId: ticket.id,
        newComponentId,
        replacementType,
        notes: replaceNotes,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("New replacement issued & ticket closed");
    });
  }

  const partsTotalCost = ticket.partUsages.reduce(
    (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
    0,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={ticket.ticketNo}
        monoTitle
        backHref="/service"
        badge={
          <>
            <StatusBadge value={ticket.status} />
            <StatusBadge value={ticket.decision} />
          </>
        }
        subtitle={
          <>
            {ticket.school.name}
            {ticket.station ? ` · ${ticket.station.stationCode}` : ""} ·{" "}
            <Link
              href={`/components/${ticket.componentUnit.id}`}
              className="font-mono text-blue-600 hover:underline"
            >
              {ticket.componentUnit.serialNumber}
            </Link>
          </>
        }
      />

      {/* 5-step progress stepper */}
      <SurfaceSection bodyClassName="grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">
        {STEPS.map((label, idx) => {
          const done = idx < activeStep;
          const current = idx === activeStep;
          return (
            <div
              key={label}
              className={cn(
                "flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all",
                done &&
                  "bg-gradient-to-br from-emerald-50 to-emerald-100/80 text-emerald-800 shadow-[0_2px_6px_-1px_rgba(16,185,129,0.14),inset_0_1.5px_2px_rgba(255,255,255,0.85)]",
                current && "clay-btn-primary rounded-xl font-semibold",
                !done && !current && "bg-slate-100/75 text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full font-mono text-[10px]",
                  done && "bg-emerald-600 text-white",
                  current && "bg-white/25 font-semibold text-white",
                  !done && !current && "border border-slate-300 text-slate-400",
                )}
              >
                {done ? <Check className="h-2.5 w-2.5" /> : idx + 1}
              </span>
              <span className="truncate">{label}</span>
            </div>
          );
        })}
      </SurfaceSection>

      {/* Metadata strip */}
      <div className="clay-surface grid gap-3 rounded-2xl border border-white/80 p-5 text-xs sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Component</p>
          <p className="mt-0.5 font-medium">
            <span className="font-mono">{ticket.componentUnit.item.sku}</span> ·{" "}
            {ticket.componentUnit.item.name}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">1-Yr Warranty</p>
          <div className="mt-0.5">
            <StatusBadge
              value={warrantySummary.valid ? "VALID" : "EXPIRED"}
              label={warrantySummary.label}
              tone={warrantySummary.valid ? "green" : "red"}
            />
          </div>
        </div>
        <div>
          <p className="text-muted-foreground">School Contact</p>
          <p className="mt-0.5 font-medium">
            {[ticket.school.focalPerson, ticket.school.phone]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Collected</p>
          <p className="tabular-nums mt-0.5">
            {formatDate(ticket.collectedAt)}
          </p>
        </div>
        <div className="border-t pt-2.5 sm:col-span-4">
          <p className="text-muted-foreground">Reported Issue</p>
          <p className="mt-0.5 text-zinc-900">{ticket.reportedIssue}</p>
        </div>
      </div>

      {/* Active step + right-side Service Log */}
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {activeStep === 1 ? (
            <form
              onSubmit={handleInspect}
              className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5"
            >
              <p className="text-xs font-semibold">
                Step 2 · Inspection & Warranty
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Decision</Label>
                  <StyledSelect
                    value={decision}
                    onValueChange={setDecision}
                    options={DECISION_OPTIONS}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Warranty Coverage</Label>
                  <StyledSelect
                    value={warrantyEligible ? "YES" : "NO"}
                    onValueChange={(v) => setWarrantyEligible(v === "YES")}
                    options={WARRANTY_OPTIONS}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Check Note</Label>
                <Textarea
                  required
                  rows={3}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="What is wrong and how to fix..."
                  className="text-sm"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-9 text-xs"
                disabled={pending}
              >
                Save Check
              </Button>
            </form>
          ) : null}

          {activeStep === 2 ? (
            <form
              onSubmit={handleNotify}
              className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5"
            >
              <p className="text-xs font-semibold">
                Step 3 · Inform School ({ticket.decision.replaceAll("_", " ")})
              </p>
              <div className="space-y-1">
                <Label className="text-xs">Message to School</Label>
                <Textarea
                  required
                  rows={3}
                  value={notifyNote}
                  onChange={(e) => setNotifyNote(e.target.value)}
                  placeholder="Called teacher; confirmed repair or swap..."
                  className="text-sm"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-9 text-xs"
                disabled={pending}
              >
                Mark School Notified
              </Button>
            </form>
          ) : null}

          {activeStep === 3 && ticket.decision === "FIX" ? (
            <div className="space-y-4">
              <form
                onSubmit={handleConsumePart}
                className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5"
              >
                <p className="text-xs font-semibold">
                  Step 4 · Consume Spare Parts
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <Label className="text-xs">Spare Part (HQ Stock)</Label>
                    <StyledSelect
                      value={partItemId}
                      onValueChange={setPartItemId}
                      options={bulkSpareParts.map((b) => ({
                        value: b.id,
                        label: `${b.sku} · ${b.name} (${b.hqQuantity})`,
                      }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Qty</Label>
                    <Input
                      type="number"
                      min={1}
                      value={partQty}
                      onChange={(e) => setPartQty(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={pending || !partItemId}
                >
                  Consume Part
                </Button>
              </form>

              <div className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5">
                <p className="text-xs font-semibold">Step 4 · QC Sign-Off</p>
                <div className="space-y-1">
                  <Label className="text-xs">QC Notes</Label>
                  <Input
                    value={qcNotes}
                    onChange={(e) => setQcNotes(e.target.value)}
                    className="h-9 text-sm"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-9 text-xs"
                  disabled={pending}
                  onClick={handlePassQc}
                >
                  Pass QC & Ready to Return
                </Button>
              </div>
            </div>
          ) : null}

          {activeStep === 3 && ticket.decision !== "FIX" ? (
            <form
              onSubmit={handleReplace}
              className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5"
            >
              <p className="text-xs font-semibold">
                Step 4 · Issue New Replacement Unit
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">
                    New Unit ({ticket.componentUnit.item.sku})
                  </Label>
                  <StyledSelect
                    value={newComponentId}
                    onValueChange={setNewComponentId}
                    placeholder="No IN_STOCK units available"
                    options={replacementCandidates.map((c) => ({
                      value: c.id,
                      label: `${c.serialNumber} (${c.location.name})`,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Replacement Type</Label>
                  <StyledSelect
                    value={replacementType}
                    onValueChange={setReplacementType}
                    options={REPLACEMENT_TYPE_OPTIONS}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Notes</Label>
                <Input
                  value={replaceNotes}
                  onChange={(e) => setReplaceNotes(e.target.value)}
                  placeholder="Old item moved to Broken / Scrap"
                  className="h-9 text-sm"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-9 text-xs"
                disabled={pending || !newComponentId}
              >
                Deliver New Unit & Close Ticket
              </Button>
            </form>
          ) : null}

          {activeStep === 4 ? (
            <div className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5">
              <p className="text-xs font-semibold">
                Step 5 · Return Repaired Component
              </p>
              <div className="flex flex-wrap gap-2">
                {ticket.station ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 text-xs"
                    disabled={pending}
                    onClick={() => handleReturn("ORIGINAL_STATION")}
                  >
                    Return to {ticket.school.name} ({ticket.station.stationCode}
                    )
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs"
                  disabled={pending}
                  onClick={() => handleReturn("REFURBISHED_STOCK")}
                >
                  Move to Refurbished Stock
                </Button>
              </div>
            </div>
          ) : null}

          {activeStep === 5 ? (
            <div className="clay-surface space-y-2 rounded-2xl border border-white/80 p-5 text-xs">
              <p className="font-semibold text-zinc-900">
                Closed · {formatDate(ticket.closedAt)}
              </p>
              {ticket.replacement ? (
                <p className="text-muted-foreground">
                  Replaced with{" "}
                  <Link
                    href={`/components/${ticket.replacement.newComponent.id}`}
                    className="font-mono text-blue-600 hover:underline"
                  >
                    {ticket.replacement.newComponent.serialNumber}
                  </Link>{" "}
                  ({ticket.replacement.replacementType.replaceAll("_", " ")})
                </p>
              ) : (
                <p className="text-muted-foreground">
                  {ticket.qcNotes ?? "Repair completed and returned."}
                </p>
              )}
            </div>
          ) : null}
        </div>

        <div className="clay-surface space-y-3 rounded-2xl border border-white/80 p-5 text-xs lg:col-span-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Service Log
          </h3>

          <div className="space-y-2.5">
            <div>
              <p className="text-muted-foreground">Inspection</p>
              <p className="mt-0.5 text-zinc-900">
                {ticket.inspectionNotes ?? "Pending"}
              </p>
            </div>
            <div className="border-t pt-2.5">
              <p className="text-muted-foreground">School Notice</p>
              <p className="mt-0.5 text-zinc-900">
                {ticket.schoolNotificationNote ?? "Not sent yet"}
              </p>
            </div>
            <div className="border-t pt-2.5">
              <div className="flex items-center justify-between">
                <p className="text-muted-foreground">
                  Parts Used ({ticket.partUsages.length})
                </p>
                {partsTotalCost > 0 ? (
                  <span className="tabular-nums font-medium">
                    {formatCurrency(partsTotalCost)}
                  </span>
                ) : null}
              </div>
              {ticket.partUsages.length === 0 ? (
                <p className="mt-0.5 text-muted-foreground">None</p>
              ) : (
                <div className="mt-1 space-y-1">
                  {ticket.partUsages.map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>
                        <span className="font-mono">{p.item.sku}</span> ×{" "}
                        {p.quantity}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatCurrency(p.unitCost)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
