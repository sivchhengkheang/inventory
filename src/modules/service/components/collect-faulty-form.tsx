"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  Printer,
  RotateCcw,
  Search,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { CodePill, PageHeader } from "@/components/shared/page-palette";
import { ProofPhotoUploadField } from "@/components/shared/proof-photo-field";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning";
import { useServiceStepDraft } from "@/hooks/use-service-step-draft";
import { formatCategoryLabel } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import { ALLOCATION_TYPES } from "@/modules/deployments/allocation-types";
import { ServiceSlipDialog } from "@/modules/service/components/service-step-actions";
import {
  parseReceiveDraft,
  sanitizeDraftImage,
  SERVICE_RECEIVE_DRAFT_KEY,
} from "@/modules/service/service-draft";
import { collectFaultyAction } from "@/modules/service/service.actions";
import {
  ISSUE_CATEGORIES,
  type ServiceTicketDetailData,
  type TechnicianOption,
} from "@/modules/service/service-workflow";

interface DeployedOption {
  id: string;
  itemId: string;
  serialNumber: string;
  warrantyEnd: Date | string | null;
  item: {
    name: string;
    category: string;
    categoryLabel: string | null;
  };
  location: {
    name: string;
    school: {
      id: string;
      name: string;
      focalPerson: string | null;
      phone: string | null;
    } | null;
  };
  station: { stationCode: string } | null;
  funder: { name: string; phone: string | null } | null;
  deployment: {
    allocationType: string;
    deploymentNo: string;
    recipientName: string | null;
    recipientPhone: string | null;
  } | null;
}

interface NonDeployedLookup {
  id: string;
  serialNumber: string;
  status: string;
  warrantyEnd: Date | string | null;
  item: {
    name: string;
    category: string;
    categoryLabel: string | null;
  };
  location: { name: string };
}

function getHolderLabel(c: DeployedOption): string {
  return (
    c.location.school?.name ??
    c.deployment?.recipientName ??
    c.funder?.name ??
    c.location.name
  );
}

function getContactLabel(c: DeployedOption): string {
  const name =
    c.location.school?.focalPerson ??
    c.deployment?.recipientName ??
    c.funder?.name;
  const phone =
    c.deployment?.recipientPhone ?? c.location.school?.phone ?? c.funder?.phone;
  return [name, phone].filter(Boolean).join(" · ") || "—";
}

function getCategoryLabelText(item: {
  category: string;
  categoryLabel: string | null;
}) {
  return item.categoryLabel?.trim() || formatCategoryLabel(item.category);
}

function getAllocationLabel(type?: string | null) {
  if (!type) return "";
  return ALLOCATION_TYPES.find((t) => t.value === type)?.label ?? type;
}

const FAULT_TYPE_OPTIONS = ISSUE_CATEGORIES.map((c) => ({
  value: c,
  label: c,
}));

function getTodayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CollectFaultyForm({
  components,
  otherUnits = [],
  currentStaff = null,
  initialComponentId,
}: {
  components: DeployedOption[];
  otherUnits?: NonDeployedLookup[];
  technicians?: TechnicianOption[];
  currentStaff?: { id: string; name: string; role: string } | null;
  initialComponentId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lookupRef = useRef<HTMLDivElement>(null);

  const initialComponent = initialComponentId
    ? components.find((c) => c.id === initialComponentId)
    : undefined;

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [componentUnitId, setComponentUnitId] = useState(
    initialComponent?.id ?? "",
  );
  const [collectedAt, setCollectedAt] = useState(getTodayDateInputValue);
  const [issueCategory, setIssueCategory] = useState("");
  const [reportedIssue, setReportedIssue] = useState("");
  const [intakePhoto, setIntakePhoto] = useState<string | null>(null);

  const [createdBanner, setCreatedBanner] = useState<{
    id: string;
    ticketNo: string;
    serialNumber: string;
    holder: string;
    slipData: ServiceTicketDetailData;
  } | null>(null);
  const [slipOpen, setSlipOpen] = useState(false);

  const receiveDraftValue = useMemo(
    () => ({
      componentUnitId,
      collectedAt,
      issueCategory,
      reportedIssue,
      intakePhoto: sanitizeDraftImage(intakePhoto),
    }),
    [componentUnitId, collectedAt, issueCategory, reportedIssue, intakePhoto],
  );
  const { draftSavedAt, clearDraft } = useServiceStepDraft({
    storageKey: SERVICE_RECEIVE_DRAFT_KEY,
    value: receiveDraftValue,
    parser: parseReceiveDraft,
    disabled: Boolean(createdBanner),
    onHydrate: (draft) => {
      if (
        !initialComponentId &&
        draft.componentUnitId &&
        components.some((c) => c.id === draft.componentUnitId)
      ) {
        setComponentUnitId(draft.componentUnitId);
      }
      if (draft.collectedAt) setCollectedAt(draft.collectedAt);
      if (draft.issueCategory) setIssueCategory(draft.issueCategory);
      if (draft.reportedIssue) setReportedIssue(draft.reportedIssue);
      if (draft.intakePhoto) setIntakePhoto(draft.intakePhoto);
    },
  });

  function handleClearReceiveDraft() {
    const resetDate = getTodayDateInputValue();
    setComponentUnitId(initialComponent?.id ?? "");
    setCollectedAt(resetDate);
    setIssueCategory("");
    setReportedIssue("");
    setIntakePhoto(null);
    setSearchQuery("");
    setDropdownOpen(false);
    clearDraft({
      componentUnitId: initialComponent?.id ?? "",
      collectedAt: resetDate,
      issueCategory: "",
      reportedIssue: "",
      intakePhoto: null,
    });
    toast.success("Cleared saved draft");
  }

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (lookupRef.current && !lookupRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const filteredComponents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return components;
    return components.filter((c) => {
      const holder = getHolderLabel(c).toLowerCase();
      const contact = getContactLabel(c).toLowerCase();
      return (
        c.serialNumber.toLowerCase().includes(q) ||
        c.item.name.toLowerCase().includes(q) ||
        holder.includes(q) ||
        contact.includes(q) ||
        (c.station?.stationCode ?? "").toLowerCase().includes(q) ||
        (c.deployment?.deploymentNo ?? "").toLowerCase().includes(q)
      );
    });
  }, [components, searchQuery]);

  const nonDeployedMatch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || filteredComponents.length > 0) return null;
    return (
      otherUnits.find((u) => u.serialNumber.toLowerCase().includes(q)) ?? null
    );
  }, [searchQuery, filteredComponents.length, otherUnits]);

  const selected = useMemo(
    () => components.find((c) => c.id === componentUnitId) ?? null,
    [components, componentUnitId],
  );

  const selectedWarranty = selected
    ? formatWarrantySummary(
        selected.warrantyEnd ? new Date(selected.warrantyEnd) : null,
      )
    : null;

  const issueTrimmed = reportedIssue.trim();
  const formReady =
    Boolean(selected?.id) &&
    Boolean(collectedAt) &&
    Boolean(issueCategory) &&
    issueTrimmed.length >= 10;

  useUnsavedChangesWarning(
    Boolean(
      componentUnitId &&
        (issueCategory || issueTrimmed.length > 0 || intakePhoto),
    ),
  );

  function handleSelectUnit(unitId: string) {
    setComponentUnitId(unitId);
    setSearchQuery("");
    setDropdownOpen(false);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (!collectedAt) {
      toast.error("Select a receive date");
      return;
    }
    if (!issueCategory) {
      toast.error("Select a fault type");
      return;
    }
    if (issueTrimmed.length < 10) {
      toast.error("Enter at least 10 characters");
      return;
    }
    const unitSnapshot = selected;
    const categorySnapshot = issueCategory as (typeof ISSUE_CATEGORIES)[number];
    const dateSnapshot = collectedAt;
    const staffSnapshot = currentStaff
      ? { id: currentStaff.id, name: currentStaff.name }
      : null;

    startTransition(async () => {
      const res = await collectFaultyAction({
        componentUnitId: unitSnapshot.id,
        issueCategory: categorySnapshot,
        reportedIssue: issueTrimmed,
        collectedAt: dateSnapshot,
        intakePhoto,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      const holder = getHolderLabel(unitSnapshot);
      const collectedDate =
        dateSnapshot === getTodayDateInputValue()
          ? new Date()
          : new Date(`${dateSnapshot}T12:00:00`);
      const slipData: ServiceTicketDetailData = {
        id: res.data.id,
        ticketNo: res.data.ticketNo,
        status: "COLLECTED",
        decision: "PENDING",
        reportedIssue: `[${categorySnapshot}] ${issueTrimmed}`,
        intakePhoto,
        collectedAt: collectedDate,
        recipientName: holder,
        recipientPhone:
          unitSnapshot.deployment?.recipientPhone ??
          unitSnapshot.location.school?.phone ??
          unitSnapshot.funder?.phone ??
          null,
        warrantyEligible: formatWarrantySummary(
          unitSnapshot.warrantyEnd ? new Date(unitSnapshot.warrantyEnd) : null,
        ).valid,
        inspectionNotes: null,
        schoolNotifiedAt: null,
        schoolNotificationNote: null,
        repairFee: null,
        qcPassedAt: null,
        qcNotes: null,
        cancelledAt: null,
        cancelReason: null,
        closedAt: null,
        technicianId: staffSnapshot?.id ?? null,
        school: unitSnapshot.location.school
          ? {
              id: unitSnapshot.location.school.id,
              name: unitSnapshot.location.school.name,
              focalPerson: unitSnapshot.location.school.focalPerson,
              phone: unitSnapshot.location.school.phone,
            }
          : null,
        station: unitSnapshot.station
          ? {
              id: unitSnapshot.station.stationCode,
              stationCode: unitSnapshot.station.stationCode,
            }
          : null,
        originLocation: { id: "origin", name: unitSnapshot.location.name },
        componentUnit: {
          id: unitSnapshot.id,
          itemId: unitSnapshot.itemId,
          serialNumber: unitSnapshot.serialNumber,
          status: "INSPECTING",
          warrantyStart: null,
          warrantyEnd: unitSnapshot.warrantyEnd,
          item: {
            name: unitSnapshot.item.name,
          },
          funder: unitSnapshot.funder,
          deployment: unitSnapshot.deployment
            ? {
                id: unitSnapshot.deployment.deploymentNo,
                deploymentNo: unitSnapshot.deployment.deploymentNo,
                allocationType: unitSnapshot.deployment.allocationType,
                recipientName: unitSnapshot.deployment.recipientName,
                recipientPhone: unitSnapshot.deployment.recipientPhone,
              }
            : null,
        },
        technician: staffSnapshot,
        partUsages: [],
        replacement: null,
      };

      setCreatedBanner({
        id: res.data.id,
        ticketNo: res.data.ticketNo,
        serialNumber: unitSnapshot.serialNumber,
        holder,
        slipData,
      });
      const resetDate = getTodayDateInputValue();
      setComponentUnitId("");
      setCollectedAt(resetDate);
      setIssueCategory("");
      setReportedIssue("");
      setIntakePhoto(null);
      setSearchQuery("");
      setDropdownOpen(false);
      clearDraft({
        componentUnitId: "",
        collectedAt: resetDate,
        issueCategory: "",
        reportedIssue: "",
        intakePhoto: null,
      });
      toast.success(`Ticket ${res.data.ticketNo} created · queued for Inspect`);
      router.refresh();
    });
  }

  if (components.length === 0 && !createdBanner) {
    return (
      <div className="space-y-4">
        <PageHeader title="Receive" backHref="/service" mobileBackOnly />
        <EmptyState
          icon={Wrench}
          title="No deployed units in service range"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/service"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Service Overview
              </Link>
              <Link
                href="/deployments"
                className={buttonVariants({ size: "sm" })}
              >
                Go to Deployments
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Receive"
        backHref="/service"
        mobileBackOnly
        badge={
          draftSavedAt ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
              <BookmarkCheck className="h-3 w-3" />
              Saved
            </span>
          ) : null
        }
        actions={
          draftSavedAt ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 rounded-lg px-2 text-xs text-slate-500 hover:text-rose-600"
              onClick={handleClearReceiveDraft}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Draft
            </Button>
          ) : undefined
        }
      />

      {createdBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs text-emerald-950">
          <div className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong className="font-mono">{createdBanner.ticketNo}</strong>{" "}
              saved ({createdBanner.serialNumber} · {createdBanner.holder}) ·
              Waiting in Inspect
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 bg-white px-2.5 text-[11px]"
              onClick={() => setSlipOpen(true)}
            >
              <Printer className="h-3 w-3" />
              Print Slip
            </Button>
            <Link
              href={`/service/inspect?ticket=${createdBanner.id}`}
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-7 px-2.5 text-[11px]",
              )}
            >
              Go to Inspect
              <ArrowRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              aria-label="Dismiss banner"
              onClick={() => setCreatedBanner(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid items-start gap-3.5 lg:grid-cols-[290px_1fr]">
        {/* Left panel: Search combobox + pinned current selection */}
        <div
          ref={lookupRef}
          className="relative rounded-xl border border-slate-200/85 bg-white p-2.5"
        >
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onFocus={() => setDropdownOpen(true)}
              onClick={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder="Search S/N or school..."
              className="h-8 bg-white pl-8 pr-11 font-mono text-xs"
            />
            <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-0.5">
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("");
                    setDropdownOpen(true);
                  }}
                  className="rounded p-0.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                aria-label={
                  dropdownOpen ? "Close serial list" : "Open serial list"
                }
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="rounded p-0.5 text-slate-400 hover:text-slate-700"
              >
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 transition-transform duration-150",
                    dropdownOpen && "rotate-180",
                  )}
                />
              </button>
            </div>

            {dropdownOpen ? (
              <div className="absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/90 px-2.5 py-1 text-[10.5px] text-slate-500">
                  <span>
                    {searchQuery.trim()
                      ? `${filteredComponents.length} matching`
                      : `${components.length} deployed`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="font-medium text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>

                {filteredComponents.length === 0 ? (
                  <div className="space-y-1.5 px-3 py-4 text-center text-xs">
                    {nonDeployedMatch ? (
                      <p className="text-[11px] text-slate-700">
                        <span className="font-mono font-semibold">
                          {nonDeployedMatch.serialNumber}
                        </span>{" "}
                        is <StatusBadge value={nonDeployedMatch.status} /> at{" "}
                        {nonDeployedMatch.location.name}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        No matching deployed units.
                      </p>
                    )}
                    <Link
                      href="/deployments"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
                    >
                      Check Deployments
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ) : (
                  <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
                    {filteredComponents.map((c) => {
                      const active = c.id === componentUnitId;
                      const holder = getHolderLabel(c);
                      const w = formatWarrantySummary(
                        c.warrantyEnd ? new Date(c.warrantyEnd) : null,
                      );
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectUnit(c.id)}
                          className={cn(
                            "block w-full px-2.5 py-1.5 text-left transition-colors",
                            active
                              ? "ui-nav-active bg-sky-50/80"
                              : "hover:bg-slate-50",
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate font-mono text-[11px] font-semibold text-slate-900">
                              {c.serialNumber}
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
                          <div className="mt-0.5 flex items-center justify-between gap-1.5 text-[10.5px] text-slate-500">
                            <span className="truncate">
                              {c.item.name} · {holder}
                            </span>
                            {c.deployment ? (
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-px text-[9.5px] font-medium text-slate-600">
                                {getAllocationLabel(
                                  c.deployment.allocationType,
                                )}
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="mt-2">
            {selected ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50/55 px-2.5 py-1.5 text-xs">
                <span className="truncate font-mono text-[11px] font-semibold text-slate-900">
                  {selected.serialNumber}
                </span>
                <button
                  type="button"
                  aria-label="Remove selected unit"
                  onClick={() => setComponentUnitId("")}
                  className="rounded p-0.5 text-slate-400 hover:bg-white/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <p className="px-2 py-4 text-center text-[11px] text-slate-500">
                Click search above to pick a unit ({components.length} deployed)
              </p>
            )}
          </div>
        </div>

        {/* Right workspace */}
        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-xl border border-slate-200/85 bg-white"
        >
          {selected ? (
            <>
              <div className="space-y-1.5 border-b border-slate-100 bg-slate-50/75 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CodePill
                      href={`/inventory/units/${encodeURIComponent(selected.serialNumber)}`}
                      className="px-2 py-0.5 text-[11px] font-semibold"
                    >
                      {selected.serialNumber}
                    </CodePill>
                    <span className="font-semibold text-slate-900">
                      {selected.item.name}
                    </span>
                    <StatusBadge
                      value={selected.item.category}
                      label={getCategoryLabelText(selected.item)}
                      tone="gray"
                    />
                    {selected.deployment ? (
                      <StatusBadge value={selected.deployment.allocationType} />
                    ) : null}
                  </div>
                  {selectedWarranty ? (
                    <StatusBadge
                      value={selectedWarranty.valid ? "VALID" : "EXPIRED"}
                      label={selectedWarranty.label}
                      tone={selectedWarranty.valid ? "green" : "red"}
                    />
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-slate-600">
                  <span>
                    <span className="text-slate-400">Owner:</span>{" "}
                    <strong className="font-medium text-slate-800">
                      {getHolderLabel(selected)}
                    </strong>
                    {selected.station
                      ? ` (${selected.station.stationCode})`
                      : ""}
                  </span>
                  <span>
                    <span className="text-slate-400">Contact:</span>{" "}
                    {getContactLabel(selected)}
                  </span>
                  {selected.deployment ? (
                    <span className="font-mono">
                      <span className="font-sans text-slate-400">Order:</span>{" "}
                      {selected.deployment.deploymentNo}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3 p-4 text-xs">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="receive-date-input" className="text-[11px]">
                      Receive Date *
                    </Label>
                    <Input
                      id="receive-date-input"
                      type="date"
                      required
                      value={collectedAt}
                      onChange={(e) => setCollectedAt(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px]">Problem Type *</Label>
                    <StyledSelect
                      value={issueCategory}
                      onValueChange={setIssueCategory}
                      placeholder="Select problem..."
                      options={FAULT_TYPE_OPTIONS}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px]">Staff (Auto)</Label>
                    <div
                      className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 text-xs text-slate-700"
                      title="Recorded automatically from your signed-in account"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                      <span className="truncate font-medium text-slate-900">
                        {currentStaff?.name ?? "Signed-in staff"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px]">What is wrong? *</Label>
                    <span
                      className={cn(
                        "font-mono text-[10px]",
                        issueTrimmed.length >= 10
                          ? "text-emerald-700"
                          : "text-slate-400",
                      )}
                    >
                      {issueTrimmed.length}/10 min
                    </span>
                  </div>
                  <Textarea
                    required
                    minLength={10}
                    rows={2}
                    value={reportedIssue}
                    onChange={(e) => setReportedIssue(e.target.value)}
                    placeholder="Describe the problem, screen/port issue, or damage..."
                    className="min-h-[70px] text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">Photo</span>
                    <ProofPhotoUploadField
                      value={intakePhoto}
                      onChange={setIntakePhoto}
                      disabled={pending}
                      folder="service-intake"
                      testId="service-intake-photo-input"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href="/service"
                      className={cn(
                        buttonVariants({ variant: "ghost", size: "sm" }),
                        "h-8 px-3 text-xs",
                      )}
                    >
                      Cancel
                    </Link>
                    <Button
                      type="submit"
                      size="sm"
                      className="h-8 px-4 text-xs"
                      disabled={pending || !formReady}
                    >
                      {pending ? "Saving..." : "Save & Move to Inspect →"}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="px-6 py-14 text-center">
              <p className="text-xs font-medium text-slate-700">
                No unit selected
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Click search on the left to pick a unit.
              </p>
            </div>
          )}
        </form>
      </div>

      <ServiceSlipDialog
        ticket={createdBanner?.slipData ?? null}
        open={slipOpen}
        onOpenChange={setSlipOpen}
      />
    </div>
  );
}
