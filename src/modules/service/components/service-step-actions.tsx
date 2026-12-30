"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { BookmarkCheck, Printer, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ProofPhotoUploadField } from "@/components/shared/proof-photo-field";
import {
  ServiceNoteSheet,
  triggerServiceNotePrint,
} from "@/components/shared/service-note-sheet";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useServiceStepDraft } from "@/hooks/use-service-step-draft";
import { formatCurrency } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  getServiceStepDraftKey,
  parseInspectDraft,
  parseNotifyDraft,
  parseRepairDraft,
  parseReplaceDraft,
  parseReturnDraft,
  sanitizeDraftImage,
} from "@/modules/service/service-draft";
import {
  cancelServiceTicketAction,
  consumeRepairPartAction,
  inspectTicketAction,
  notifySchoolAction,
  passRepairQcAction,
  removeRepairPartAction,
  replaceWithNewAction,
  returnRepairedComponentAction,
  startOutOfWarrantyRepairAction,
} from "@/modules/service/service.actions";
import {
  DECISION_OPTIONS,
  getTicketHolderLabel,
  OUT_OF_WARRANTY_ACTIONS,
  REPLACEMENT_TYPE_OPTIONS,
  type BulkSparePartOption,
  type ReplacementCandidateOption,
  type SerializedSparePartOption,
  type ServiceStepAdvanceInfo,
  type ServiceTicketDetailData,
} from "@/modules/service/service-workflow";

function buildAdvanceInfo(
  ticket: ServiceTicketDetailData,
  statusText: string,
  nextHref: string,
  nextLabel: string,
  slipOverrides?: Partial<ServiceTicketDetailData>,
): ServiceStepAdvanceInfo {
  return {
    ticketId: ticket.id,
    ticketNo: ticket.ticketNo,
    serialNumber: ticket.componentUnit.serialNumber,
    holder: getTicketHolderLabel(ticket),
    statusText,
    nextHref,
    nextLabel,
    slipData: { ...ticket, ...slipOverrides },
  };
}

export function HandoverConfirmFields({
  receiverName,
  onReceiverNameChange,
  contactPhone,
  onContactPhoneChange,
  proofImage,
  onProofImageChange,
  disabled,
  testId,
}: {
  receiverName: string;
  onReceiverNameChange: (v: string) => void;
  contactPhone: string;
  onContactPhoneChange: (v: string) => void;
  proofImage: string | null;
  onProofImageChange: (v: string | null) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-2.5">
      <p className="text-[11px] font-semibold text-amber-900">
        Receiver Sign-off *
      </p>
      <div className="grid gap-2 sm:grid-cols-3 sm:items-end">
        <div className="space-y-1">
          <Label className="text-[11px]">Receiver Name *</Label>
          <Input
            required
            value={receiverName}
            onChange={(e) => onReceiverNameChange(e.target.value)}
            placeholder="Teacher / receiver name"
            className="h-8 bg-white text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px]">Contact Number *</Label>
          <Input
            required
            value={contactPhone}
            onChange={(e) => onContactPhoneChange(e.target.value)}
            placeholder="012 345 678"
            className="h-8 bg-white text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[11px]">Reference Photo *</Label>
          <ProofPhotoUploadField
            value={proofImage}
            onChange={onProofImageChange}
            disabled={disabled}
            folder="service-return"
            testId={testId}
          />
        </div>
      </div>
    </div>
  );
}

function validateHandover(
  receiverName: string,
  contactPhone: string,
  proofImage: string | null,
): boolean {
  if (receiverName.trim().length < 2) {
    toast.error("Enter receiver name before handover");
    return false;
  }
  if (contactPhone.trim().length < 5) {
    toast.error("Enter contact number before handover");
    return false;
  }
  if (!proofImage) {
    toast.error("Upload reference photo before handover");
    return false;
  }
  return true;
}

function ServiceDraftIndicator({
  savedAt,
  onClear,
  disabled,
}: {
  savedAt: string | null;
  onClear: () => void;
  disabled?: boolean;
}) {
  if (!savedAt) return null;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
        <BookmarkCheck className="h-3 w-3" />
        Saved
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={onClear}
        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-400 hover:text-rose-600 disabled:opacity-50"
      >
        <RotateCcw className="h-3 w-3" />
        Clear
      </button>
    </span>
  );
}

export function InspectTicketActionPanel({
  ticket,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const warranty = formatWarrantySummary(
    ticket.componentUnit.warrantyEnd
      ? new Date(ticket.componentUnit.warrantyEnd)
      : null,
  );
  const warrantyEligible = warranty.valid;
  const defaultDecision = ticket.decision === "PENDING" ? "" : ticket.decision;
  const defaultNotes = ticket.inspectionNotes ?? "";
  const [decision, setDecision] = useState(defaultDecision);
  const [notes, setNotes] = useState(defaultNotes);

  const inspectDraftValue = useMemo(
    () => ({ decision, notes }),
    [decision, notes],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("inspect", ticket.id),
    value: inspectDraftValue,
    parser: parseInspectDraft,
    onHydrate: (draft) => {
      setDecision(draft.decision);
      setNotes(draft.notes);
    },
  });

  function handleClearDraft() {
    setDecision(defaultDecision);
    setNotes(defaultNotes);
    clearDraft({ decision: defaultDecision, notes: defaultNotes });
    toast.success("Cleared saved draft");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!decision) {
      toast.error("Select a decision first");
      return;
    }
    startTransition(async () => {
      const res = await inspectTicketAction({
        ticketId: ticket.id,
        decision,
        warrantyEligible,
        inspectionNotes: notes,
        technicianId: ticket.technicianId || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success(`${ticket.ticketNo} checked · waiting in Notify`);
      onDone?.(
        buildAdvanceInfo(
          ticket,
          "Checked · Waiting in Notify",
          `/service/notify?ticket=${ticket.id}`,
          "Go to Notify",
          {
            decision,
            warrantyEligible,
            inspectionNotes: notes.trim(),
            status: "INSPECTING",
          },
        ),
      );
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      <div className="space-y-1">
        <Label className="text-[11px]">What should we do? *</Label>
        <StyledSelect
          value={decision}
          onValueChange={setDecision}
          placeholder="Select what to do..."
          options={DECISION_OPTIONS}
        />
      </div>

      <div className="space-y-1">
        <Label className="text-[11px]">What did you find? *</Label>
        <Textarea
          required
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Write what is broken and how we will fix it..."
          className="min-h-[64px] text-xs"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <ServiceDraftIndicator
          savedAt={draftSavedAt}
          onClear={handleClearDraft}
          disabled={pending}
        />
        <Button
          type="submit"
          size="sm"
          className="h-10 w-full rounded-xl px-4 text-[13px] font-semibold sm:h-8 sm:w-auto sm:rounded-lg sm:text-xs sm:font-medium"
          disabled={pending || !decision || notes.trim().length < 2}
        >
          {pending ? "Saving..." : "Save & Move to Notify →"}
        </Button>
      </div>
    </form>
  );
}

export function NotifyTicketActionPanel({
  ticket,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const defaultRepairFee = ticket.repairFee ?? "";
  const defaultNote = ticket.schoolNotificationNote ?? "";
  const [nextAction, setNextAction] = useState<
    "PROCEED_REPAIR" | "PROCEED_REPLACE" | "RETURN_UNREPAIRED" | "SCRAP"
  >("PROCEED_REPAIR");
  const [repairFee, setRepairFee] = useState(defaultRepairFee);
  const [note, setNote] = useState(defaultNote);

  const notifyDraftValue = useMemo(
    () => ({ nextAction, repairFee, note }),
    [nextAction, repairFee, note],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("notify", ticket.id),
    value: notifyDraftValue,
    parser: parseNotifyDraft,
    onHydrate: (draft) => {
      setNextAction(draft.nextAction);
      setRepairFee(draft.repairFee);
      setNote(draft.note);
    },
  });

  function handleClearDraft() {
    setNextAction("PROCEED_REPAIR");
    setRepairFee(defaultRepairFee);
    setNote(defaultNote);
    clearDraft({
      nextAction: "PROCEED_REPAIR",
      repairFee: defaultRepairFee,
      note: defaultNote,
    });
    toast.success("Cleared saved draft");
  }

  const planHint =
    ticket.decision === "FIX"
      ? "Confirm free warranty repair, then move to Repair & Test."
      : ticket.decision === "REPLACE_NEW"
        ? "Confirm free warranty replacement, then move to Repair & Test."
        : "Share the repair price or ask what they want (Paid Repair, Replace, Send Back, or Broken).";

  const submitLabel =
    ticket.decision === "OUT_OF_WARRANTY"
      ? nextAction === "PROCEED_REPAIR"
        ? "Confirm & Move to Repair →"
        : nextAction === "PROCEED_REPLACE"
          ? "Confirm & Move to Replace →"
          : nextAction === "RETURN_UNREPAIRED"
            ? "Confirm & Move to Return →"
            : "Confirm & Mark Broken →"
      : ticket.decision === "REPLACE_NEW"
        ? "Confirm & Move to Replace →"
        : "Confirm & Move to Repair →";

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await notifySchoolAction({
        ticketId: ticket.id,
        schoolNotificationNote: note,
        repairFee: repairFee.trim() || null,
        ...(ticket.decision === "OUT_OF_WARRANTY"
          ? { nextAction }
          : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success(`${ticket.ticketNo} notified`);
      const nextStep =
        ticket.decision === "OUT_OF_WARRANTY" && nextAction === "SCRAP"
          ? {
              statusText: "Marked broken · Ticket closed",
              nextHref: "/service",
              nextLabel: "Go to Overview",
              status: "CLOSED",
            }
          : ticket.decision === "OUT_OF_WARRANTY" &&
              nextAction === "RETURN_UNREPAIRED"
            ? {
                statusText: "Confirmed · Ready in Return",
                nextHref: `/service/return?ticket=${ticket.id}`,
                nextLabel: "Go to Return",
                status: "READY_TO_RETURN",
              }
            : {
                statusText: "Confirmed · Ready in Repair & Test",
                nextHref: `/service/repair?ticket=${ticket.id}`,
                nextLabel: "Go to Repair & Test",
                status: "SCHOOL_NOTIFIED",
              };
      onDone?.(
        buildAdvanceInfo(
          ticket,
          nextStep.statusText,
          nextStep.nextHref,
          nextStep.nextLabel,
          {
            schoolNotifiedAt: new Date(),
            schoolNotificationNote: note.trim(),
            repairFee: repairFee.trim() || null,
            status: nextStep.status,
          },
        ),
      );
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      <p className="rounded-lg border border-sky-200/80 bg-sky-50/60 px-3 py-1.5 text-[11px] text-slate-700">
        {planHint}
      </p>

      <div
        className={
          ticket.decision === "OUT_OF_WARRANTY"
            ? "grid gap-2.5 sm:grid-cols-2"
            : "grid gap-2.5 sm:grid-cols-[1fr_140px]"
        }
      >
        {ticket.decision === "OUT_OF_WARRANTY" ? (
          <div className="space-y-1">
            <Label className="text-[11px]">Their Choice *</Label>
            <StyledSelect
              value={nextAction}
              onValueChange={(v) =>
                setNextAction(
                  v as
                    | "PROCEED_REPAIR"
                    | "PROCEED_REPLACE"
                    | "RETURN_UNREPAIRED"
                    | "SCRAP",
                )
              }
              options={OUT_OF_WARRANTY_ACTIONS}
            />
          </div>
        ) : (
          <div className="space-y-1">
            <Label className="text-[11px]">Call Note *</Label>
            <Textarea
              required
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Who did you talk to and what did they agree to?"
              className="min-h-[64px] text-xs"
            />
          </div>
        )}
        <div className="space-y-1">
          <Label className="text-[11px]">Fee ($ · if charged)</Label>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={repairFee}
            onChange={(e) => setRepairFee(e.target.value)}
            placeholder="0.00"
            className="h-9 font-mono text-xs"
          />
        </div>
      </div>

      {ticket.decision === "OUT_OF_WARRANTY" ? (
        <div className="space-y-1">
          <Label className="text-[11px]">Call Note *</Label>
          <Textarea
            required
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Who did you talk to and what did they agree to?"
            className="min-h-[64px] text-xs"
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-2">
          <ServiceDraftIndicator
            savedAt={draftSavedAt}
            onClear={handleClearDraft}
            disabled={pending}
          />
          {!draftSavedAt ? (
            <span className="text-[11px] text-slate-400">
              Saves call note and moves ticket forward
            </span>
          ) : null}
        </div>
        <Button
          type="submit"
          size="sm"
          className="h-10 w-full rounded-xl px-4 text-[13px] font-semibold sm:h-8 sm:w-auto sm:rounded-lg sm:text-xs sm:font-medium"
          disabled={pending}
        >
          {pending ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function UnrepairableOutcomeFields({
  ticket,
  replacementCandidates,
  pending,
  startTransition,
  showRestoreParts = false,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  replacementCandidates: ReplacementCandidateOption[];
  pending: boolean;
  startTransition: (fn: () => Promise<void>) => void;
  showRestoreParts?: boolean;
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const warranty = formatWarrantySummary(
    ticket.componentUnit.warrantyEnd
      ? new Date(ticket.componentUnit.warrantyEnd)
      : null,
  );
  const [mode, setMode] = useState<"REPLACE" | "RETURN" | "SCRAP">("REPLACE");
  const [restoreParts, setRestoreParts] = useState(true);
  const defaultNewComponentId = replacementCandidates[0]?.id ?? "";
  const defaultReplacementType =
    warranty.valid && ticket.decision !== "OUT_OF_WARRANTY"
      ? "FIRST_YEAR_WARRANTY"
      : "PAID";
  const defaultRepairFee = ticket.repairFee ?? "";
  const defaultReceiverName =
    ticket.returnSignedBy ??
    ticket.school?.focalPerson ??
    ticket.recipientName ??
    "";
  const defaultContactPhone =
    ticket.returnContactPhone ??
    ticket.recipientPhone ??
    ticket.school?.phone ??
    "";
  const defaultProofImage = ticket.returnProofImage ?? null;

  const [newComponentId, setNewComponentId] = useState(defaultNewComponentId);
  const [replacementType, setReplacementType] = useState(defaultReplacementType);
  const [repairFee, setRepairFee] = useState(defaultRepairFee);
  const [notes, setNotes] = useState("");
  const [receiverName, setReceiverName] = useState(defaultReceiverName);
  const [contactPhone, setContactPhone] = useState(defaultContactPhone);
  const [proofImage, setProofImage] = useState<string | null>(defaultProofImage);

  const replaceDraftValue = useMemo(
    () => ({
      newComponentId,
      replacementType,
      repairFee,
      notes,
      receiverName,
      contactPhone,
      proofImage: sanitizeDraftImage(proofImage),
    }),
    [
      newComponentId,
      replacementType,
      repairFee,
      notes,
      receiverName,
      contactPhone,
      proofImage,
    ],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("unrepairable", ticket.id),
    value: replaceDraftValue,
    parser: parseReplaceDraft,
    onHydrate: (draft) => {
      if (
        draft.newComponentId &&
        replacementCandidates.some((c) => c.id === draft.newComponentId)
      ) {
        setNewComponentId(draft.newComponentId);
      }
      if (draft.replacementType) setReplacementType(draft.replacementType);
      setRepairFee(draft.repairFee);
      setNotes(draft.notes);
      setReceiverName(draft.receiverName);
      setContactPhone(draft.contactPhone);
      if (draft.proofImage) setProofImage(draft.proofImage);
    },
  });

  function handleClearDraft() {
    setNewComponentId(defaultNewComponentId);
    setReplacementType(defaultReplacementType);
    setRepairFee(defaultRepairFee);
    setNotes("");
    setReceiverName(defaultReceiverName);
    setContactPhone(defaultContactPhone);
    setProofImage(defaultProofImage);
    clearDraft({
      newComponentId: defaultNewComponentId,
      replacementType: defaultReplacementType,
      repairFee: defaultRepairFee,
      notes: "",
      receiverName: defaultReceiverName,
      contactPhone: defaultContactPhone,
      proofImage: sanitizeDraftImage(defaultProofImage),
    });
    toast.success("Cleared saved draft");
  }

  const handoverReady =
    receiverName.trim().length >= 2 &&
    contactPhone.trim().length >= 5 &&
    Boolean(proofImage);

  function submitReplace() {
    if (!validateHandover(receiverName, contactPhone, proofImage)) return;
    startTransition(async () => {
      const res = await replaceWithNewAction({
        ticketId: ticket.id,
        newComponentId,
        replacementType,
        returnSignedBy: receiverName.trim(),
        returnContactPhone: contactPhone.trim(),
        returnProofImage: proofImage!,
        repairFee: repairFee.trim() || null,
        restoreParts: showRestoreParts && restoreParts,
        notes: notes.trim() || undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success("New unit given · ticket closed");
      onDone?.(
        buildAdvanceInfo(
          ticket,
          "New unit given · Ticket closed",
          "/service",
          "Go to Overview",
          {
            status: "CLOSED",
            closedAt: new Date(),
            repairFee: repairFee.trim() || null,
            returnSignedBy: receiverName.trim(),
            returnContactPhone: contactPhone.trim(),
          },
        ),
      );
      router.refresh();
    });
  }

  function submitReturnOrScrap(destination: "ORIGINAL_STATION" | "SCRAP") {
    if (
      destination === "ORIGINAL_STATION" &&
      !validateHandover(receiverName, contactPhone, proofImage)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await returnRepairedComponentAction({
        ticketId: ticket.id,
        destination,
        repairFee: repairFee.trim() || null,
        restoreParts: showRestoreParts && restoreParts,
        notes: notes.trim() || undefined,
        ...(destination === "ORIGINAL_STATION"
          ? {
              returnSignedBy: receiverName.trim(),
              returnContactPhone: contactPhone.trim(),
              returnProofImage: proofImage,
            }
          : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success(
        destination === "SCRAP"
          ? `${ticket.ticketNo} marked broken · closed`
          : `${ticket.ticketNo} sent back · closed`,
      );
      onDone?.(
        buildAdvanceInfo(
          ticket,
          destination === "SCRAP"
            ? "Marked broken · Ticket closed"
            : "Sent back as-is · Ticket closed",
          "/service",
          "Go to Overview",
          {
            status: "CLOSED",
            closedAt: new Date(),
            repairFee: repairFee.trim() || null,
            ...(destination === "ORIGINAL_STATION"
              ? {
                  returnSignedBy: receiverName.trim(),
                  returnContactPhone: contactPhone.trim(),
                }
              : {}),
          },
        ),
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
          {(
            [
              { key: "REPLACE", label: "Replace Unit" },
              { key: "RETURN", label: "Send Back As-Is" },
              { key: "SCRAP", label: "Broken (Scrap)" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setMode(tab.key)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === tab.key
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ServiceDraftIndicator
            savedAt={draftSavedAt}
            onClear={handleClearDraft}
            disabled={pending}
          />
          {showRestoreParts && ticket.partUsages.length > 0 ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-slate-700 md:min-h-0 md:gap-1.5 md:text-[11px]">
              <input
                type="checkbox"
                checked={restoreParts}
                onChange={(e) => setRestoreParts(e.target.checked)}
                className="h-5 w-5 rounded accent-slate-900 md:h-3.5 md:w-3.5"
              />
              <span>
                Return {ticket.partUsages.length} used part(s) back to stock
              </span>
            </label>
          ) : null}
        </div>
      </div>

      {mode === "REPLACE" ? (
        <div className="space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-[11px]">
                New Unit ({ticket.componentUnit.item.name})
              </Label>
              <StyledSelect
                value={newComponentId}
                onValueChange={setNewComponentId}
                placeholder="No units in stock"
                options={replacementCandidates.map((c) => ({
                  value: c.id,
                  label: `${c.serialNumber} (${c.location.name})`,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Type</Label>
              <StyledSelect
                value={replacementType}
                onValueChange={setReplacementType}
                options={REPLACEMENT_TYPE_OPTIONS}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Charge / Fee ($)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={repairFee}
                onChange={(e) => setRepairFee(e.target.value)}
                placeholder="0.00"
                className="h-9 bg-white font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Note (Optional)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Old unit broken"
                className="h-9 bg-white text-xs"
              />
            </div>
          </div>

          <HandoverConfirmFields
            receiverName={receiverName}
            onReceiverNameChange={setReceiverName}
            contactPhone={contactPhone}
            onContactPhoneChange={setContactPhone}
            proofImage={proofImage}
            onProofImageChange={setProofImage}
            disabled={pending}
            testId={`service-replace-proof-${ticket.id}`}
          />

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={pending || !newComponentId || !handoverReady}
              onClick={submitReplace}
            >
              {pending ? "Saving..." : "Give New Unit & Close →"}
            </Button>
          </div>
        </div>
      ) : null}

      {mode === "RETURN" ? (
        <div className="space-y-2.5">
          <HandoverConfirmFields
            receiverName={receiverName}
            onReceiverNameChange={setReceiverName}
            contactPhone={contactPhone}
            onContactPhoneChange={setContactPhone}
            proofImage={proofImage}
            onProofImageChange={setProofImage}
            disabled={pending}
            testId={`service-unrepaired-proof-${ticket.id}`}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={pending || !handoverReady}
              onClick={() => submitReturnOrScrap("ORIGINAL_STATION")}
            >
              {pending ? "Saving..." : "Send Back & Close →"}
            </Button>
          </div>
        </div>
      ) : null}

      {mode === "SCRAP" ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[220px] flex-1 space-y-1">
            <Label className="text-[11px]">Reason (Optional)</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Can't repair — mark as broken"
              className="h-8 bg-white text-xs"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-rose-200 bg-white text-xs text-rose-600 hover:bg-rose-50"
            disabled={pending}
            onClick={() => submitReturnOrScrap("SCRAP")}
          >
            {pending ? "Saving..." : "Mark Broken & Close"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function RepairBenchActionPanel({
  ticket,
  bulkSpareParts,
  serializedSpareParts = [],
  replacementCandidates = [],
  allowPartEdit = true,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  bulkSpareParts: BulkSparePartOption[];
  serializedSpareParts?: SerializedSparePartOption[];
  replacementCandidates?: ReplacementCandidateOption[];
  allowPartEdit?: boolean;
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const partOptions = [
    ...serializedSpareParts.map((u) => ({
      value: `unit:${u.id}`,
      label: `${u.item.name} · S/N ${u.serialNumber}`,
    })),
    ...bulkSpareParts.map((b) => ({
      value: `item:${b.id}`,
      label: `${b.name} · ${b.hqQuantity} left`,
    })),
  ];

  const defaultQcNotes = ticket.qcNotes ?? "Tested & passed";
  const defaultRepairFee = ticket.repairFee ?? "";
  const [selectedPartKey, setSelectedPartKey] = useState(
    partOptions[0]?.value ?? "",
  );
  const [partQty, setPartQty] = useState("1");
  const [qcNotes, setQcNotes] = useState(defaultQcNotes);
  const [repairFee, setRepairFee] = useState(defaultRepairFee);
  const [cannotFixOpen, setCannotFixOpen] = useState(false);

  const repairDraftValue = useMemo(
    () => ({ qcNotes, repairFee }),
    [qcNotes, repairFee],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("repair", ticket.id),
    value: repairDraftValue,
    parser: parseRepairDraft,
    onHydrate: (draft) => {
      setQcNotes(draft.qcNotes);
      setRepairFee(draft.repairFee);
    },
  });

  function handleClearDraft() {
    setQcNotes(defaultQcNotes);
    setRepairFee(defaultRepairFee);
    clearDraft({ qcNotes: defaultQcNotes, repairFee: defaultRepairFee });
    toast.success("Cleared saved draft");
  }

  const isSerializedSelection = selectedPartKey.startsWith("unit:");
  const selectedSerialized = isSerializedSelection
    ? serializedSpareParts.find(
        (u) => u.id === selectedPartKey.slice("unit:".length),
      ) ?? null
    : null;
  const selectedBulk = selectedPartKey.startsWith("item:")
    ? bulkSpareParts.find(
        (b) => b.id === selectedPartKey.slice("item:".length),
      ) ?? null
    : null;

  const canAddPart = selectedSerialized
    ? true
    : Boolean(selectedBulk && selectedBulk.hqQuantity >= Number(partQty));

  function handleAddPart(e: FormEvent) {
    e.preventDefault();
    if (!canAddPart) return;
    startTransition(async () => {
      const res = await consumeRepairPartAction(
        selectedSerialized
          ? {
              ticketId: ticket.id,
              itemId: selectedSerialized.itemId,
              componentUnitId: selectedSerialized.id,
              quantity: 1,
            }
          : {
              ticketId: ticket.id,
              itemId: selectedBulk!.id,
              quantity: Number(partQty),
            },
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Part deducted from stock");
      if (selectedSerialized) {
        setSelectedPartKey("");
      }
      setPartQty("1");
      router.refresh();
    });
  }

  function handleRemovePart(partUsageId: string) {
    if (
      !window.confirm(
        "Remove this repair part and restore its quantity back to stock?",
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await removeRepairPartAction({
        ticketId: ticket.id,
        partUsageId,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Part restored to stock");
      router.refresh();
    });
  }

  function handleQc(outcome: "PASS" | "FAIL") {
    startTransition(async () => {
      const res = await passRepairQcAction({
        ticketId: ticket.id,
        outcome,
        qcNotes,
        repairFee: repairFee || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        outcome === "PASS"
          ? `${ticket.ticketNo} fixed & tested · ready in Return`
          : `${ticket.ticketNo} marked for more repair`,
      );
      if (outcome === "PASS") {
        clearDraft();
        onDone?.(
          buildAdvanceInfo(
            ticket,
            "Fixed & tested · Ready in Return",
            `/service/return?ticket=${ticket.id}`,
            "Go to Return",
            {
              qcNotes: qcNotes.trim() || "Tested & passed",
              repairFee: repairFee || ticket.repairFee || null,
              status: "READY_TO_RETURN",
            },
          ),
        );
      }
      router.refresh();
    });
  }

  const partsTotal = ticket.partUsages.reduce(
    (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
    0,
  );

  return (
    <div className="space-y-2.5">
      {/* 1. Parts Used */}
      <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-slate-900">
            1. Parts Used (Optional)
          </span>
          {partsTotal > 0 ? (
            <span className="font-mono text-slate-600 tabular-nums">
              Parts: {formatCurrency(partsTotal)}
            </span>
          ) : null}
        </div>

        <form
          onSubmit={handleAddPart}
          className="flex flex-wrap items-end gap-2"
        >
          <div className="min-w-[200px] flex-1 space-y-1">
            <Label className="text-[11px]">Part from Stock</Label>
            <StyledSelect
              value={selectedPartKey}
              onValueChange={(nextKey) => {
                setSelectedPartKey(nextKey);
                if (nextKey.startsWith("unit:")) setPartQty("1");
              }}
              placeholder="Select spare part..."
              options={partOptions}
            />
          </div>
          <div className="w-16 space-y-1">
            <Label className="text-[11px]">Qty</Label>
            <Input
              type="number"
              min={1}
              max={
                selectedSerialized
                  ? 1
                  : Math.max(1, selectedBulk?.hqQuantity ?? 1)
              }
              disabled={isSerializedSelection}
              value={isSerializedSelection ? "1" : partQty}
              onChange={(e) => setPartQty(e.target.value)}
              className="h-9 font-mono text-xs"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-9 bg-white text-xs"
            disabled={pending || !canAddPart}
          >
            + Add Part
          </Button>
        </form>

        {ticket.partUsages.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2">
            {ticket.partUsages.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-800"
              >
                <span className="font-medium">{p.item.name}</span>
                <span className="font-mono text-[10.5px] text-slate-500">
                  {p.componentUnit
                    ? `S/N ${p.componentUnit.serialNumber}`
                    : `× ${p.quantity}`}
                </span>
                {p.unitCost ? (
                  <span className="text-slate-500 tabular-nums">
                    {formatCurrency(p.unitCost)}
                  </span>
                ) : null}
                {allowPartEdit ? (
                  <button
                    type="button"
                    disabled={pending}
                    title="Put back in stock"
                    aria-label={`Remove ${p.item.name}`}
                    onClick={() => handleRemovePart(p.id)}
                    className="text-slate-400 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 2. Test & Result */}
      <div className="space-y-2 rounded-xl border border-slate-200/80 bg-white p-2.5">
        <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
          <div className="space-y-1">
            <Label className="text-[11px]">2. Test Note &amp; Result</Label>
            <Input
              value={qcNotes}
              onChange={(e) => setQcNotes(e.target.value)}
              placeholder="What did you test? (e.g. Turned on, ports work)"
              className="h-8 bg-white text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px]">Charge / Fee ($)</Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={repairFee}
              onChange={(e) => setRepairFee(e.target.value)}
              placeholder="0.00"
              className="h-8 bg-white font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCannotFixOpen((prev) => !prev)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                cannotFixOpen
                  ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              {cannotFixOpen ? "Close Options ▴" : "Can't Fix? ▾"}
            </button>
            <ServiceDraftIndicator
              savedAt={draftSavedAt}
              onClear={handleClearDraft}
              disabled={pending}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 border-amber-200 text-xs text-amber-800 hover:bg-amber-50"
              disabled={pending}
              onClick={() => handleQc("FAIL")}
            >
              Needs More Fix
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              disabled={pending}
              onClick={() => handleQc("PASS")}
            >
              Fixed — Ready to Return →
            </Button>
          </div>
        </div>

        {cannotFixOpen ? (
          <div className="border-t border-slate-200/80 pt-2.5">
            <UnrepairableOutcomeFields
              ticket={ticket}
              replacementCandidates={replacementCandidates}
              pending={pending}
              startTransition={startTransition}
              showRestoreParts
              onDone={onDone}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ReplaceTicketActionPanel({
  ticket,
  replacementCandidates,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  replacementCandidates: ReplacementCandidateOption[];
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const warranty = formatWarrantySummary(
    ticket.componentUnit.warrantyEnd
      ? new Date(ticket.componentUnit.warrantyEnd)
      : null,
  );

  const defaultNewComponentId = replacementCandidates[0]?.id ?? "";
  const defaultReplacementType =
    warranty.valid && ticket.decision !== "OUT_OF_WARRANTY"
      ? "FIRST_YEAR_WARRANTY"
      : "PAID";
  const defaultRepairFee = ticket.repairFee ?? "";
  const defaultReceiverName =
    ticket.returnSignedBy ??
    ticket.school?.focalPerson ??
    ticket.recipientName ??
    "";
  const defaultContactPhone =
    ticket.returnContactPhone ??
    ticket.recipientPhone ??
    ticket.school?.phone ??
    "";
  const defaultProofImage = ticket.returnProofImage ?? null;

  const [newComponentId, setNewComponentId] = useState(defaultNewComponentId);
  const [replacementType, setReplacementType] = useState(defaultReplacementType);
  const [repairFee, setRepairFee] = useState(defaultRepairFee);
  const [notes, setNotes] = useState("");
  const [receiverName, setReceiverName] = useState(defaultReceiverName);
  const [contactPhone, setContactPhone] = useState(defaultContactPhone);
  const [proofImage, setProofImage] = useState<string | null>(defaultProofImage);

  const replaceDraftValue = useMemo(
    () => ({
      newComponentId,
      replacementType,
      repairFee,
      notes,
      receiverName,
      contactPhone,
      proofImage: sanitizeDraftImage(proofImage),
    }),
    [
      newComponentId,
      replacementType,
      repairFee,
      notes,
      receiverName,
      contactPhone,
      proofImage,
    ],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("replace", ticket.id),
    value: replaceDraftValue,
    parser: parseReplaceDraft,
    onHydrate: (draft) => {
      if (
        draft.newComponentId &&
        replacementCandidates.some((c) => c.id === draft.newComponentId)
      ) {
        setNewComponentId(draft.newComponentId);
      }
      if (draft.replacementType) setReplacementType(draft.replacementType);
      setRepairFee(draft.repairFee);
      setNotes(draft.notes);
      setReceiverName(draft.receiverName);
      setContactPhone(draft.contactPhone);
      if (draft.proofImage) setProofImage(draft.proofImage);
    },
  });

  function handleClearDraft() {
    setNewComponentId(defaultNewComponentId);
    setReplacementType(defaultReplacementType);
    setRepairFee(defaultRepairFee);
    setNotes("");
    setReceiverName(defaultReceiverName);
    setContactPhone(defaultContactPhone);
    setProofImage(defaultProofImage);
    clearDraft({
      newComponentId: defaultNewComponentId,
      replacementType: defaultReplacementType,
      repairFee: defaultRepairFee,
      notes: "",
      receiverName: defaultReceiverName,
      contactPhone: defaultContactPhone,
      proofImage: sanitizeDraftImage(defaultProofImage),
    });
    toast.success("Cleared saved draft");
  }

  const handoverReady =
    receiverName.trim().length >= 2 &&
    contactPhone.trim().length >= 5 &&
    Boolean(proofImage);

  function handleReplace(e: FormEvent) {
    e.preventDefault();
    if (!validateHandover(receiverName, contactPhone, proofImage)) return;
    startTransition(async () => {
      const res = await replaceWithNewAction({
        ticketId: ticket.id,
        newComponentId,
        replacementType,
        returnSignedBy: receiverName.trim(),
        returnContactPhone: contactPhone.trim(),
        returnProofImage: proofImage!,
        repairFee: repairFee.trim() || null,
        notes,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success("New unit given · ticket closed");
      onDone?.(
        buildAdvanceInfo(
          ticket,
          "New unit given · Ticket closed",
          "/service",
          "Go to Overview",
          {
            status: "CLOSED",
            closedAt: new Date(),
            repairFee: repairFee.trim() || null,
            returnSignedBy: receiverName.trim(),
            returnContactPhone: contactPhone.trim(),
          },
        ),
      );
      router.refresh();
    });
  }

  function handlePaidRepair() {
    startTransition(async () => {
      const res = await startOutOfWarrantyRepairAction({
        ticketId: ticket.id,
        repairFee: repairFee || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success("Switched to Repair Bench");
      router.refresh();
    });
  }

  function handleQuickReturn(destination: "ORIGINAL_STATION" | "SCRAP") {
    if (
      destination === "ORIGINAL_STATION" &&
      !validateHandover(receiverName, contactPhone, proofImage)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await returnRepairedComponentAction({
        ticketId: ticket.id,
        destination,
        repairFee: repairFee.trim() || null,
        ...(destination === "ORIGINAL_STATION"
          ? {
              returnSignedBy: receiverName.trim(),
              returnContactPhone: contactPhone.trim(),
              returnProofImage: proofImage,
            }
          : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      clearDraft();
      toast.success(`${ticket.ticketNo} closed`);
      onDone?.(
        buildAdvanceInfo(
          ticket,
          destination === "SCRAP"
            ? "Marked broken · Ticket closed"
            : "Sent back as-is · Ticket closed",
          "/service",
          "Go to Overview",
          {
            status: "CLOSED",
            closedAt: new Date(),
            repairFee: repairFee.trim() || null,
          },
        ),
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleReplace} className="space-y-3">
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11.5px] font-semibold text-slate-900">
              1. Pick New Unit from Stock
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-[11px]">
                New Unit ({ticket.componentUnit.item.name})
              </Label>
              <StyledSelect
                value={newComponentId}
                onValueChange={setNewComponentId}
                placeholder="No units in stock"
                options={replacementCandidates.map((c) => ({
                  value: c.id,
                  label: `${c.serialNumber} (${c.location.name})`,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Type</Label>
              <StyledSelect
                value={replacementType}
                onValueChange={setReplacementType}
                options={REPLACEMENT_TYPE_OPTIONS}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Charge / Fee ($)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={repairFee}
                onChange={(e) => setRepairFee(e.target.value)}
                placeholder="0.00"
                className="h-9 bg-white font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Note (Optional)</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Old unit broken"
                className="h-9 bg-white text-xs"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <HandoverConfirmFields
            receiverName={receiverName}
            onReceiverNameChange={setReceiverName}
            contactPhone={contactPhone}
            onContactPhoneChange={setContactPhone}
            proofImage={proofImage}
            onProofImageChange={setProofImage}
            disabled={pending}
            testId={`service-replace-proof-${ticket.id}`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ServiceDraftIndicator
                savedAt={draftSavedAt}
                onClear={handleClearDraft}
                disabled={pending}
              />
              {!draftSavedAt ? (
                <span className="text-[11px] text-slate-400">
                  Fill receiver info and upload photo to finish
                </span>
              ) : null}
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-10 w-full rounded-xl px-4 text-[13px] font-semibold sm:h-8 sm:w-auto sm:rounded-lg sm:text-xs sm:font-medium"
              disabled={pending || !newComponentId || !handoverReady}
            >
              {pending ? "Saving..." : "Give New Unit & Close →"}
            </Button>
          </div>
        </div>
      </form>

      {ticket.decision === "OUT_OF_WARRANTY" ? (
        <div className="space-y-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold text-slate-800">
              Or Choose Another Option
            </span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-28 space-y-1">
              <Label className="text-[11px]">Repair Fee ($)</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={repairFee}
                onChange={(e) => setRepairFee(e.target.value)}
                placeholder="0.00"
                className="h-8 bg-white font-mono text-xs"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 bg-white text-xs"
              disabled={pending}
              onClick={handlePaidRepair}
            >
              Switch to Paid Repair
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 bg-white text-xs"
              disabled={pending}
              onClick={() => handleQuickReturn("ORIGINAL_STATION")}
            >
              Send Back As-Is
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 border-rose-200 bg-white text-xs text-rose-600 hover:bg-rose-50"
              disabled={pending}
              onClick={() => handleQuickReturn("SCRAP")}
            >
              Mark Broken &amp; Close
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ReturnTicketActionPanel({
  ticket,
  onDone,
}: {
  ticket: ServiceTicketDetailData;
  onDone?: (advance?: ServiceStepAdvanceInfo) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const holderName = getTicketHolderLabel(ticket);
  const defaultRepairFee = ticket.repairFee ?? "";
  const defaultReceiverName =
    ticket.returnSignedBy ??
    ticket.school?.focalPerson ??
    ticket.recipientName ??
    "";
  const defaultContactPhone =
    ticket.returnContactPhone ??
    ticket.recipientPhone ??
    ticket.school?.phone ??
    "";
  const defaultProofImage = ticket.returnProofImage ?? null;

  const [repairFee, setRepairFee] = useState(defaultRepairFee);
  const [receiverName, setReceiverName] = useState(defaultReceiverName);
  const [contactPhone, setContactPhone] = useState(defaultContactPhone);
  const [proofImage, setProofImage] = useState<string | null>(defaultProofImage);

  const returnDraftValue = useMemo(
    () => ({
      repairFee,
      receiverName,
      contactPhone,
      proofImage: sanitizeDraftImage(proofImage),
    }),
    [repairFee, receiverName, contactPhone, proofImage],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: getServiceStepDraftKey("return", ticket.id),
    value: returnDraftValue,
    parser: parseReturnDraft,
    onHydrate: (draft) => {
      setRepairFee(draft.repairFee);
      setReceiverName(draft.receiverName);
      setContactPhone(draft.contactPhone);
      if (draft.proofImage) setProofImage(draft.proofImage);
    },
  });

  function handleClearDraft() {
    setRepairFee(defaultRepairFee);
    setReceiverName(defaultReceiverName);
    setContactPhone(defaultContactPhone);
    setProofImage(defaultProofImage);
    clearDraft({
      repairFee: defaultRepairFee,
      receiverName: defaultReceiverName,
      contactPhone: defaultContactPhone,
      proofImage: sanitizeDraftImage(defaultProofImage),
    });
    toast.success("Cleared saved draft");
  }

  const handoverReady =
    receiverName.trim().length >= 2 &&
    contactPhone.trim().length >= 5 &&
    Boolean(proofImage);

  function handleReturn(
    destination: "ORIGINAL_STATION" | "REFURBISHED_STOCK" | "SCRAP",
  ) {
    if (
      destination === "ORIGINAL_STATION" &&
      !validateHandover(receiverName, contactPhone, proofImage)
    ) {
      return;
    }
    startTransition(async () => {
      const res = await returnRepairedComponentAction({
        ticketId: ticket.id,
        destination,
        repairFee: repairFee.trim() || null,
        ...(destination === "ORIGINAL_STATION"
          ? {
              returnSignedBy: receiverName.trim(),
              returnContactPhone: contactPhone.trim(),
              returnProofImage: proofImage,
            }
          : {}),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const summaryText =
        destination === "ORIGINAL_STATION"
          ? "Returned to owner · Ticket closed"
          : destination === "REFURBISHED_STOCK"
            ? "Kept in office stock · Ticket closed"
            : "Marked broken · Ticket closed";
      clearDraft();
      toast.success(`${ticket.ticketNo} closed`);
      onDone?.(
        buildAdvanceInfo(ticket, summaryText, "/service", "Go to Overview", {
          status: "CLOSED",
          closedAt: new Date(),
          repairFee: repairFee.trim() || null,
          ...(destination === "ORIGINAL_STATION"
            ? {
                returnSignedBy: receiverName.trim(),
                returnContactPhone: contactPhone.trim(),
              }
            : {}),
        }),
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <HandoverConfirmFields
          receiverName={receiverName}
          onReceiverNameChange={setReceiverName}
          contactPhone={contactPhone}
          onContactPhoneChange={setContactPhone}
          proofImage={proofImage}
          onProofImageChange={setProofImage}
          disabled={pending}
          testId={`service-return-proof-${ticket.id}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Label
              htmlFor={`return-fee-${ticket.id}`}
              className="text-[11px] text-slate-600"
            >
              Charge / Fee ($)
            </Label>
            <Input
              id={`return-fee-${ticket.id}`}
              type="number"
              step="0.01"
              min="0"
              value={repairFee}
              onChange={(e) => setRepairFee(e.target.value)}
              placeholder="0.00"
              className="h-8 w-24 bg-white font-mono text-xs"
            />
            <ServiceDraftIndicator
              savedAt={draftSavedAt}
              onClear={handleClearDraft}
              disabled={pending}
            />
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            disabled={pending || !handoverReady}
            onClick={() => handleReturn("ORIGINAL_STATION")}
          >
            Return to {holderName}
            {ticket.station ? ` (${ticket.station.stationCode})` : ""} &amp;
            Close →
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
        <span className="text-[11px] text-slate-500">
          Or keep at office (no photo needed)
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 bg-white text-[11px]"
            disabled={pending}
            onClick={() => handleReturn("REFURBISHED_STOCK")}
          >
            Keep in Stock (Refurbished)
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 border-rose-200 bg-white text-[11px] text-rose-600 hover:bg-rose-50"
            disabled={pending}
            onClick={() => handleReturn("SCRAP")}
          >
            Mark Broken (Scrap)
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ServiceSlipDialog({
  ticket,
  open,
  onOpenChange,
}: {
  ticket: ServiceTicketDetailData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!ticket) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileFullScreen className="overflow-y-auto sm:max-h-[92vh] sm:max-w-[720px]">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-8">
          <DialogTitle className="text-sm font-semibold">
            Service Slip · {ticket.ticketNo}
          </DialogTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => triggerServiceNotePrint()}
          >
            <Printer className="h-3.5 w-3.5" />
            Print (2-Copy)
          </Button>
        </DialogHeader>
        <div className="overflow-hidden rounded-lg border">
          <ServiceNoteSheet data={ticket} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CancelTicketDialog({
  ticket,
  open,
  onOpenChange,
}: {
  ticket: ServiceTicketDetailData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  if (!ticket) return null;
  const holderName = getTicketHolderLabel(ticket);
  const trimmedReason = reason.trim();
  const canCancel = trimmedReason.length >= 5 && confirmed;

  function handleCancel(e: FormEvent) {
    e.preventDefault();
    if (!ticket) return;
    if (trimmedReason.length < 5) {
      toast.error("Enter a cancellation reason (min 5 characters)");
      return;
    }
    if (!confirmed) {
      toast.error("Confirm cancellation before proceeding");
      return;
    }
    startTransition(async () => {
      const res = await cancelServiceTicketAction({
        ticketId: ticket.id,
        reason: trimmedReason,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Cancelled ${ticket.ticketNo}`);
      setReason("");
      setConfirmed(false);
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            Cancel Ticket · {ticket.ticketNo}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleCancel} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Restores{" "}
            <strong className="font-mono">
              {ticket.componentUnit.serialNumber}
            </strong>{" "}
            to <strong>{holderName}</strong> and returns consumed parts to
            stock.
          </p>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Reason *</Label>
              <span className="font-mono text-[10.5px] text-slate-400">
                {trimmedReason.length}/5 min
              </span>
            </div>
            <Input
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this ticket is being cancelled..."
              className="h-9 text-xs"
            />
          </div>
          <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-rose-200/80 bg-rose-50/50 p-3 text-xs text-rose-900 md:min-h-0 md:gap-2 md:p-2.5 md:text-[11.5px]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-rose-600 md:h-3.5 md:w-3.5"
            />
            <span>
              I confirm cancelling {ticket.ticketNo} and returning this unit to{" "}
              {holderName}.
            </span>
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={() => onOpenChange(false)}
            >
              Keep Open
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              className="h-9 px-4 text-xs"
              disabled={pending || !canCancel}
            >
              {pending ? "Cancelling..." : "Cancel Ticket"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
