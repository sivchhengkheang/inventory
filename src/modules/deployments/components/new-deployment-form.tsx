"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  PackagePlus,
  Plus,
  Printer,
  RotateCcw,
  Send,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import {
  CancellationNoteSheet,
  DeliveryNoteSheet,
  triggerDeliveryNotePrint,
  type DeliveryNoteData,
} from "@/components/shared/delivery-note-sheet";
import {
  CustomSegmentDialog,
  type SegmentCategoryOption,
} from "@/components/shared/custom-segment-dialog";
import {
  QuickStockInDialog,
  type QuickStockItemOption,
  type QuickStockPreset,
} from "@/components/shared/quick-stock-in-dialog";
import { normalizePriceDraft } from "@/components/shared/edit-product-prices-dialog";
import {
  filterPillClassName,
  gridTableClassName,
  PageHeader,
  ProfitLossPill,
  SurfaceSection,
} from "@/components/shared/page-palette";
import {
  ProofPhotoUploadField,
  ProofPhotoViewerButton,
} from "@/components/shared/proof-photo-field";
import {
  StockBulkPicker,
  StockSerialPicker,
  type StockBulkOption,
  type StockSerialOption,
} from "@/components/shared/stock-serial-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatModelSpec } from "@/lib/spec-lines";
import { cn, computeProfitLoss, formatCurrency } from "@/lib/utils";
import {
  MAX_WARRANTY_MONTHS,
  MIN_WARRANTY_MONTHS,
  validateWarrantyMonths,
} from "@/lib/warranty";
import {
  ALLOCATION_TYPES,
  getAllocationTypeMeta,
} from "@/modules/deployments/allocation-types";
import { buildDeliveryNoteItems } from "@/modules/deployments/delivery-note-items";
import {
  slotMatchesCatalogItem,
  type DeploymentSegmentRecord,
  type DeploymentSegmentSlotRecord,
} from "@/modules/deployments/custom-segments";
import {
  countDraftSelectedSerialsAndBulk,
  DEPLOYMENT_DRAFT_STORAGE_KEY,
  parseDeploymentDraft,
  reconcileDraftBulkCounts,
  reconcileDraftSerials,
  type DeploymentDraftData,
} from "@/modules/deployments/deployment-draft";
import {
  computeDeploymentTotals,
  DEFAULT_SET_UNIT_PRICE,
  resolveDiscountAmount,
  type DeploymentPickMode,
  type DiscountMode,
} from "@/modules/deployments/set-pricing";
import {
  cancelDeploymentAction,
  confirmDeploymentDeliveryAction,
  createDeploymentAction,
} from "@/modules/deployments/deployments.actions";
import { createSchoolLabAction } from "@/modules/parties/parties.actions";

const WIZARD_STEPS = [
  { id: 1, title: "Send To" },
  { id: 2, title: "Pick Items" },
  { id: 3, title: "Pricing & Total" },
  { id: 4, title: "Sign & Save" },
];

function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-0.5 text-rose-600">
      *
    </span>
  );
}

function buildItemSearchHaystack(item: {
  name: string;
  model?: string | null;
  categoryLabel?: string | null;
}): string {
  return `${item.name} ${item.model ?? ""} ${item.categoryLabel ?? ""}`.toLowerCase();
}

function isRouterLikeItem(item: {
  name: string;
  model?: string | null;
  categoryLabel?: string | null;
}): boolean {
  return buildItemSearchHaystack(item).includes("router");
}

function isContentServerLikeItem(item: {
  name: string;
  model?: string | null;
  categoryLabel?: string | null;
}): boolean {
  const haystack = buildItemSearchHaystack(item);
  return (
    haystack.includes("content server") ||
    haystack.includes("content-server") ||
    haystack.includes("content_server") ||
    /\bserver\b/.test(haystack)
  );
}

function isProjectorLikeItem(item: {
  name: string;
  model?: string | null;
  categoryLabel?: string | null;
}): boolean {
  return buildItemSearchHaystack(item).includes("projector");
}

interface SchoolLabSummary {
  id: string;
  name: string;
  itemCount: number;
}

export function NewDeploymentForm({
  funders,
  schools: initialSchools,
  availableComponents,
  bulkItems,
  customSegments: initialCustomSegments = [],
  categories = [],
  catalogItems = [],
  stockLocations = [],
  existingSerials = [],
  initialSchoolId,
  initialLabId,
}: {
  funders: Array<{ id: string; name: string; organization: string | null }>;
  schools: Array<{
    id: string;
    name: string;
    province?: string | null;
    address?: string | null;
    focalPerson?: string | null;
    phone?: string | null;
    locations: SchoolLabSummary[];
  }>;
  availableComponents: StockSerialOption[];
  bulkItems: StockBulkOption[];
  customSegments?: DeploymentSegmentRecord[];
  categories?: SegmentCategoryOption[];
  brands?: Array<{ code: string; label: string }>;
  catalogItems?: QuickStockItemOption[];
  stockLocations?: Array<{ id: string; code: string; name: string }>;
  existingSerials?: string[];
  initialSchoolId?: string;
  initialLabId?: string;
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState(1);

  const [quickStockOpen, setQuickStockOpen] = useState(false);
  const [quickStockPreset, setQuickStockPreset] =
    useState<QuickStockPreset | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);
  const lastSavedHashRef = useRef<string>("");

  const [schoolsList, setSchoolsList] = useState(initialSchools);
  const [addLabOpen, setAddLabOpen] = useState(false);
  const [newLabName, setNewLabName] = useState("");

  const [allocationType, setAllocationType] = useState("SCHOOL");
  const [funderId, setFunderId] = useState(funders[0]?.id ?? "");
  const initialSchoolIdResolved =
    initialSchoolId ?? initialSchools[0]?.id ?? "";
  const initialSchoolObj = initialSchools.find(
    (s) => s.id === initialSchoolIdResolved,
  );
  const [schoolId, setSchoolId] = useState(initialSchoolIdResolved);
  const selectedSchool = schoolsList.find((s) => s.id === schoolId);
  const initialLab =
    (initialLabId
      ? selectedSchool?.locations.find((l) => l.id === initialLabId)
      : undefined) ?? selectedSchool?.locations[0];
  const [labLocationId, setLabLocationId] = useState(initialLab?.id ?? "");
  const [recipientName, setRecipientName] = useState(
    initialSchoolObj?.focalPerson ?? "",
  );
  const [recipientPhone, setRecipientPhone] = useState(
    initialSchoolObj?.phone ?? "",
  );
  const [handoverDate, setHandoverDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [warrantyMonths, setWarrantyMonths] = useState("12");
  const warrantyCheck = validateWarrantyMonths(warrantyMonths);
  const [productSaleCosts, setProductSaleCosts] = useState<
    Record<string, string>
  >({});

  const [miniPcSerials, setMiniPcSerials] = useState<string[]>([]);
  const [monitorSerials, setMonitorSerials] = useState<string[]>([]);
  const [extraSerials, setExtraSerials] = useState<string[]>([]);
  const [bulkCounts, setBulkCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");

  const [handoverSignedBy, setHandoverSignedBy] = useState("");
  const [signContactPhone, setSignContactPhone] = useState("");
  const [handoverProofImage, setHandoverProofImage] = useState<string | null>(
    null,
  );
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelledNoteData, setCancelledNoteData] =
    useState<DeliveryNoteData | null>(null);
  const [createdReceipt, setCreatedReceipt] = useState<{
    id: string;
    deploymentNo: string;
    signedBy: string | null;
    proofImage?: string | null;
  } | null>(null);

  const isSchool = allocationType === "SCHOOL";
  const sendTypeMeta = getAllocationTypeMeta(allocationType);

  const contentServerUnits = availableComponents.filter(
    (c) => !isRouterLikeItem(c.item) && isContentServerLikeItem(c.item),
  );
  const availableMiniPcs = availableComponents.filter(
    (c) => c.item.category === "MINI_PC" && !isContentServerLikeItem(c.item),
  );
  const availableMonitors = availableComponents.filter(
    (c) => c.item.category === "MONITOR",
  );
  const availableExtras = availableComponents.filter(
    (c) =>
      (c.item.category !== "MINI_PC" || isContentServerLikeItem(c.item)) &&
      c.item.category !== "MONITOR",
  );
  const serializedRouterCandidates = availableExtras.filter(
    (c) => !isContentServerLikeItem(c.item) && !isProjectorLikeItem(c.item),
  );
  const availableProjectors = availableComponents.filter((c) =>
    isProjectorLikeItem(c.item),
  );
  const serializedRouterMatches = serializedRouterCandidates.filter((c) =>
    isRouterLikeItem(c.item),
  );
  const resolvedSerializedRouterOptions =
    serializedRouterMatches.length > 0
      ? serializedRouterMatches
      : serializedRouterCandidates;

  const keyboardBulkOptions = bulkItems.filter(
    (b) =>
      b.category === "KEYBOARD" ||
      b.name.toLowerCase().includes("keyboard"),
  );
  const mousePadBulkOptions = bulkItems.filter(
    (b) =>
      b.category === "MOUSE_PAD" ||
      b.name.toLowerCase().includes("mouse pad") ||
      b.name.toLowerCase().includes("mousepad"),
  );
  const routerBulkMatches = bulkItems.filter((b) => isRouterLikeItem(b));
  const resolvedKeyboardOptions =
    keyboardBulkOptions.length > 0 ? keyboardBulkOptions : bulkItems;
  const resolvedMousePadOptions =
    mousePadBulkOptions.length > 0 ? mousePadBulkOptions : bulkItems;
  const resolvedBulkRouterOptions =
    routerBulkMatches.length > 0 ? routerBulkMatches : bulkItems;

  const [pickMode, setPickMode] = useState<DeploymentPickMode>("UNIQUE");
  const [includeMiniSet, setIncludeMiniSet] = useState(true);
  const [includeServerSet, setIncludeServerSet] = useState(false);
  const [includeProjector, setIncludeProjector] = useState(false);
  const [projectorSerials, setProjectorSerials] = useState<string[]>([]);

  const [customSegmentList, setCustomSegmentList] = useState<
    DeploymentSegmentRecord[]
  >(initialCustomSegments);
  const [activeCustomSegmentIds, setActiveCustomSegmentIds] = useState<
    string[]
  >([]);
  const [customSegmentDialogOpen, setCustomSegmentDialogOpen] = useState(false);
  const [customSetCounts, setCustomSetCounts] = useState<
    Record<string, string>
  >({});
  const [customSlotSerials, setCustomSlotSerials] = useState<
    Record<string, string[]>
  >({});
  const [customSlotBulkIds, setCustomSlotBulkIds] = useState<
    Record<string, string>
  >({});
  const [customSetPriceOverrides, setCustomSetPriceOverrides] = useState<
    Record<string, string | null>
  >({});
  const [customItemBulkCounts, setCustomItemBulkCounts] = useState<
    Record<string, Record<string, string>>
  >({});

  const [setCountDraft, setSetCountDraft] = useState("1");
  const parsedSetCount = Math.max(0, Math.floor(Number(setCountDraft) || 0));
  const [stationMiniPcSerials, setStationMiniPcSerials] = useState<string[]>(
    [],
  );
  const [stationMonitorSerials, setStationMonitorSerials] = useState<string[]>(
    [],
  );
  const [setKeyboardItemId, setSetKeyboardItemId] = useState(
    () => resolvedKeyboardOptions[0]?.id ?? "",
  );
  const [setMousePadItemId, setSetMousePadItemId] = useState(
    () =>
      resolvedMousePadOptions.find(
        (b) => b.id !== (resolvedKeyboardOptions[0]?.id ?? ""),
      )?.id ??
      resolvedMousePadOptions[0]?.id ??
      "",
  );
  const [setUnitPriceDraft, setSetUnitPriceDraft] = useState(
    DEFAULT_SET_UNIT_PRICE,
  );

  const [serverSetCountDraft, setServerSetCountDraft] = useState("1");
  const parsedServerSetCount = Math.max(
    0,
    Math.floor(Number(serverSetCountDraft) || 0),
  );
  const [serverSetMiniPcSerials, setServerSetMiniPcSerials] = useState<
    string[]
  >([]);
  const [serverSetRouterSerials, setServerSetRouterSerials] = useState<
    string[]
  >([]);
  const [serverSetRouterItemId, setServerSetRouterItemId] = useState(
    () => routerBulkMatches[0]?.id ?? bulkItems[0]?.id ?? "",
  );
  const [serverRouterPickMode, setServerRouterPickMode] = useState<
    "SERIAL" | "BULK"
  >(() => (serializedRouterMatches.length > 0 ? "SERIAL" : "BULK"));
  const [serverSetPriceOverride, setServerSetPriceOverride] = useState<
    string | null
  >(null);

  const [discountMode, setDiscountMode] = useState<DiscountMode>("FIXED");
  const [discountDraft, setDiscountDraft] = useState("");

  function buildDraftSnapshot(): DeploymentDraftData {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      step: Math.min(3, Math.max(1, step)),
      allocationType,
      funderId,
      schoolId,
      labLocationId,
      recipientName,
      recipientPhone,
      handoverDate,
      warrantyMonths,
      notes,
      pickMode,
      includeMiniSet,
      includeServerSet,
      includeProjector,
      activeCustomSegmentIds,
      setCountDraft,
      stationMiniPcSerials,
      stationMonitorSerials,
      setKeyboardItemId,
      setMousePadItemId,
      setUnitPriceDraft,
      serverSetCountDraft,
      serverSetMiniPcSerials,
      serverSetRouterSerials,
      serverSetRouterItemId,
      serverRouterPickMode,
      serverSetPriceOverride,
      projectorSerials,
      customSetCounts,
      customSlotSerials,
      customSlotBulkIds,
      customSetPriceOverrides,
      customItemBulkCounts,
      miniPcSerials,
      monitorSerials,
      extraSerials,
      bulkCounts,
      productSaleCosts,
      discountMode,
      discountDraft,
    };
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active || draftHydratedRef.current) return;
      try {
        const raw = window.localStorage.getItem(DEPLOYMENT_DRAFT_STORAGE_KEY);
        const draft = parseDeploymentDraft(raw);
        if (draft) {
          const validSerialSet = new Set(
            availableComponents.map((c) => c.serialNumber),
          );
          const validBulkMax = new Map(
            bulkItems.map((b) => [b.id, b.hqQuantity]),
          );
          const hasExplicitSchoolParam = Boolean(initialSchoolId);

          setAllocationType(draft.allocationType);
          if (draft.funderId && funders.some((f) => f.id === draft.funderId)) {
            setFunderId(draft.funderId);
          }

          let nextSchoolId = schoolId;
          if (!hasExplicitSchoolParam && draft.schoolId) {
            const matchedSchool = initialSchools.find(
              (s) => s.id === draft.schoolId,
            );
            if (matchedSchool) {
              nextSchoolId = matchedSchool.id;
              setSchoolId(matchedSchool.id);
              const matchedLab =
                matchedSchool.locations.find(
                  (l) => l.id === draft.labLocationId,
                ) ?? matchedSchool.locations[0];
              setLabLocationId(matchedLab?.id ?? "");
            }
          }

          if (
            draft.allocationType !== "SCHOOL" ||
            nextSchoolId === draft.schoolId
          ) {
            setRecipientName(draft.recipientName ?? "");
            setRecipientPhone(draft.recipientPhone ?? "");
          }
          if (draft.handoverDate) setHandoverDate(draft.handoverDate);
          if (draft.warrantyMonths) setWarrantyMonths(draft.warrantyMonths);
          setNotes(draft.notes);

          setPickMode(draft.pickMode);
          setIncludeMiniSet(draft.includeMiniSet);
          setIncludeServerSet(draft.includeServerSet);
          setIncludeProjector(draft.includeProjector);
          const validCustomSegIds = new Set(
            initialCustomSegments.map((s) => s.id),
          );
          setActiveCustomSegmentIds(
            draft.activeCustomSegmentIds.filter((id) =>
              validCustomSegIds.has(id),
            ),
          );

          setSetCountDraft(draft.setCountDraft || "1");
          setStationMiniPcSerials(
            reconcileDraftSerials(draft.stationMiniPcSerials, validSerialSet),
          );
          setStationMonitorSerials(
            reconcileDraftSerials(draft.stationMonitorSerials, validSerialSet),
          );
          if (
            draft.setKeyboardItemId &&
            validBulkMax.has(draft.setKeyboardItemId)
          ) {
            setSetKeyboardItemId(draft.setKeyboardItemId);
          }
          if (
            draft.setMousePadItemId &&
            validBulkMax.has(draft.setMousePadItemId)
          ) {
            setSetMousePadItemId(draft.setMousePadItemId);
          }
          if (draft.setUnitPriceDraft) {
            setSetUnitPriceDraft(draft.setUnitPriceDraft);
          }

          setServerSetCountDraft(draft.serverSetCountDraft || "1");
          setServerSetMiniPcSerials(
            reconcileDraftSerials(draft.serverSetMiniPcSerials, validSerialSet),
          );
          setServerSetRouterSerials(
            reconcileDraftSerials(draft.serverSetRouterSerials, validSerialSet),
          );
          if (
            draft.serverSetRouterItemId &&
            validBulkMax.has(draft.serverSetRouterItemId)
          ) {
            setServerSetRouterItemId(draft.serverSetRouterItemId);
          }
          setServerRouterPickMode(draft.serverRouterPickMode);
          setServerSetPriceOverride(draft.serverSetPriceOverride);

          setProjectorSerials(
            reconcileDraftSerials(draft.projectorSerials, validSerialSet),
          );

          setCustomSetCounts(draft.customSetCounts);
          const reconciledSlotSerials: Record<string, string[]> = {};
          for (const [k, serials] of Object.entries(draft.customSlotSerials)) {
            const valid = reconcileDraftSerials(serials, validSerialSet);
            if (valid.length > 0) reconciledSlotSerials[k] = valid;
          }
          setCustomSlotSerials(reconciledSlotSerials);
          setCustomSlotBulkIds(draft.customSlotBulkIds);
          setCustomSetPriceOverrides(draft.customSetPriceOverrides);

          const reconciledCustomBulk: Record<string, Record<string, string>> =
            {};
          for (const [segId, counts] of Object.entries(
            draft.customItemBulkCounts,
          )) {
            const validCounts = reconcileDraftBulkCounts(counts, validBulkMax);
            if (Object.keys(validCounts).length > 0) {
              reconciledCustomBulk[segId] = validCounts;
            }
          }
          setCustomItemBulkCounts(reconciledCustomBulk);

          setMiniPcSerials(
            reconcileDraftSerials(draft.miniPcSerials, validSerialSet),
          );
          setMonitorSerials(
            reconcileDraftSerials(draft.monitorSerials, validSerialSet),
          );
          setExtraSerials(
            reconcileDraftSerials(draft.extraSerials, validSerialSet),
          );
          setBulkCounts(
            reconcileDraftBulkCounts(draft.bulkCounts, validBulkMax),
          );
          setProductSaleCosts(draft.productSaleCosts);
          setDiscountMode(draft.discountMode);
          setDiscountDraft(draft.discountDraft);

          const hasItems = countDraftSelectedSerialsAndBulk(draft) > 0;
          if (draft.step > 1 && (hasItems || draft.pickMode !== "UNIQUE")) {
            setStep(Math.min(3, draft.step));
          }
          setDraftSavedAt(draft.updatedAt);
        }
      } catch {
        // Ignore storage read errors
      } finally {
        draftHydratedRef.current = true;
      }
    });
    return () => {
      active = false;
    };
    // Hydrate saved draft once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!draftHydratedRef.current || createdReceipt) return;
    const payload = buildDraftSnapshot();
    const contentHash = JSON.stringify({ ...payload, updatedAt: "" });
    if (contentHash === lastSavedHashRef.current) return;
    lastSavedHashRef.current = contentHash;
    try {
      window.localStorage.setItem(
        DEPLOYMENT_DRAFT_STORAGE_KEY,
        JSON.stringify(payload),
      );
      queueMicrotask(() => {
        setDraftSavedAt(payload.updatedAt);
      });
    } catch {
      // Ignore storage quota errors
    }
  });

  function handleSaveDraftNow() {
    const payload = buildDraftSnapshot();
    try {
      window.localStorage.setItem(
        DEPLOYMENT_DRAFT_STORAGE_KEY,
        JSON.stringify(payload),
      );
      setDraftSavedAt(payload.updatedAt);
      toast.success("Saved selected items to draft");
    } catch {
      toast.error("Could not save draft in browser storage");
    }
  }

  function handleClearDraft() {
    try {
      window.localStorage.removeItem(DEPLOYMENT_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setStationMiniPcSerials([]);
    setStationMonitorSerials([]);
    setSetCountDraft("1");
    setServerSetCountDraft("1");
    setServerSetMiniPcSerials([]);
    setServerSetRouterSerials([]);
    setProjectorSerials([]);
    setCustomSetCounts({});
    setCustomSlotSerials({});
    setCustomSlotBulkIds({});
    setCustomSetPriceOverrides({});
    setCustomItemBulkCounts({});
    setMiniPcSerials([]);
    setMonitorSerials([]);
    setExtraSerials([]);
    setBulkCounts({});
    setProductSaleCosts({});
    setDiscountDraft("");
    setNotes("");
    setDraftSavedAt(null);
    if (step > 2) setStep(2);
    toast.success("Cleared saved selections");
  }

  function openQuickStockIn(preset?: QuickStockPreset) {
    setQuickStockPreset(preset ?? null);
    setQuickStockOpen(true);
  }

  function renderAddStockButton(
    preset: QuickStockPreset,
    opts?: { empty?: boolean; label?: string },
  ) {
    const isEmpty = Boolean(opts?.empty);
    if (!isEmpty) {
      return (
        <button
          type="button"
          onClick={() => openQuickStockIn(preset)}
          title={preset.title ?? "Add stock"}
          aria-label={preset.title ?? "Add stock"}
          className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-sky-50 hover:text-sky-700"
        >
          <Plus className="h-3 w-3" />
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => openQuickStockIn(preset)}
        className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100"
      >
        <Plus className="h-3 w-3" />
        {opts?.label ?? "Add Stock"}
      </button>
    );
  }

  const isSetMode = pickMode !== "UNIQUE";
  const hasActiveMiniSet = isSetMode && includeMiniSet;
  const hasActiveServerSet = isSetMode && includeServerSet;
  const hasActiveProjector = isSetMode && includeProjector;
  const activeCustomSegments = isSetMode
    ? customSegmentList.filter((s) => activeCustomSegmentIds.includes(s.id))
    : [];
  const activeCustomSetSegments = activeCustomSegments.filter(
    (s) => s.segmentType === "SET",
  );
  const activeCustomItemSegments = activeCustomSegments.filter(
    (s) => s.segmentType === "ITEM",
  );

  function resolveCustomSlotOptions(slot: DeploymentSegmentSlotRecord) {
    const serialOpts = availableComponents.filter((c) =>
      slotMatchesCatalogItem(slot, c.item),
    );
    const bulkOpts = bulkItems.filter((b) => slotMatchesCatalogItem(slot, b));
    return { serialOpts, bulkOpts };
  }

  const activeMiniSetCount = hasActiveMiniSet ? parsedSetCount : 0;
  const activeServerSetCount = hasActiveServerSet ? parsedServerSetCount : 0;
  const useBulkRouterForServer =
    (serverRouterPickMode === "BULK" && routerBulkMatches.length > 0) ||
    (serializedRouterMatches.length === 0 && routerBulkMatches.length > 0) ||
    (serializedRouterCandidates.length === 0 && bulkItems.length > 0);

  const showExtraUnique =
    pickMode === "UNIQUE" || pickMode === "SET_AND_UNIQUE";

  const miniSetSerialSet = new Set(
    hasActiveMiniSet ? [...stationMiniPcSerials, ...stationMonitorSerials] : [],
  );
  const serverSetSerialSet = new Set(
    hasActiveServerSet
      ? [
          ...serverSetMiniPcSerials,
          ...(useBulkRouterForServer ? [] : serverSetRouterSerials),
        ]
      : [],
  );
  const projectorSerialSet = new Set(
    hasActiveProjector ? projectorSerials : [],
  );
  const customSegmentSerialList: string[] = [];
  for (const seg of activeCustomSegments) {
    for (const slot of seg.slots) {
      const serials = customSlotSerials[`${seg.id}:${slot.id}`] ?? [];
      customSegmentSerialList.push(...serials);
    }
  }
  const setSerialSet = new Set([
    ...miniSetSerialSet,
    ...serverSetSerialSet,
    ...projectorSerialSet,
    ...customSegmentSerialList,
  ]);

  const availableMiniStationMiniPcs = availableMiniPcs;
  const availableServerMiniPcs = contentServerUnits;

  const availableExtraMiniPcs =
    pickMode === "SET_AND_UNIQUE"
      ? availableMiniPcs.filter((c) => !setSerialSet.has(c.serialNumber))
      : availableMiniPcs;
  const availableExtraMonitors =
    pickMode === "SET_AND_UNIQUE"
      ? availableMonitors.filter((c) => !setSerialSet.has(c.serialNumber))
      : availableMonitors;
  const availableExtraOtherSerials =
    pickMode === "SET_AND_UNIQUE"
      ? availableExtras.filter(
          (c) =>
            !setSerialSet.has(c.serialNumber) &&
            (!hasActiveProjector || !isProjectorLikeItem(c.item)),
        )
      : availableExtras;

  const customBulkUsageByItem = new Map<string, number>();
  for (const seg of activeCustomSetSegments) {
    const segCount = Math.max(
      0,
      Math.floor(Number(customSetCounts[seg.id] ?? "1") || 0),
    );
    if (segCount <= 0) continue;
    for (const slot of seg.slots) {
      const { serialOpts, bulkOpts } = resolveCustomSlotOptions(slot);
      if (serialOpts.length === 0 && bulkOpts.length > 0) {
        const chosenId =
          customSlotBulkIds[`${seg.id}:${slot.id}`] ?? bulkOpts[0]?.id ?? "";
        if (chosenId) {
          customBulkUsageByItem.set(
            chosenId,
            (customBulkUsageByItem.get(chosenId) ?? 0) +
              segCount * slot.quantityPerSet,
          );
        }
      }
    }
  }
  for (const seg of activeCustomItemSegments) {
    const counts = customItemBulkCounts[seg.id] ?? {};
    for (const [itemId, qty] of Object.entries(counts)) {
      const parsedQty = Number(qty) || 0;
      if (parsedQty > 0) {
        customBulkUsageByItem.set(
          itemId,
          (customBulkUsageByItem.get(itemId) ?? 0) + parsedQty,
        );
      }
    }
  }

  const extraBulkOptions =
    pickMode === "SET_AND_UNIQUE"
      ? bulkItems.map((b) => ({
          ...b,
          hqQuantity: Math.max(
            0,
            b.hqQuantity -
              (hasActiveMiniSet && b.id === setKeyboardItemId
                ? activeMiniSetCount
                : 0) -
              (hasActiveMiniSet && b.id === setMousePadItemId
                ? activeMiniSetCount
                : 0) -
              (hasActiveServerSet &&
              useBulkRouterForServer &&
              b.id === serverSetRouterItemId
                ? activeServerSetCount
                : 0) -
              (customBulkUsageByItem.get(b.id) ?? 0),
          ),
        }))
      : bulkItems;

  function togglePackageSegment(target: "mini" | "server" | "projector") {
    const nextMini = target === "mini" ? !includeMiniSet : includeMiniSet;
    const nextServer = target === "server" ? !includeServerSet : includeServerSet;
    const nextProj =
      target === "projector" ? !includeProjector : includeProjector;

    if (
      !nextMini &&
      !nextServer &&
      !nextProj &&
      activeCustomSegmentIds.length === 0
    ) {
      if (target === "mini") {
        setIncludeMiniSet(false);
        setIncludeServerSet(true);
      } else {
        setIncludeMiniSet(true);
        if (target === "server") setIncludeServerSet(false);
        if (target === "projector") setIncludeProjector(false);
      }
      return;
    }

    if (nextProj && !includeProjector) {
      const projectorPool = new Set(
        availableProjectors.map((p) => p.serialNumber),
      );
      setExtraSerials((prev) => prev.filter((sn) => !projectorPool.has(sn)));
    }

    setIncludeMiniSet(nextMini);
    setIncludeServerSet(nextServer);
    setIncludeProjector(nextProj);
  }

  function toggleCustomSegment(segmentId: string) {
    const currentlyActive = activeCustomSegmentIds.includes(segmentId);
    if (currentlyActive) {
      const remainingCustom = activeCustomSegmentIds.filter(
        (id) => id !== segmentId,
      );
      if (
        !includeMiniSet &&
        !includeServerSet &&
        !includeProjector &&
        remainingCustom.length === 0
      ) {
        setIncludeMiniSet(true);
      }
      setActiveCustomSegmentIds(remainingCustom);
      return;
    }
    setActiveCustomSegmentIds((prev) => [...prev, segmentId]);
  }

  function handleCustomSlotSerialChange(slotKey: string, next: string[]) {
    setCustomSlotSerials((prev) => ({ ...prev, [slotKey]: next }));
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
      setMonitorSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
      setExtraSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleProjectorChange(next: string[]) {
    setProjectorSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setExtraSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleSetMiniPcChange(next: string[]) {
    setStationMiniPcSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
      setServerSetMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleSetMonitorChange(next: string[]) {
    setStationMonitorSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMonitorSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleServerMiniPcChange(next: string[]) {
    setServerSetMiniPcSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
      setExtraSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
      setStationMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleServerRouterSerialChange(next: string[]) {
    setServerSetRouterSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setExtraSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function applyLabSelection(lab?: SchoolLabSummary) {
    setLabLocationId(lab?.id ?? "");
  }

  function handleSchoolChange(nextId: string) {
    setSchoolId(nextId);
    const sc = schoolsList.find((s) => s.id === nextId);
    applyLabSelection(sc?.locations[0]);
    setRecipientName(sc?.focalPerson ?? "");
    setRecipientPhone(sc?.phone ?? "");
  }

  function handleAllocationTypeChange(nextType: string) {
    setAllocationType(nextType);
    if (nextType === "SCHOOL") {
      setRecipientName(selectedSchool?.focalPerson ?? "");
      setRecipientPhone(selectedSchool?.phone ?? "");
    } else {
      setRecipientName("");
      setRecipientPhone("");
    }
  }

  function handleLabChange(nextLabId: string) {
    const lab = selectedSchool?.locations.find((l) => l.id === nextLabId);
    applyLabSelection(lab);
  }

  function handleCreateInlineLab(e: React.FormEvent) {
    e.preventDefault();
    if (!schoolId || !newLabName.trim()) return;
    startTransition(async () => {
      const res = await createSchoolLabAction({
        schoolId,
        name: newLabName.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const createdLab: SchoolLabSummary = {
        id: res.data.id,
        name: res.data.name,
        itemCount: 0,
      };
      setSchoolsList((prev) =>
        prev.map((s) =>
          s.id === schoolId
            ? { ...s, locations: [...s.locations, createdLab] }
            : s,
        ),
      );
      applyLabSelection(createdLab);
      setNewLabName("");
      setAddLabOpen(false);
      toast.success(
        `Added "${createdLab.name}" to ${selectedSchool?.name ?? "school"}`,
      );
    });
  }

  const extraBulkSelected = showExtraUnique
    ? Object.entries(bulkCounts)
        .map(([itemId, qty]) => ({ itemId, quantity: Number(qty) || 0 }))
        .filter((b) => b.quantity > 0)
    : [];

  const extraSelectedSerials = showExtraUnique
    ? Array.from(new Set([...miniPcSerials, ...monitorSerials, ...extraSerials]))
    : [];

  const setBulkSelected =
    hasActiveMiniSet && activeMiniSetCount > 0
      ? [
          ...(setKeyboardItemId
            ? [{ itemId: setKeyboardItemId, quantity: activeMiniSetCount }]
            : []),
          ...(setMousePadItemId && setMousePadItemId !== setKeyboardItemId
            ? [{ itemId: setMousePadItemId, quantity: activeMiniSetCount }]
            : []),
        ]
      : [];

  const serverSetBulkSelected =
    hasActiveServerSet &&
    useBulkRouterForServer &&
    activeServerSetCount > 0 &&
    serverSetRouterItemId
      ? [{ itemId: serverSetRouterItemId, quantity: activeServerSetCount }]
      : [];

  const activeSetSerials = hasActiveMiniSet
    ? Array.from(new Set([...stationMiniPcSerials, ...stationMonitorSerials]))
    : [];

  const activeServerSetSerials = hasActiveServerSet
    ? Array.from(
        new Set([
          ...serverSetMiniPcSerials,
          ...(useBulkRouterForServer ? [] : serverSetRouterSerials),
        ]),
      )
    : [];

  const activeProjectorSerials = hasActiveProjector ? projectorSerials : [];

  const activeCustomItemSerials: string[] = [];
  const activeCustomItemBulk: Array<{ itemId: string; quantity: number }> = [];
  for (const seg of activeCustomItemSegments) {
    const firstSlot = seg.slots[0];
    if (firstSlot) {
      activeCustomItemSerials.push(
        ...(customSlotSerials[`${seg.id}:${firstSlot.id}`] ?? []),
      );
    }
    const bulkMap = customItemBulkCounts[seg.id] ?? {};
    for (const [itemId, qty] of Object.entries(bulkMap)) {
      const parsedQty = Number(qty) || 0;
      if (parsedQty > 0) {
        activeCustomItemBulk.push({ itemId, quantity: parsedQty });
      }
    }
  }

  const compBySerialMap = new Map(
    availableComponents.map((c) => [c.serialNumber, c]),
  );

  function averageSaleCostForSerials(serialsList: string[]): number | null {
    let sum = 0;
    let count = 0;
    for (const sn of serialsList) {
      const comp = compBySerialMap.get(sn);
      if (comp?.item.saleCost) {
        const parsed = Number(comp.item.saleCost);
        if (Number.isFinite(parsed)) {
          sum += parsed;
          count += 1;
        }
      }
    }
    return count > 0 ? sum / count : null;
  }

  const customSetSelections = activeCustomSetSegments.map((seg) => {
    const setCount = Math.max(
      0,
      Math.floor(Number(customSetCounts[seg.id] ?? "1") || 0),
    );
    const serialNumbers: string[] = [];
    const bulkMap = new Map<string, number>();
    let autoSlotSum = 0;
    let hasAnyAutoPrice = false;

    for (const slot of seg.slots) {
      const { serialOpts, bulkOpts } = resolveCustomSlotOptions(slot);
      const slotKey = `${seg.id}:${slot.id}`;
      if (serialOpts.length > 0 || bulkOpts.length === 0) {
        const picked = customSlotSerials[slotKey] ?? [];
        serialNumbers.push(...picked);
        const unitSale =
          averageSaleCostForSerials(picked) ??
          (serialOpts[0]?.item.saleCost
            ? Number(serialOpts[0].item.saleCost)
            : null);
        if (unitSale !== null) {
          autoSlotSum += unitSale * slot.quantityPerSet;
          hasAnyAutoPrice = true;
        }
      } else {
        const chosenId = customSlotBulkIds[slotKey] ?? bulkOpts[0]?.id ?? "";
        if (chosenId && setCount > 0) {
          const qty = setCount * slot.quantityPerSet;
          bulkMap.set(chosenId, (bulkMap.get(chosenId) ?? 0) + qty);
        }
        const chosenItem = bulkItems.find((b) => b.id === chosenId);
        if (chosenItem?.saleCost) {
          autoSlotSum += Number(chosenItem.saleCost) * slot.quantityPerSet;
          hasAnyAutoPrice = true;
        }
      }
    }

    const bulkList = Array.from(bulkMap.entries()).map(([itemId, quantity]) => ({
      itemId,
      quantity,
    }));
    const defaultPriceStr = seg.defaultSetPrice
      ? Number(seg.defaultSetPrice).toFixed(2)
      : hasAnyAutoPrice
        ? autoSlotSum.toFixed(2)
        : "";
    const unitPriceDraft = customSetPriceOverrides[seg.id] ?? defaultPriceStr;
    const priceCheck = normalizePriceDraft(unitPriceDraft);
    const resolvedUnitPrice =
      priceCheck.valid && priceCheck.normalized !== null
        ? Number(priceCheck.normalized)
        : null;
    const subtotal =
      resolvedUnitPrice !== null && setCount > 0
        ? Math.round(setCount * resolvedUnitPrice * 100) / 100
        : 0;

    return {
      segment: seg,
      setCount,
      serialNumbers,
      bulkItems: bulkList,
      unitPriceDraft,
      priceCheck,
      resolvedUnitPrice,
      subtotal,
    };
  });

  const allCustomSetSerials = customSetSelections.flatMap(
    (cs) => cs.serialNumbers,
  );
  const allCustomSetBulk = customSetSelections.flatMap((cs) => cs.bulkItems);

  const selectedSerials = Array.from(
    new Set([
      ...activeSetSerials,
      ...activeServerSetSerials,
      ...allCustomSetSerials,
      ...activeProjectorSerials,
      ...activeCustomItemSerials,
      ...extraSelectedSerials,
    ]),
  );

  const mergedBulkSelected = (() => {
    const map = new Map<string, number>();
    for (const b of setBulkSelected) {
      map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
    }
    for (const b of serverSetBulkSelected) {
      map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
    }
    for (const b of allCustomSetBulk) {
      map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
    }
    for (const b of activeCustomItemBulk) {
      map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
    }
    for (const b of extraBulkSelected) {
      map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
    }
    return Array.from(map.entries()).map(([itemId, quantity]) => ({
      itemId,
      quantity,
    }));
  })();

  const bulkUnitsCount = mergedBulkSelected.reduce((s, b) => s + b.quantity, 0);
  const totalSelectedUnits = selectedSerials.length + bulkUnitsCount;

  interface DeploymentCheckRow {
    itemId: string;
    name: string;
    category: string;
    subtitle: string;
    qty: number;
    serials: string[];
    remarkLines: string[];
    buyUnitPrice: number | null;
    totalBuyValue: number;
    defaultSaleCost: string | null;
  }

  function buildProductRows(
    serialsList: string[],
    bulkList: Array<{ itemId: string; quantity: number }>,
  ): DeploymentCheckRow[] {
    const map = new Map<
      string,
      DeploymentCheckRow & { specsSet: Set<string> }
    >();
    const compMap = new Map(
      availableComponents.map((c) => [c.serialNumber, c]),
    );

    for (const sn of serialsList) {
      const comp = compMap.get(sn);
      if (!comp) continue;
      const key = comp.item.id ?? comp.item.name;
      const buyPrice = comp.item.unitPrice ? Number(comp.item.unitPrice) : null;
      const existing = map.get(key);
      if (existing) {
        existing.qty += 1;
        existing.serials.push(sn);
        existing.totalBuyValue += buyPrice ?? 0;
        if (existing.buyUnitPrice === null && buyPrice !== null) {
          existing.buyUnitPrice = buyPrice;
        }
      } else {
        const specsSet = new Set<string>();
        const modelSpec = formatModelSpec(comp.item.model);
        if (modelSpec) specsSet.add(modelSpec);
        if (comp.item.cpu) specsSet.add(`CPU: ${comp.item.cpu}`);
        if (comp.item.ram) specsSet.add(`RAM: ${comp.item.ram}`);
        if (comp.item.storage) specsSet.add(`Storage: ${comp.item.storage}`);
        if (comp.item.specs) specsSet.add(comp.item.specs);
        map.set(key, {
          itemId: key,
          name: comp.item.name,
          category: comp.item.category,
          subtitle: comp.item.model ?? "",
          qty: 1,
          serials: [sn],
          remarkLines: [],
          specsSet,
          buyUnitPrice: buyPrice,
          totalBuyValue: buyPrice ?? 0,
          defaultSaleCost: comp.item.saleCost ?? null,
        });
      }
    }

    const bulkMap = new Map(bulkItems.map((b) => [b.id, b]));
    for (const b of bulkList) {
      const item = bulkMap.get(b.itemId);
      if (!item) continue;
      const buyPrice = item.unitPrice ? Number(item.unitPrice) : null;
      const existing = map.get(item.id);
      if (existing) {
        existing.qty += b.quantity;
        existing.totalBuyValue += (buyPrice ?? 0) * b.quantity;
      } else {
        const specsSet = new Set<string>();
        const modelSpec = formatModelSpec(item.model);
        if (modelSpec) specsSet.add(modelSpec);
        if (item.storage) specsSet.add(item.storage);
        if (item.specs) specsSet.add(item.specs);
        map.set(item.id, {
          itemId: item.id,
          name: item.name,
          category: item.category,
          subtitle: item.model ?? "",
          qty: b.quantity,
          serials: [],
          remarkLines: [],
          specsSet,
          buyUnitPrice: buyPrice,
          totalBuyValue: (buyPrice ?? 0) * b.quantity,
          defaultSaleCost: item.saleCost ?? null,
        });
      }
    }

    return Array.from(map.values()).map(({ specsSet, ...row }) => ({
      ...row,
      remarkLines: Array.from(specsSet),
    }));
  }

  const checkedProductRows = buildProductRows(
    selectedSerials,
    mergedBulkSelected,
  );
  const setProductRows = hasActiveMiniSet
    ? buildProductRows(activeSetSerials, setBulkSelected)
    : [];
  const serverSetProductRows = hasActiveServerSet
    ? buildProductRows(activeServerSetSerials, serverSetBulkSelected)
    : [];
  const projectorProductRows = hasActiveProjector
    ? buildProductRows(activeProjectorSerials, [])
    : [];
  const customItemProductRows =
    activeCustomItemSegments.length > 0
      ? buildProductRows(activeCustomItemSerials, activeCustomItemBulk)
      : [];
  const customSetSummaries = customSetSelections.map((cs) => {
    const productRows = buildProductRows(cs.serialNumbers, cs.bulkItems);
    const buyValue = productRows.reduce((s, r) => s + r.totalBuyValue, 0);
    return {
      ...cs,
      productRows,
      buyValue,
    };
  });
  const extraProductRows = showExtraUnique
    ? buildProductRows(extraSelectedSerials, extraBulkSelected)
    : [];
  const individualProductRows = [
    ...projectorProductRows.map((row) => ({ row, isExtra: false })),
    ...customItemProductRows.map((row) => ({ row, isExtra: false })),
    ...extraProductRows.map((row) => ({ row, isExtra: isSetMode })),
  ];

  function getRowSaleCostDraft(row: DeploymentCheckRow): string {
    return row.itemId in productSaleCosts
      ? productSaleCosts[row.itemId]
      : (row.defaultSaleCost ?? "");
  }

  const totalBuyValue = checkedProductRows.reduce(
    (s, r) => s + r.totalBuyValue,
    0,
  );
  const setBuyValue = setProductRows.reduce((s, r) => s + r.totalBuyValue, 0);
  const serverSetBuyValue = serverSetProductRows.reduce(
    (s, r) => s + r.totalBuyValue,
    0,
  );

  const autoServerMiniPrice =
    serverSetMiniPcSerials.length > 0
      ? averageSaleCostForSerials(serverSetMiniPcSerials)
      : availableServerMiniPcs[0]?.item.saleCost
        ? Number(availableServerMiniPcs[0].item.saleCost)
        : null;
  const autoServerRouterPrice = useBulkRouterForServer
    ? (() => {
        const found = bulkItems.find((b) => b.id === serverSetRouterItemId);
        return found?.saleCost ? Number(found.saleCost) : null;
      })()
    : serverSetRouterSerials.length > 0
      ? averageSaleCostForSerials(serverSetRouterSerials)
      : resolvedSerializedRouterOptions[0]?.item.saleCost
        ? Number(resolvedSerializedRouterOptions[0].item.saleCost)
        : null;

  const autoServerSetPriceNum =
    autoServerMiniPrice !== null || autoServerRouterPrice !== null
      ? Math.round(
          ((autoServerMiniPrice ?? 0) + (autoServerRouterPrice ?? 0)) * 100,
        ) / 100
      : null;
  const autoServerSetPriceStr =
    autoServerSetPriceNum !== null ? autoServerSetPriceNum.toFixed(2) : "";
  const serverSetUnitPriceDraft =
    serverSetPriceOverride ?? autoServerSetPriceStr;

  const setPriceCheck = normalizePriceDraft(setUnitPriceDraft);
  const resolvedSetUnitPrice =
    hasActiveMiniSet && setPriceCheck.valid && setPriceCheck.normalized !== null
      ? Number(setPriceCheck.normalized)
      : null;

  const serverSetPriceCheck = normalizePriceDraft(serverSetUnitPriceDraft);
  const resolvedServerSetUnitPrice =
    hasActiveServerSet &&
    serverSetPriceCheck.valid &&
    serverSetPriceCheck.normalized !== null
      ? Number(serverSetPriceCheck.normalized)
      : null;

  let extraSaleSubtotal = 0;
  let hasAnyExtraSaleCost = false;
  let extraComparableBuyTotal = 0;
  let extraComparableSaleTotal = 0;
  let hasExtraComparableRow = false;

  for (const { row } of individualProductRows) {
    const check = normalizePriceDraft(getRowSaleCostDraft(row));
    if (!check.valid || check.normalized === null) continue;
    const lineSale = Number(check.normalized) * row.qty;
    extraSaleSubtotal += lineSale;
    hasAnyExtraSaleCost = true;
    if (row.buyUnitPrice !== null) {
      extraComparableBuyTotal += row.totalBuyValue;
      extraComparableSaleTotal += lineSale;
      hasExtraComparableRow = true;
    }
  }

  const setSubtotal =
    hasActiveMiniSet && resolvedSetUnitPrice !== null
      ? Math.round(activeMiniSetCount * resolvedSetUnitPrice * 100) / 100
      : 0;
  const serverSetSubtotal =
    hasActiveServerSet && resolvedServerSetUnitPrice !== null
      ? Math.round(activeServerSetCount * resolvedServerSetUnitPrice * 100) / 100
      : 0;
  const customSetsSubtotal = customSetSummaries.reduce(
    (sum, cs) => sum + (cs.resolvedUnitPrice !== null ? cs.subtotal : 0),
    0,
  );
  const hasAnyCustomSetPrice = customSetSummaries.some(
    (cs) => cs.resolvedUnitPrice !== null,
  );
  const grossSaleSubtotal =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null ? setSubtotal : 0) +
    (hasActiveServerSet && resolvedServerSetUnitPrice !== null
      ? serverSetSubtotal
      : 0) +
    customSetsSubtotal +
    (hasAnyExtraSaleCost ? extraSaleSubtotal : 0);
  const hasAnySalePricing =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null) ||
    (hasActiveServerSet && resolvedServerSetUnitPrice !== null) ||
    hasAnyCustomSetPrice ||
    hasAnyExtraSaleCost;

  const discountCheck = resolveDiscountAmount({
    subtotal: grossSaleSubtotal,
    mode: discountMode,
    rawValue: discountDraft,
  });

  const orderTotals = computeDeploymentTotals({
    setCount: activeMiniSetCount,
    setUnitPrice: hasActiveMiniSet ? resolvedSetUnitPrice : null,
    serverSetCount: activeServerSetCount,
    serverSetUnitPrice: hasActiveServerSet ? resolvedServerSetUnitPrice : null,
    customSets: customSetSummaries.map((cs) => ({
      setCount: cs.setCount,
      setUnitPrice: cs.resolvedUnitPrice,
    })),
    extraSaleSubtotal: hasAnyExtraSaleCost ? extraSaleSubtotal : 0,
    discountAmount: discountCheck.valid ? discountCheck.discountAmount : 0,
  });

  const customComparableBuy = customSetSummaries.reduce(
    (sum, cs) =>
      sum +
      (cs.resolvedUnitPrice !== null && cs.buyValue > 0 ? cs.buyValue : 0),
    0,
  );
  const customComparableSale = customSetSummaries.reduce(
    (sum, cs) =>
      sum +
      (cs.resolvedUnitPrice !== null && cs.buyValue > 0 ? cs.subtotal : 0),
    0,
  );
  const hasComparableCustom = customSetSummaries.some(
    (cs) => cs.resolvedUnitPrice !== null && cs.buyValue > 0,
  );

  const totalSaleValue = orderTotals.netTotal;
  const comparableBuyTotal =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null && setBuyValue > 0
      ? setBuyValue
      : 0) +
    (hasActiveServerSet &&
    resolvedServerSetUnitPrice !== null &&
    serverSetBuyValue > 0
      ? serverSetBuyValue
      : 0) +
    customComparableBuy +
    (hasExtraComparableRow ? extraComparableBuyTotal : 0);
  const comparableGrossSaleTotal =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null && setBuyValue > 0
      ? setSubtotal
      : 0) +
    (hasActiveServerSet &&
    resolvedServerSetUnitPrice !== null &&
    serverSetBuyValue > 0
      ? serverSetSubtotal
      : 0) +
    customComparableSale +
    (hasExtraComparableRow ? extraComparableSaleTotal : 0);
  const comparableNetSaleTotal = Math.max(
    0,
    comparableGrossSaleTotal - orderTotals.appliedDiscount,
  );
  const hasComparableRow =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null && setBuyValue > 0) ||
    (hasActiveServerSet &&
      resolvedServerSetUnitPrice !== null &&
      serverSetBuyValue > 0) ||
    hasComparableCustom ||
    hasExtraComparableRow;
  const totalProfitLoss = hasComparableRow
    ? comparableNetSaleTotal - comparableBuyTotal
    : null;
  const reviewTotalValue = hasAnySalePricing ? totalSaleValue : totalBuyValue;

  const funderName = funders.find((f) => f.id === funderId)?.name ?? "—";
  const labName =
    selectedSchool?.locations.find((l) => l.id === labLocationId)?.name ?? "—";

  function canProceedStep1() {
    if (isSchool) {
      return Boolean(funderId && schoolId && labLocationId);
    }
    return Boolean(recipientName.trim() || funderId);
  }

  function getStep2Error(): string | null {
    if (isSetMode) {
      if (
        !hasActiveMiniSet &&
        !hasActiveServerSet &&
        !hasActiveProjector &&
        activeCustomSegments.length === 0
      ) {
        return "Enable at least one deployment segment";
      }
      if (hasActiveMiniSet) {
        if (activeMiniSetCount < 1) {
          return "Enter at least 1 KOOMPI Mini Station set";
        }
        if (stationMiniPcSerials.length !== activeMiniSetCount) {
          return `Select ${activeMiniSetCount} Mini PC S/N for the station sets (${stationMiniPcSerials.length}/${activeMiniSetCount} selected)`;
        }
        if (stationMonitorSerials.length !== activeMiniSetCount) {
          return `Select ${activeMiniSetCount} Monitor S/N for the station sets (${stationMonitorSerials.length}/${activeMiniSetCount} selected)`;
        }
        if (
          !setKeyboardItemId ||
          !setMousePadItemId ||
          setKeyboardItemId === setMousePadItemId
        ) {
          return "Select both Keyboard & Mouse Set and Mouse Pad products for the station sets";
        }
      }
      if (hasActiveServerSet) {
        if (activeServerSetCount < 1) {
          return "Enter at least 1 KOOMPI Content Server set";
        }
        if (serverSetMiniPcSerials.length !== activeServerSetCount) {
          return `Select ${activeServerSetCount} Mini unit S/N for KOOMPI Content Server (${serverSetMiniPcSerials.length}/${activeServerSetCount} selected)`;
        }
        if (useBulkRouterForServer) {
          if (!serverSetRouterItemId) {
            return "Select a Router item for KOOMPI Content Server";
          }
        } else if (serverSetRouterSerials.length !== activeServerSetCount) {
          return `Select ${activeServerSetCount} Router S/N for KOOMPI Content Server (${serverSetRouterSerials.length}/${activeServerSetCount} selected)`;
        }
      }
      if (hasActiveProjector && projectorSerials.length < 1) {
        return "Select at least 1 Projector S/N";
      }
      for (const cs of customSetSummaries) {
        if (cs.setCount < 1) {
          return `Enter at least 1 set for "${cs.segment.name}"`;
        }
        for (const slot of cs.segment.slots) {
          const { serialOpts, bulkOpts } = resolveCustomSlotOptions(slot);
          const slotKey = `${cs.segment.id}:${slot.id}`;
          const targetQty = cs.setCount * slot.quantityPerSet;
          if (serialOpts.length > 0 || bulkOpts.length === 0) {
            const picked = customSlotSerials[slotKey] ?? [];
            if (picked.length !== targetQty) {
              return `Select ${targetQty} ${slot.label} S/N for "${cs.segment.name}" (${picked.length}/${targetQty} selected)`;
            }
          } else {
            const chosenId = customSlotBulkIds[slotKey] ?? bulkOpts[0]?.id ?? "";
            if (!chosenId) {
              return `Select ${slot.label} for "${cs.segment.name}"`;
            }
          }
        }
      }
      for (const seg of activeCustomItemSegments) {
        const firstSlot = seg.slots[0];
        const serialCount = firstSlot
          ? (customSlotSerials[`${seg.id}:${firstSlot.id}`] ?? []).length
          : 0;
        const bulkQty = Object.values(customItemBulkCounts[seg.id] ?? {}).reduce(
          (sum, q) => sum + (Number(q) || 0),
          0,
        );
        if (serialCount + bulkQty < 1) {
          return `Select at least 1 item for "${seg.name}"`;
        }
      }
      const bulkMap = new Map(bulkItems.map((b) => [b.id, b]));
      for (const reqItem of mergedBulkSelected) {
        const stock = bulkMap.get(reqItem.itemId);
        if (stock && reqItem.quantity > stock.hqQuantity) {
          return `Not enough stock for ${stock.name} (in stock: ${stock.hqQuantity}, needed: ${reqItem.quantity})`;
        }
      }
      return null;
    }

    if (totalSelectedUnits < 1) {
      return "Select at least one item or accessory from stock";
    }
    return null;
  }

  function handleNext() {
    if (step === 1) {
      if (!canProceedStep1()) {
        toast.error(
          isSchool
            ? "Select sponsor, school, and target lab"
            : "Enter recipient name or select a partner",
        );
        return;
      }
      if (!handoverDate.trim()) {
        toast.error("Select a deployment date");
        return;
      }
      if (!warrantyCheck.valid) {
        toast.error(warrantyCheck.error);
        return;
      }
    }
    if (step === 2) {
      const step2Error = getStep2Error();
      if (step2Error) {
        toast.error(step2Error);
        return;
      }
    }
    if (step === 3) {
      if (
        hasActiveMiniSet &&
        (!setPriceCheck.valid || setPriceCheck.normalized === null)
      ) {
        toast.error("Enter a valid KOOMPI Mini Station Set Price ($)");
        return;
      }
      if (
        hasActiveServerSet &&
        (!serverSetPriceCheck.valid || serverSetPriceCheck.normalized === null)
      ) {
        toast.error("Enter a valid KOOMPI Content Server Set Price ($)");
        return;
      }
      for (const cs of customSetSummaries) {
        if (!cs.priceCheck.valid || cs.priceCheck.normalized === null) {
          toast.error(`Enter a valid Price ($) for "${cs.segment.name}"`);
          return;
        }
      }
      for (const { row } of individualProductRows) {
        const check = normalizePriceDraft(getRowSaleCostDraft(row));
        if (!check.valid) {
          toast.error(`Invalid Sale Price for "${row.name}"`);
          return;
        }
      }
      if (!discountCheck.valid) {
        toast.error(discountCheck.error ?? "Invalid discount");
        return;
      }
    }
    setStep((s) => Math.min(4, s + 1));
  }

  const deliveryToName = isSchool
    ? (selectedSchool?.name ?? "—")
    : recipientName.trim() || funderName;
  const deliveryContactPerson = isSchool
    ? recipientName.trim() || createdReceipt?.signedBy || ""
    : createdReceipt?.signedBy && createdReceipt.signedBy !== deliveryToName
      ? createdReceipt.signedBy
      : "";

  const deliveryNoteData: DeliveryNoteData = {
    deploymentNo: createdReceipt?.deploymentNo ?? "PREVIEW",
    allocationType,
    date: handoverDate,
    toName: deliveryToName,
    contactPerson: deliveryContactPerson,
    phoneNumber: recipientPhone.trim(),
    province: (isSchool ? selectedSchool?.province : "") || "",
    address: (isSchool ? selectedSchool?.address : "") || "",
    items: buildDeliveryNoteItems({
      setCount: hasActiveMiniSet ? activeMiniSetCount : null,
      setComponents: setProductRows.map((row) => ({
        name: row.name,
        category: row.category,
        remarkLines: row.remarkLines,
      })),
      serverSetCount: hasActiveServerSet ? activeServerSetCount : null,
      serverSetComponents: serverSetProductRows.map((row) => ({
        name: row.name,
        category: row.category,
        remarkLines: row.remarkLines,
      })),
      customSets: customSetSummaries.map((cs) => ({
        title: cs.segment.deliveryTitle,
        setCount: cs.setCount,
        components: cs.productRows.map((row) => ({
          name: row.name,
          category: row.category,
          remarkLines: row.remarkLines,
        })),
      })),
      extraItems: individualProductRows.map(({ row }) => ({
        name: row.name,
        qty: row.qty,
        remarkLines: row.remarkLines,
      })),
    }),
    koompiRepName: null,
    schoolRepName: createdReceipt?.signedBy || null,
    signedAtLabel: createdReceipt?.signedBy ? handoverDate : null,
    note: notes || null,
  };

  function handleSaveDeployment() {
    if (!handoverDate.trim()) {
      toast.error("Select a deployment date");
      return;
    }
    if (!warrantyCheck.valid) {
      toast.error(warrantyCheck.error);
      return;
    }
    if (
      hasActiveMiniSet &&
      (!setPriceCheck.valid || setPriceCheck.normalized === null)
    ) {
      toast.error("Enter a valid KOOMPI Mini Station Set Price ($)");
      return;
    }
    if (
      hasActiveServerSet &&
      (!serverSetPriceCheck.valid || serverSetPriceCheck.normalized === null)
    ) {
      toast.error("Enter a valid KOOMPI Content Server Set Price ($)");
      return;
    }
    for (const cs of customSetSummaries) {
      if (!cs.priceCheck.valid || cs.priceCheck.normalized === null) {
        toast.error(`Enter a valid Price ($) for "${cs.segment.name}"`);
        return;
      }
    }
    if (!discountCheck.valid) {
      toast.error(discountCheck.error ?? "Invalid discount");
      return;
    }

    const saleCostsPayload: Array<{ itemId: string; saleCost: string | null }> =
      [];
    for (const { row } of individualProductRows) {
      const check = normalizePriceDraft(getRowSaleCostDraft(row));
      if (!check.valid) {
        toast.error(`Invalid Sale Price for "${row.name}"`);
        return;
      }
      if (check.normalized !== null || row.defaultSaleCost !== null) {
        saleCostsPayload.push({
          itemId: row.itemId,
          saleCost: check.normalized,
        });
      }
    }

    const combinedExtraSerials = Array.from(
      new Set([
        ...(hasActiveProjector ? activeProjectorSerials : []),
        ...activeCustomItemSerials,
        ...(showExtraUnique ? extraSerials : []),
      ]),
    );

    const combinedExtraBulk = (() => {
      const map = new Map<string, number>();
      for (const b of activeCustomItemBulk) {
        map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
      }
      if (showExtraUnique) {
        for (const b of extraBulkSelected) {
          map.set(b.itemId, (map.get(b.itemId) ?? 0) + b.quantity);
        }
      }
      return Array.from(map.entries()).map(([itemId, quantity]) => ({
        itemId,
        quantity,
      }));
    })();

    startTransition(async () => {
      const res = await createDeploymentAction({
        allocationType,
        pickMode,
        setCount: hasActiveMiniSet ? activeMiniSetCount : null,
        setUnitPrice: hasActiveMiniSet ? setPriceCheck.normalized : null,
        serverSetCount: hasActiveServerSet ? activeServerSetCount : null,
        serverSetUnitPrice: hasActiveServerSet
          ? serverSetPriceCheck.normalized
          : null,
        customSets: customSetSummaries.map((cs) => ({
          segmentId: cs.segment.id,
          title: cs.segment.deliveryTitle,
          setCount: cs.setCount,
          unitPrice: cs.priceCheck.normalized,
          serialNumbers: cs.serialNumbers,
          bulkItems: cs.bulkItems,
        })),
        discountAmount:
          orderTotals.appliedDiscount > 0
            ? orderTotals.appliedDiscount.toFixed(2)
            : null,
        funderId: funderId || null,
        schoolId: isSchool ? schoolId : null,
        labLocationId: isSchool ? labLocationId : null,
        recipientName: recipientName || null,
        recipientPhone: recipientPhone || null,
        handoverDate,
        warrantyMonths: warrantyCheck.months,
        stationCount: Math.max(1, totalSelectedUnits),
        setMiniPcSerials: hasActiveMiniSet ? stationMiniPcSerials : [],
        setMonitorSerials: hasActiveMiniSet ? stationMonitorSerials : [],
        setBulkItems: hasActiveMiniSet ? setBulkSelected : [],
        serverSetMiniPcSerials: hasActiveServerSet
          ? serverSetMiniPcSerials
          : [],
        serverSetRouterSerials:
          hasActiveServerSet && !useBulkRouterForServer
            ? serverSetRouterSerials
            : [],
        serverSetBulkItems: hasActiveServerSet ? serverSetBulkSelected : [],
        miniPcSerials: showExtraUnique ? miniPcSerials : [],
        monitorSerials: showExtraUnique ? monitorSerials : [],
        extraSerials: combinedExtraSerials,
        bulkItems: combinedExtraBulk,
        saleCosts: saleCostsPayload,
        notes,
        handoverSignedBy: null,
        handoverSignature: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(DEPLOYMENT_DRAFT_STORAGE_KEY);
        } catch {
          // Ignore storage access errors
        }
      }
      setDraftSavedAt(null);
      toast.success(
        `Deployment ${res.data.deploymentNo} saved (Pending Delivery). Ready to print Delivery Note or confirm signature.`,
      );
      if (!handoverSignedBy.trim()) {
        setHandoverSignedBy(recipientName.trim());
      }
      if (!signContactPhone.trim()) {
        setSignContactPhone(recipientPhone.trim());
      }
      setCreatedReceipt({
        id: res.data.id,
        deploymentNo: res.data.deploymentNo,
        signedBy: null,
        proofImage: null,
      });
    });
  }

  function handleConfirmDeliverySign() {
    if (!createdReceipt) return;
    if (!handoverSignedBy.trim()) {
      toast.error(`Enter the ${sendTypeMeta.receiverFieldLabel.toLowerCase()}`);
      return;
    }
    if (!signContactPhone.trim()) {
      toast.error("Enter the contact number");
      return;
    }
    if (!handoverProofImage) {
      toast.error("Upload the reference photo before confirming");
      return;
    }

    startTransition(async () => {
      const res = await confirmDeploymentDeliveryAction({
        deploymentId: createdReceipt.id,
        handoverSignedBy: handoverSignedBy.trim(),
        recipientPhone: signContactPhone.trim(),
        handoverSignature: handoverSignedBy.trim(),
        handoverProofImage,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data.recipientPhone) {
        setRecipientPhone(res.data.recipientPhone);
      }
      toast.success(
        `Confirmed delivered & signed by ${res.data.handoverSignedBy}`,
      );
      setCreatedReceipt((prev) =>
        prev
          ? {
              ...prev,
              signedBy: res.data.handoverSignedBy,
              proofImage: res.data.handoverProofImage,
            }
          : prev,
      );
    });
  }

  function handleCancelCreatedDeployment() {
    if (!createdReceipt) return;
    const target = createdReceipt;
    startTransition(async () => {
      const res = await cancelDeploymentAction({
        deploymentId: target.id,
        reason: cancelReason.trim() || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const nextReason = cancelReason.trim() || null;
      toast.success(
        `Cancelled ${target.deploymentNo} and returned items to stock`,
      );
      setCancelledNoteData({
        ...deliveryNoteData,
        deploymentNo: target.deploymentNo,
        cancelledAt: new Date().toISOString().slice(0, 10),
        cancelReason: nextReason,
        originalItemCount: totalSelectedUnits,
      });
      setCancelOpen(false);
      setCancelReason("");
      setCreatedReceipt(null);
      setHandoverSignedBy("");
      setSignContactPhone("");
      setHandoverProofImage(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-2 min-[1740px]:grid-cols-[1fr_minmax(0,80rem)_1fr] min-[1740px]:gap-4 print:hidden">
        <div className="hidden md:block min-[1740px]:flex min-[1740px]:justify-start">
          <Link
            href="/deployments"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-ml-2 h-7 gap-1.5 text-slate-600 min-[1740px]:ml-0",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="mx-auto w-full max-w-7xl">
          <PageHeader
            title="New Deployment"
            backHref="/deployments"
            mobileBackOnly
            badge={
              !createdReceipt && draftSavedAt ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                  <BookmarkCheck className="h-3 w-3" />
                  Saved
                </span>
              ) : null
            }
            actions={
              !createdReceipt ? (
                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                  {step === 2 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50"
                      onClick={() =>
                        openQuickStockIn({ title: "Quick Stock In" })
                      }
                    >
                      <PackagePlus className="h-3.5 w-3.5 text-sky-600" />
                      Stock In
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50"
                    onClick={handleSaveDraftNow}
                  >
                    <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Save
                  </Button>
                  {totalSelectedUnits > 0 || draftSavedAt ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 rounded-lg px-2 text-xs text-slate-500 hover:text-rose-600"
                      onClick={handleClearDraft}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  ) : null}
                </div>
              ) : null
            }
          />
        </div>

        <div className="hidden min-[1740px]:block" aria-hidden="true" />
      </div>

      <div className="mx-auto w-full max-w-7xl space-y-4 print:max-w-none print:space-y-0">
      {/* Unified 4-step progress bar */}
      <nav
        aria-label="Deployment steps"
        className="grid grid-cols-2 divide-y divide-slate-200/75 overflow-hidden rounded-xl border border-slate-200/85 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 print:hidden"
      >
        {WIZARD_STEPS.map((ws) => {
          const active = step === ws.id;
          const done = step > ws.id;
          const clickable = !createdReceipt && ws.id < step;
          return (
            <button
              key={ws.id}
              type="button"
              disabled={!clickable && !active}
              onClick={() => {
                if (clickable) setStep(ws.id);
              }}
              className={cn(
                "flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs transition-colors",
                active
                  ? "bg-sky-50/75 text-slate-900"
                  : done
                    ? "bg-white text-slate-700 hover:bg-slate-50/80"
                    : "cursor-default bg-white text-slate-400",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold",
                  active
                    ? "bg-sky-600 text-white"
                    : done
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-400",
                )}
              >
                {done ? "✓" : ws.id}
              </span>
              <span className={cn("truncate", active ? "font-semibold" : "font-medium")}>
                {ws.title}
              </span>
            </button>
          );
        })}
      </nav>

      <SurfaceSection bodyClassName="space-y-4">
        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Send Type</Label>
              <div className="flex flex-wrap gap-1.5">
                {ALLOCATION_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => handleAllocationTypeChange(t.value)}
                    className={filterPillClassName(allocationType === t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {isSchool ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Funder
                      <RequiredMark />
                    </Label>
                    <Select
                      value={funderId}
                      onValueChange={(v) => v && setFunderId(v)}
                    >
                      <SelectTrigger className="h-9 w-full text-xs">
                        <SelectValue>
                          {(() => {
                            const f = funders.find(
                              (item) => item.id === funderId,
                            );
                            return f
                              ? `${f.name}${f.organization ? ` (${f.organization})` : ""}`
                              : "Select sponsor";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {funders.map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.name}
                            {f.organization ? ` (${f.organization})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      School
                      <RequiredMark />
                    </Label>
                    <Select
                      value={schoolId}
                      onValueChange={(v) => v && handleSchoolChange(v)}
                    >
                      <SelectTrigger className="h-9 w-full text-xs">
                        <SelectValue>
                          {schoolsList.find((s) => s.id === schoolId)?.name ??
                            "Select school"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {schoolsList.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Lab
                      <RequiredMark />
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={labLocationId}
                        onValueChange={(v) => v && handleLabChange(v)}
                      >
                        <SelectTrigger className="h-9 flex-1 text-xs">
                          <SelectValue>
                            {selectedSchool?.locations.find(
                              (l) => l.id === labLocationId,
                            )?.name ?? "Select lab"}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {(selectedSchool?.locations ?? []).map((l) => (
                            <SelectItem key={l.id} value={l.id}>
                              {l.name} ({l.itemCount} items)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        className="h-9 w-9 shrink-0"
                        onClick={() => {
                          const nextNum =
                            (selectedSchool?.locations.length ?? 0) + 1;
                          setNewLabName(`Computer Lab ${nextNum}`);
                          setAddLabOpen(true);
                        }}
                        disabled={!schoolId || !canManageInventory}
                        aria-label="Add new lab to school"
                        title={
                          !canManageInventory
                            ? "Manager or Admin access required"
                            : "Add another lab to this school"
                        }
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Teacher / Receiver Name</Label>
                    <Input
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Teacher or receiver name"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Teacher Phone Number</Label>
                    <Input
                      value={recipientPhone}
                      onChange={(e) => setRecipientPhone(e.target.value)}
                      placeholder="e.g. 097 850 7575"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">
                    Name / Company
                    <RequiredMark />
                  </Label>
                  <Input
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Person or group name"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phone</Label>
                  <Input
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="012 345 678"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Sponsor (optional)</Label>
                  <Select
                    value={funderId || "__none__"}
                    onValueChange={(v) =>
                      setFunderId(!v || v === "__none__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue>
                        {funderId
                          ? (funders.find((f) => f.id === funderId)?.name ??
                            "Optional")
                          : "None"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {funders.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">
                  Date
                  <RequiredMark />
                </Label>
                <Input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="warranty-months" className="text-xs">
                  Warranty (months)
                  <RequiredMark />
                </Label>
                <Input
                  id="warranty-months"
                  type="number"
                  min={MIN_WARRANTY_MONTHS}
                  max={MAX_WARRANTY_MONTHS}
                  step={1}
                  required
                  aria-invalid={!warrantyCheck.valid}
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  className={cn(
                    "h-9 font-mono text-xs",
                    !warrantyCheck.valid &&
                      "border-rose-500 bg-rose-50/40 text-rose-900 focus-visible:border-rose-500 focus-visible:ring-rose-200",
                  )}
                />
                {!warrantyCheck.valid && (
                  <p role="alert" className="text-[11px] font-medium text-rose-600">
                    {warrantyCheck.error}
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : step === 2 ? (
          <div className="space-y-3.5">
            <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-slate-50/60">
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    Mode
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200/80 bg-white p-0.5">
                    {(
                      [
                        { value: "UNIQUE", label: "Unique" },
                        { value: "SET", label: "Set" },
                        { value: "SET_AND_UNIQUE", label: "Set + Unique" },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.value}
                        type="button"
                        onClick={() => setPickMode(mode.value)}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                          pickMode === mode.value
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:text-slate-900",
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {isSchool ? (
                    <span className="max-w-[240px] truncate text-slate-600">
                      <span className="font-medium text-slate-900">
                        {selectedSchool?.name ?? "—"}
                      </span>{" "}
                      · {labName}
                    </span>
                  ) : null}
                  <span className="rounded-md border border-slate-200/80 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                    {totalSelectedUnits} picked
                  </span>
                </div>
              </div>

              {isSetMode ? (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/75 bg-white/80 px-3.5 py-2">
                  <span className="mr-1 text-[11px] font-medium text-slate-500">
                    Segments
                  </span>
                  <button
                    type="button"
                    onClick={() => togglePackageSegment("mini")}
                    className={filterPillClassName(includeMiniSet)}
                  >
                    Mini Station
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePackageSegment("server")}
                    className={filterPillClassName(includeServerSet)}
                  >
                    Content Server
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePackageSegment("projector")}
                    className={filterPillClassName(includeProjector)}
                  >
                    Projector
                  </button>
                  {customSegmentList.map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => toggleCustomSegment(seg.id)}
                      className={filterPillClassName(
                        activeCustomSegmentIds.includes(seg.id),
                      )}
                    >
                      {seg.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCustomSegmentDialogOpen(true)}
                    className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-sky-400 hover:text-sky-700"
                  >
                    <Plus className="h-3 w-3" />
                    Custom
                  </button>
                </div>
              ) : null}
            </div>

            {hasActiveMiniSet ? (
              <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      KOOMPI Mini Station Set
                    </span>
                    <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 ring-1 ring-slate-200/75">
                      ${DEFAULT_SET_UNIT_PRICE}/set
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Sets *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={2000}
                      value={setCountDraft}
                      onChange={(e) => setSetCountDraft(e.target.value)}
                      className="h-8 w-20 bg-white text-right font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-3 p-3.5">

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Set Mini PC S/N ({stationMiniPcSerials.length}/
                        {parsedSetCount} · {availableMiniStationMiniPcs.length} in
                        stock)
                      </Label>
                      {renderAddStockButton(
                        {
                          category: "MINI_PC",
                          trackingMode: "SERIALIZED",
                          title: "Stock In Mini PC",
                        },
                        { empty: availableMiniStationMiniPcs.length === 0 },
                      )}
                    </div>
                    <StockSerialPicker
                      value={stationMiniPcSerials}
                      onChange={handleSetMiniPcChange}
                      options={availableMiniStationMiniPcs}
                      targetCount={parsedSetCount}
                      placeholder="Select Mini PC S/N..."
                      searchPlaceholder="Search S/N or model..."
                      emptyStockText="No Mini PC in stock"
                      testId="set-mini-pc-stock-picker"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Set Monitor S/N ({stationMonitorSerials.length}/
                        {parsedSetCount} · {availableMonitors.length} in stock)
                      </Label>
                      {renderAddStockButton(
                        {
                          category: "MONITOR",
                          trackingMode: "SERIALIZED",
                          title: "Stock In Monitor",
                        },
                        { empty: availableMonitors.length === 0 },
                      )}
                    </div>
                    <StockSerialPicker
                      value={stationMonitorSerials}
                      onChange={handleSetMonitorChange}
                      options={availableMonitors}
                      targetCount={parsedSetCount}
                      placeholder="Select Monitor S/N..."
                      searchPlaceholder="Search S/N or model..."
                      emptyStockText="No Monitor in stock"
                      testId="set-monitor-stock-picker"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Keyboard &amp; Mouse ({parsedSetCount})
                      </Label>
                      {(() => {
                        const found = bulkItems.find(
                          (b) => b.id === setKeyboardItemId,
                        );
                        return renderAddStockButton(
                          {
                            category: "KEYBOARD",
                            trackingMode: "BULK",
                            title: "Stock In Keyboard & Mouse",
                          },
                          {
                            empty:
                              !found || found.hqQuantity < parsedSetCount,
                          },
                        );
                      })()}
                    </div>
                    <Select
                      value={setKeyboardItemId}
                      onValueChange={(v) => v && setSetKeyboardItemId(v)}
                    >
                      <SelectTrigger className="h-8 bg-white text-xs">
                        <SelectValue>
                          {(() => {
                            const found = bulkItems.find(
                              (b) => b.id === setKeyboardItemId,
                            );
                            return found
                              ? `${found.name} (${found.hqQuantity} in stock)`
                              : "Select Keyboard & Mouse Set";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {resolvedKeyboardOptions.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.name} ({item.hqQuantity} in stock)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Mouse Pad ({parsedSetCount})
                      </Label>
                      {(() => {
                        const found = bulkItems.find(
                          (b) => b.id === setMousePadItemId,
                        );
                        return renderAddStockButton(
                          {
                            category: "MOUSE_PAD",
                            trackingMode: "BULK",
                            title: "Stock In Mouse Pad",
                          },
                          {
                            empty:
                              !found || found.hqQuantity < parsedSetCount,
                          },
                        );
                      })()}
                    </div>
                    <Select
                      value={setMousePadItemId}
                      onValueChange={(v) => v && setSetMousePadItemId(v)}
                    >
                      <SelectTrigger className="h-8 bg-white text-xs">
                        <SelectValue>
                          {(() => {
                            const found = bulkItems.find(
                              (b) => b.id === setMousePadItemId,
                            );
                            return found
                              ? `${found.name} (${found.hqQuantity} in stock)`
                              : "Select Mouse Pad";
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {resolvedMousePadOptions.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            {item.name} ({item.hqQuantity} in stock)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                </div>
              </div>
            ) : null}

            {hasActiveServerSet ? (
              <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      KOOMPI Content Server
                    </span>
                    {resolvedServerSetUnitPrice !== null ? (
                      <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 ring-1 ring-slate-200/75">
                        {formatCurrency(resolvedServerSetUnitPrice)}/set
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Sets *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={2000}
                      value={serverSetCountDraft}
                      onChange={(e) => setServerSetCountDraft(e.target.value)}
                      className="h-8 w-20 bg-white text-right font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="p-3.5">

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        Content Server S/N ({serverSetMiniPcSerials.length}/
                        {parsedServerSetCount} · {availableServerMiniPcs.length}{" "}
                        in stock)
                      </Label>
                      {renderAddStockButton(
                        {
                          hint: "content server",
                          category: "MINI_PC",
                          trackingMode: "SERIALIZED",
                          title: "Stock In Content Server",
                        },
                        { empty: availableServerMiniPcs.length === 0 },
                      )}
                    </div>
                    <StockSerialPicker
                      value={serverSetMiniPcSerials}
                      onChange={handleServerMiniPcChange}
                      options={availableServerMiniPcs}
                      targetCount={parsedServerSetCount}
                      placeholder="Select Content Server S/N..."
                      searchPlaceholder="Search S/N or server..."
                      emptyStockText="No Content Server in stock"
                      testId="server-set-mini-pc-picker"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        {useBulkRouterForServer
                          ? `Router (${parsedServerSetCount})`
                          : `Router S/N (${serverSetRouterSerials.length}/${parsedServerSetCount} · ${resolvedSerializedRouterOptions.length} in stock)`}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        {renderAddStockButton(
                          {
                            hint: "router",
                            trackingMode: useBulkRouterForServer
                              ? "BULK"
                              : "SERIALIZED",
                            title: "Stock In Router",
                          },
                          {
                            empty:
                              !useBulkRouterForServer &&
                              resolvedSerializedRouterOptions.length === 0,
                          },
                        )}
                        {serializedRouterMatches.length > 0 &&
                        routerBulkMatches.length > 0 ? (
                          <div className="flex items-center rounded-md border border-sky-200 bg-white p-0.5 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => setServerRouterPickMode("SERIAL")}
                            className={cn(
                              "rounded px-1.5 py-0.5 font-medium",
                              !useBulkRouterForServer
                                ? "bg-sky-600 text-white"
                                : "text-slate-600",
                            )}
                          >
                            S/N
                          </button>
                          <button
                            type="button"
                            onClick={() => setServerRouterPickMode("BULK")}
                            className={cn(
                              "rounded px-1.5 py-0.5 font-medium",
                              useBulkRouterForServer
                                ? "bg-sky-600 text-white"
                                : "text-slate-600",
                            )}
                          >
                            Bulk
                          </button>
                      </div>
                        ) : null}
                      </div>
                    </div>

                    {useBulkRouterForServer ? (
                      <Select
                        value={serverSetRouterItemId}
                        onValueChange={(v) => v && setServerSetRouterItemId(v)}
                      >
                        <SelectTrigger className="h-8 bg-white text-xs">
                          <SelectValue>
                            {(() => {
                              const found = bulkItems.find(
                                (b) => b.id === serverSetRouterItemId,
                              );
                              return found
                                ? `${found.name} (${found.hqQuantity} in stock)`
                                : "Select Router item";
                            })()}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {resolvedBulkRouterOptions.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name} ({item.hqQuantity} in stock)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <StockSerialPicker
                        value={serverSetRouterSerials}
                        onChange={handleServerRouterSerialChange}
                        options={resolvedSerializedRouterOptions}
                        targetCount={parsedServerSetCount}
                        placeholder="Select Router S/N..."
                        searchPlaceholder="Search S/N or router..."
                        emptyStockText="No Router S/N in stock"
                        testId="server-set-router-picker"
                      />
                    )}
                  </div>
                </div>
                </div>
              </div>
            ) : null}

            {hasActiveProjector ? (
              <div className="overflow-hidden rounded-xl border border-slate-200/85 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Projector
                    </span>
                    {(() => {
                      const unitPrice =
                        averageSaleCostForSerials(projectorSerials) ??
                        (availableProjectors[0]?.item.saleCost
                          ? Number(availableProjectors[0].item.saleCost)
                          : null);
                      return unitPrice !== null ? (
                        <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 ring-1 ring-slate-200/75">
                          {formatCurrency(unitPrice)}/unit
                        </span>
                      ) : null;
                    })()}
                  </div>
                </div>
                <div className="p-3.5">

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs">
                      Projector S/N ({projectorSerials.length} selected ·{" "}
                      {availableProjectors.length} in stock)
                    </Label>
                    {renderAddStockButton(
                      {
                        hint: "projector",
                        trackingMode: "SERIALIZED",
                        title: "Stock In Projector",
                      },
                      { empty: availableProjectors.length === 0 },
                    )}
                  </div>
                  <StockSerialPicker
                    value={projectorSerials}
                    onChange={handleProjectorChange}
                    options={availableProjectors}
                    placeholder="Select Projector S/N..."
                    searchPlaceholder="Search S/N or projector..."
                    emptyStockText="No Projector in stock"
                    testId="projector-stock-picker"
                  />
                </div>
                </div>
              </div>
            ) : null}

            {customSetSummaries.map((cs) => {
              const seg = cs.segment;
              return (
                <div
                  key={seg.id}
                  className="overflow-hidden rounded-xl border border-slate-200/85 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {seg.name}
                      </span>
                      {cs.resolvedUnitPrice !== null ? (
                        <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 ring-1 ring-slate-200/75">
                          {formatCurrency(cs.resolvedUnitPrice)}/set
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs">Sets *</Label>
                      <Input
                        type="number"
                        min={1}
                        max={2000}
                        value={customSetCounts[seg.id] ?? "1"}
                        onChange={(e) =>
                          setCustomSetCounts((prev) => ({
                            ...prev,
                            [seg.id]: e.target.value,
                          }))
                        }
                        className="h-8 w-20 bg-white text-right font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div
                    className={cn(
                      "grid gap-3 p-3.5",
                      seg.slots.length > 1 ? "lg:grid-cols-2" : "lg:grid-cols-1",
                    )}
                  >
                    {seg.slots.map((slot) => {
                      const slotKey = `${seg.id}:${slot.id}`;
                      const { serialOpts, bulkOpts } =
                        resolveCustomSlotOptions(slot);
                      const targetQty = cs.setCount * slot.quantityPerSet;

                      if (serialOpts.length > 0 || bulkOpts.length === 0) {
                        const picked = customSlotSerials[slotKey] ?? [];
                        return (
                          <div key={slot.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="text-xs">
                                {slot.label} S/N ({picked.length}/{targetQty} ·{" "}
                                {serialOpts.length} in stock)
                              </Label>
                              {renderAddStockButton(
                                {
                                  ...(slot.matchType === "ITEM"
                                    ? { itemId: slot.matchValue }
                                    : { category: slot.matchValue }),
                                  hint: slot.label,
                                  trackingMode: "SERIALIZED",
                                  title: `Stock In ${slot.label}`,
                                },
                                { empty: serialOpts.length === 0 },
                              )}
                            </div>
                            <StockSerialPicker
                              value={picked}
                              onChange={(next) =>
                                handleCustomSlotSerialChange(slotKey, next)
                              }
                              options={serialOpts}
                              targetCount={targetQty}
                              placeholder={`Select ${slot.label} S/N...`}
                              searchPlaceholder={`Search ${slot.label} S/N...`}
                              emptyStockText={`No ${slot.label} in stock`}
                            />
                          </div>
                        );
                      }

                      const chosenBulkId =
                        customSlotBulkIds[slotKey] ?? bulkOpts[0]?.id ?? "";
                      return (
                        <div key={slot.id} className="space-y-1">
                          <Label className="text-xs">
                            {slot.label} ({targetQty})
                          </Label>
                          <Select
                            value={chosenBulkId}
                            onValueChange={(v) =>
                              v &&
                              setCustomSlotBulkIds((prev) => ({
                                ...prev,
                                [slotKey]: v,
                              }))
                            }
                          >
                            <SelectTrigger className="h-8 bg-white text-xs">
                              <SelectValue>
                                {(() => {
                                  const found = bulkItems.find(
                                    (b) => b.id === chosenBulkId,
                                  );
                                  return found
                                    ? `${found.name} (${found.hqQuantity} in stock)`
                                    : `Select ${slot.label}`;
                                })()}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {bulkOpts.map((item) => (
                                <SelectItem key={item.id} value={item.id}>
                                  {item.name} ({item.hqQuantity} in stock)
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {activeCustomItemSegments.map((seg) => {
              const slot = seg.slots[0];
              if (!slot) return null;
              const slotKey = `${seg.id}:${slot.id}`;
              const { serialOpts, bulkOpts } = resolveCustomSlotOptions(slot);
              const pickedSerials = customSlotSerials[slotKey] ?? [];
              const unitPrice =
                serialOpts.length > 0
                  ? (averageSaleCostForSerials(pickedSerials) ??
                    (serialOpts[0]?.item.saleCost
                      ? Number(serialOpts[0].item.saleCost)
                      : null))
                  : bulkOpts[0]?.saleCost
                    ? Number(bulkOpts[0].saleCost)
                    : null;

              return (
                <div
                  key={seg.id}
                  className="overflow-hidden rounded-xl border border-slate-200/85 bg-white"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {seg.name}
                      </span>
                      {unitPrice !== null ? (
                        <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600 ring-1 ring-slate-200/75">
                          {formatCurrency(unitPrice)}/unit
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="p-3.5">

                  {serialOpts.length > 0 || bulkOpts.length === 0 ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs">
                          {slot.label} S/N ({pickedSerials.length} selected ·{" "}
                          {serialOpts.length} in stock)
                        </Label>
                        {renderAddStockButton(
                          {
                            ...(slot.matchType === "ITEM"
                              ? { itemId: slot.matchValue }
                              : { category: slot.matchValue }),
                            hint: slot.label,
                            trackingMode: "SERIALIZED",
                            title: `Stock In ${slot.label}`,
                          },
                          { empty: serialOpts.length === 0 },
                        )}
                      </div>
                      <StockSerialPicker
                        value={pickedSerials}
                        onChange={(next) =>
                          handleCustomSlotSerialChange(slotKey, next)
                        }
                        options={serialOpts}
                        placeholder={`Select ${slot.label} S/N...`}
                        searchPlaceholder={`Search ${slot.label} S/N...`}
                        emptyStockText={`No ${slot.label} in stock`}
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className="text-xs">{slot.label} Quantity</Label>
                      <StockBulkPicker
                        items={bulkOpts}
                        selectedCounts={customItemBulkCounts[seg.id] ?? {}}
                        onChange={(next) =>
                          setCustomItemBulkCounts((prev) => ({
                            ...prev,
                            [seg.id]: next,
                          }))
                        }
                        defaultQuantity={1}
                      />
                    </div>
                  )}
                  </div>
                </div>
              );
            })}

            {showExtraUnique ? (
              <div
                className={cn(
                  isSetMode
                    ? "overflow-hidden rounded-xl border border-slate-200/85 bg-white"
                    : "space-y-3",
                )}
              >
                {isSetMode ? (
                  <div className="border-b border-slate-100 bg-slate-50/75 px-3.5 py-2.5">
                    <p className="text-xs font-semibold text-slate-900">
                      Extra Unique Items
                    </p>
                  </div>
                ) : null}

                <div className={cn("space-y-3", isSetMode && "p-3.5")}>
                <div
                  className={cn(
                    "grid gap-3",
                    availableExtras.length > 0
                      ? "lg:grid-cols-3"
                      : "lg:grid-cols-2",
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        {isSetMode ? "Extra Mini PC" : "Mini PC S/N"} (
                        {availableExtraMiniPcs.length} in stock)
                      </Label>
                      {renderAddStockButton(
                        {
                          category: "MINI_PC",
                          trackingMode: "SERIALIZED",
                          title: "Stock In Mini PC",
                        },
                        { empty: availableExtraMiniPcs.length === 0 },
                      )}
                    </div>
                    <StockSerialPicker
                      value={miniPcSerials}
                      onChange={setMiniPcSerials}
                      options={availableExtraMiniPcs}
                      placeholder="Select Mini PC S/N..."
                      searchPlaceholder="Search S/N or model..."
                      emptyStockText="No Mini PC in stock"
                      testId="mini-pc-stock-picker"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">
                        {isSetMode ? "Extra Monitor" : "Monitor S/N"} (
                        {availableExtraMonitors.length} in stock)
                      </Label>
                      {renderAddStockButton(
                        {
                          category: "MONITOR",
                          trackingMode: "SERIALIZED",
                          title: "Stock In Monitor",
                        },
                        { empty: availableExtraMonitors.length === 0 },
                      )}
                    </div>
                    <StockSerialPicker
                      value={monitorSerials}
                      onChange={setMonitorSerials}
                      options={availableExtraMonitors}
                      placeholder="Select Monitor S/N..."
                      searchPlaceholder="Search S/N or model..."
                      emptyStockText="No Monitor in stock"
                      testId="monitor-stock-picker"
                    />
                  </div>

                  {availableExtraOtherSerials.length > 0 ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs">
                          Other S/N ({availableExtraOtherSerials.length} in stock)
                        </Label>
                        {renderAddStockButton({
                          trackingMode: "SERIALIZED",
                          title: "Stock In Item",
                        })}
                      </div>
                      <StockSerialPicker
                        value={extraSerials}
                        onChange={setExtraSerials}
                        options={availableExtraOtherSerials}
                        placeholder="Select other S/N..."
                        searchPlaceholder="Search S/N or item..."
                        emptyStockText="No other S/N in stock"
                        testId="extra-stock-picker"
                      />
                    </div>
                  ) : null}
                </div>

                {bulkItems.length > 0 ? (
                  <div className="space-y-1.5 border-t pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-semibold">
                        {isSetMode ? "Extra Accessories" : "Accessories"}
                      </Label>
                      {renderAddStockButton({
                        trackingMode: "BULK",
                        title: "Stock In Accessory",
                      })}
                    </div>
                    <StockBulkPicker
                      items={extraBulkOptions}
                      selectedCounts={bulkCounts}
                      onChange={setBulkCounts}
                      defaultQuantity={1}
                      testId="accessory-stock-picker"
                    />
                  </div>
                ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : step === 3 ? (
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 divide-y divide-slate-200/75 overflow-hidden rounded-xl border border-slate-200/85 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500">Items</p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                  <span className="font-mono text-base font-semibold tabular-nums text-slate-900">
                    {totalSelectedUnits}
                  </span>
                  {hasActiveMiniSet ||
                  hasActiveServerSet ||
                  hasActiveProjector ||
                  activeCustomSegments.length > 0 ? (
                    <span className="text-[11px] font-medium text-sky-700">
                      {[
                        hasActiveMiniSet
                          ? `${activeMiniSetCount} mini set${activeMiniSetCount === 1 ? "" : "s"}`
                          : null,
                        hasActiveServerSet
                          ? `${activeServerSetCount} server`
                          : null,
                        hasActiveProjector
                          ? `${projectorSerials.length} proj`
                          : null,
                        ...customSetSummaries.map(
                          (cs) => `${cs.setCount} ${cs.segment.name}`,
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="border-l border-slate-200/75 px-4 py-3 lg:border-l-0">
                <p className="text-[11px] font-medium text-slate-500">Buy Cost</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">
                  {totalBuyValue > 0 ? formatCurrency(totalBuyValue) : "—"}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500">
                  Net Total
                </p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                  <span className="text-base font-semibold tabular-nums text-emerald-700">
                    {hasAnySalePricing ? formatCurrency(totalSaleValue) : "—"}
                  </span>
                  {orderTotals.appliedDiscount > 0 ? (
                    <span className="font-mono text-[10.5px] font-medium text-amber-700">
                      (-{formatCurrency(orderTotals.appliedDiscount)})
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="border-l border-slate-200/75 px-4 py-3 lg:border-l-0">
                <p className="text-[11px] font-medium text-slate-500">
                  Profit / Loss
                </p>
                <div className="mt-1">
                  <ProfitLossPill
                    diff={totalProfitLoss}
                    className="px-2 py-0.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200/85">
              <Table compact className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <TableHead className="w-[34%]">Product</TableHead>
                    <TableHead className="w-[9%]">Qty</TableHead>
                    <TableHead className="w-[13%]">Buy Cost</TableHead>
                    <TableHead className="w-[16%]">Sale $</TableHead>
                    <TableHead className="w-[13%]">P / L</TableHead>
                    <TableHead className="w-[15%] text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {hasActiveMiniSet ? (
                    <TableRow className="h-11 bg-sky-50/40 text-xs">
                      <TableCell className="min-w-0 max-w-[260px]">
                        <div className="truncate font-semibold text-slate-900">
                          KOOMPI Mini Station Set
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {stationMiniPcSerials.length} PC ·{" "}
                          {stationMonitorSerials.length} Mon ·{" "}
                          {activeMiniSetCount} KB · {activeMiniSetCount} Pad
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums text-slate-800">
                        {activeMiniSetCount}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-700">
                        {setBuyValue > 0 && activeMiniSetCount > 0
                          ? formatCurrency(setBuyValue / activeMiniSetCount)
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="relative inline-block">
                          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                            $
                          </span>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label="Sale price per KOOMPI Mini Station set"
                            value={setUnitPriceDraft}
                            onChange={(e) =>
                              setSetUnitPriceDraft(e.target.value)
                            }
                            placeholder={DEFAULT_SET_UNIT_PRICE}
                            className="h-8 w-24 pl-5 pr-2 text-left font-mono text-xs"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <ProfitLossPill
                          diff={
                            resolvedSetUnitPrice !== null && setBuyValue > 0
                              ? setSubtotal - setBuyValue
                              : null
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-slate-900">
                        {resolvedSetUnitPrice !== null
                          ? formatCurrency(setSubtotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ) : null}

                  {hasActiveServerSet ? (
                    <TableRow className="h-11 bg-sky-50/40 text-xs">
                      <TableCell className="min-w-0 max-w-[260px]">
                        <div className="truncate font-semibold text-slate-900">
                          KOOMPI Content Server
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {serverSetMiniPcSerials.length} Mini ·{" "}
                          {useBulkRouterForServer
                            ? `${activeServerSetCount} Router`
                            : `${serverSetRouterSerials.length} Router`}
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums text-slate-800">
                        {activeServerSetCount}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-700">
                        {serverSetBuyValue > 0 && activeServerSetCount > 0
                          ? formatCurrency(
                              serverSetBuyValue / activeServerSetCount,
                            )
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="relative inline-block">
                          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                            $
                          </span>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label="Sale price per KOOMPI Content Server set"
                            value={serverSetUnitPriceDraft}
                            onChange={(e) =>
                              setServerSetPriceOverride(e.target.value)
                            }
                            placeholder="0.00"
                            className="h-8 w-24 pl-5 pr-2 text-left font-mono text-xs"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <ProfitLossPill
                          diff={
                            resolvedServerSetUnitPrice !== null &&
                            serverSetBuyValue > 0
                              ? serverSetSubtotal - serverSetBuyValue
                              : null
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-slate-900">
                        {resolvedServerSetUnitPrice !== null
                          ? formatCurrency(serverSetSubtotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ) : null}

                  {customSetSummaries.map((cs) => (
                    <TableRow
                      key={cs.segment.id}
                      className="h-11 bg-slate-50/70 text-xs"
                    >
                      <TableCell className="min-w-0 max-w-[260px]">
                        <div className="truncate font-semibold text-slate-900">
                          {cs.segment.deliveryTitle}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {cs.productRows
                            .map((r) => `${r.qty} ${r.name}`)
                            .join(" · ")}
                        </div>
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums text-slate-800">
                        {cs.setCount}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-700">
                        {cs.buyValue > 0 && cs.setCount > 0
                          ? formatCurrency(cs.buyValue / cs.setCount)
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="relative inline-block">
                          <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                            $
                          </span>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Sale price per ${cs.segment.name}`}
                            value={cs.unitPriceDraft}
                            onChange={(e) =>
                              setCustomSetPriceOverrides((prev) => ({
                                ...prev,
                                [cs.segment.id]: e.target.value,
                              }))
                            }
                            placeholder="0.00"
                            className="h-8 w-24 pl-5 pr-2 text-left font-mono text-xs"
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <ProfitLossPill
                          diff={
                            cs.resolvedUnitPrice !== null && cs.buyValue > 0
                              ? cs.subtotal - cs.buyValue
                              : null
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-slate-900">
                        {cs.resolvedUnitPrice !== null
                          ? formatCurrency(cs.subtotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}

                  {individualProductRows.map(({ row, isExtra }) => {
                    const draft = getRowSaleCostDraft(row);
                    const check = normalizePriceDraft(draft);
                    const saleUnit =
                      check.valid && check.normalized !== null
                        ? Number(check.normalized)
                        : null;
                    const lineSaleTotal =
                      saleUnit !== null ? saleUnit * row.qty : null;
                    const linePl =
                      lineSaleTotal !== null && row.buyUnitPrice !== null
                        ? lineSaleTotal - row.totalBuyValue
                        : computeProfitLoss(row.buyUnitPrice, saleUnit);

                    return (
                      <TableRow
                        key={`${isExtra ? "extra" : "item"}-${row.itemId}`}
                        className="h-11 text-xs"
                      >
                        <TableCell className="min-w-0 max-w-[240px]">
                          <div className="truncate font-semibold text-slate-900">
                            {isExtra ? `Extra · ${row.name}` : row.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {row.serials.length > 0
                              ? row.serials.join(", ")
                              : row.subtitle}
                          </div>
                        </TableCell>
                        <TableCell className="font-semibold tabular-nums text-slate-800">
                          {row.qty}
                        </TableCell>
                        <TableCell className="tabular-nums text-slate-700">
                          {row.buyUnitPrice !== null
                            ? formatCurrency(row.buyUnitPrice)
                            : "—"}
                        </TableCell>
                        <TableCell>
                          <div className="relative inline-block">
                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                              $
                            </span>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              aria-label={`Sale cost for ${row.name}`}
                              value={draft}
                              onChange={(e) =>
                                setProductSaleCosts((prev) => ({
                                  ...prev,
                                  [row.itemId]: e.target.value,
                                }))
                              }
                              placeholder="0.00"
                              className="h-8 w-24 pl-5 pr-2 text-left font-mono text-xs"
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <ProfitLossPill diff={linePl} />
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums text-slate-900">
                          {lineSaleTotal !== null
                            ? formatCurrency(lineSaleTotal)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-slate-50/50 px-3.5 py-2.5">
                <span className="font-semibold text-slate-700">Discount</span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center rounded-lg border border-border bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setDiscountMode("FIXED")}
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-semibold transition-colors",
                        discountMode === "FIXED"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      $
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountMode("PERCENT")}
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-semibold transition-colors",
                        discountMode === "PERCENT"
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      %
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max={discountMode === "PERCENT" ? "100" : undefined}
                      aria-label="Order discount"
                      value={discountDraft}
                      onChange={(e) => setDiscountDraft(e.target.value)}
                      placeholder="0.00"
                      className="h-8 w-24 pr-6 text-right font-mono text-xs"
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      {discountMode === "PERCENT" ? "%" : "$"}
                    </span>
                  </div>
                  {orderTotals.appliedDiscount > 0 ? (
                    <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                      -{formatCurrency(orderTotals.appliedDiscount)}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr] sm:items-center">
              <div className="rounded-xl border bg-slate-50/60 px-3.5 py-2.5 text-slate-600">
                <strong className="text-slate-900">
                  {isSchool
                    ? `${selectedSchool?.name ?? "—"} · ${labName}`
                    : recipientName || funderName}
                </strong>{" "}
                · {sendTypeMeta.label}
                {hasActiveMiniSet
                  ? ` · ${activeMiniSetCount}×${formatCurrency(resolvedSetUnitPrice ?? 450)}`
                  : ""}
                {hasActiveServerSet
                  ? ` · ${activeServerSetCount}×${resolvedServerSetUnitPrice !== null ? formatCurrency(resolvedServerSetUnitPrice) : "—"} (Server)`
                  : ""}{" "}
                · {handoverDate} · {warrantyMonths}mo
              </div>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note (optional)..."
                className="h-9 text-xs"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="divide-y divide-slate-200/75 overflow-hidden rounded-xl border border-slate-200/85 bg-white text-xs print:hidden">
              {/* Step 4.1: Save & Print */}
              <div
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2.5 px-4 py-3",
                  createdReceipt ? "bg-emerald-50/35" : "bg-sky-50/35",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold",
                      createdReceipt
                        ? "bg-emerald-600 text-white"
                        : "bg-sky-600 text-white",
                    )}
                  >
                    {createdReceipt ? "✓" : "1"}
                  </span>
                  <p className="font-semibold text-slate-900">
                    {createdReceipt
                      ? `Saved · ${createdReceipt.deploymentNo}`
                      : `Save ${totalSelectedUnits} item(s) · ${formatCurrency(reviewTotalValue)}`}
                  </p>
                </div>

                {!createdReceipt ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-3.5 text-xs"
                    disabled={pending || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
                    onClick={handleSaveDeployment}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {pending ? "Saving..." : "Save Deployment"}
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {!createdReceipt.signedBy ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 border-rose-200 bg-white px-3 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        disabled={pending || !canManageInventory}
                        title={
                          !canManageInventory
                            ? "Manager or Admin access required"
                            : undefined
                        }
                        onClick={() => {
                          setCancelReason("");
                          setCancelOpen(true);
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 bg-white px-3 text-xs"
                      onClick={() => triggerDeliveryNotePrint(false)}
                    >
                      <Printer className="h-3.5 w-3.5 text-sky-600" />
                      Print Delivery Note
                    </Button>
                  </div>
                )}
              </div>

              {/* Step 4.2: Confirm Delivery & Sign */}
              <div
                className={cn(
                  "space-y-3 px-4 py-3",
                  !createdReceipt
                    ? "bg-slate-50/40 text-slate-400"
                    : createdReceipt.signedBy
                      ? "bg-emerald-50/25"
                      : "bg-white",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold",
                        createdReceipt?.signedBy
                          ? "bg-emerald-600 text-white"
                          : createdReceipt
                            ? "bg-sky-600 text-white"
                            : "bg-slate-200 text-slate-500",
                      )}
                    >
                      {createdReceipt?.signedBy ? "✓" : "2"}
                    </span>
                    <p
                      className={cn(
                        "font-semibold",
                        createdReceipt ? "text-slate-900" : "text-slate-500",
                      )}
                    >
                      Confirm Delivery · {sendTypeMeta.signStepTitle}
                      {createdReceipt?.signedBy ? (
                        <span className="ml-2 font-normal text-emerald-700">
                          · Signed by {createdReceipt.signedBy}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  {createdReceipt?.signedBy ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {createdReceipt.proofImage ? (
                        <ProofPhotoViewerButton
                          src={createdReceipt.proofImage}
                          deploymentNo={createdReceipt.deploymentNo}
                          signedBy={createdReceipt.signedBy}
                        />
                      ) : null}
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        Signed
                      </span>
                    </div>
                  ) : null}
                </div>

                {createdReceipt && !createdReceipt.signedBy ? (
                  <div className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
                    <div className="space-y-1">
                      <Label className="text-xs">
                        {sendTypeMeta.receiverFieldLabel} *
                      </Label>
                      <Input
                        required
                        disabled={pending}
                        value={handoverSignedBy}
                        onChange={(e) => setHandoverSignedBy(e.target.value)}
                        placeholder={sendTypeMeta.receiverPlaceholder}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Contact Number *</Label>
                      <Input
                        required
                        type="tel"
                        disabled={pending}
                        value={signContactPhone}
                        onChange={(e) => setSignContactPhone(e.target.value)}
                        placeholder="012 345 678"
                        className="h-8 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Reference Photo *</Label>
                      <ProofPhotoUploadField
                        value={handoverProofImage}
                        onChange={setHandoverProofImage}
                        disabled={pending}
                        folder="deliveries"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 px-3.5 text-xs"
                      disabled={
                        pending ||
                        !canManageInventory ||
                        !handoverSignedBy.trim() ||
                        !signContactPhone.trim() ||
                        !handoverProofImage
                      }
                      title={
                        !canManageInventory
                          ? "Manager or Admin access required"
                          : undefined
                      }
                      onClick={handleConfirmDeliverySign}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      {pending ? "Confirming..." : "Confirm Delivery"}
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Delivery Note Preview & Print Target */}
            <div className="space-y-2">
              <div className="flex items-center justify-between print:hidden">
                <p className="text-xs font-semibold text-slate-700">
                  Delivery Note Preview
                </p>
                {!createdReceipt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    className="text-xs"
                    onClick={() => triggerDeliveryNotePrint(false)}
                  >
                    <Printer className="h-3 w-3" />
                    Print Preview
                  </Button>
                ) : null}
              </div>
              <DeliveryNoteSheet data={deliveryNoteData} />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 print:hidden">
          {!createdReceipt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => (step > 1 ? setStep(step - 1) : router.back())}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {step > 1 ? "Back" : "Cancel"}
            </Button>
          ) : (
            <Link
              href="/deployments"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 text-xs",
              )}
            >
              All Deployments
            </Link>
          )}

          {step < 4 ? (
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={handleNext}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          ) : createdReceipt ? (
            <Button
              type="button"
              size="sm"
              className="h-9 text-xs"
              onClick={() => router.push("/inventory")}
            >
              Go to Stock
            </Button>
          ) : null}
        </div>
      </SurfaceSection>

      <Dialog open={addLabOpen} onOpenChange={setAddLabOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Add Lab to {selectedSchool?.name ?? "School"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateInlineLab} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Lab Name</Label>
              <Input
                autoFocus
                required
                value={newLabName}
                onChange={(e) => setNewLabName(e.target.value)}
                placeholder="Computer Lab 2"
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setAddLabOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending || !canManageInventory}
                title={
                  !canManageInventory
                    ? "Manager or Admin access required"
                    : undefined
                }
              >
                Create Lab
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelOpen}
        onOpenChange={(v) => {
          if (!v && !pending) {
            setCancelOpen(false);
            setCancelReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Cancel Deployment · {createdReceipt?.deploymentNo}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-slate-600">
              All serialized units and bulk accessories from this deployment
              will be returned to inventory stock.
            </p>
            <div className="space-y-1">
              <Label className="text-xs">Reason (optional)</Label>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Wrong school or wrong items selected"
                className="h-9 text-xs"
                disabled={pending}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={pending}
                onClick={() => {
                  setCancelOpen(false);
                  setCancelReason("");
                }}
              >
                Keep Deployment
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-8 text-xs"
                disabled={pending || !canManageInventory}
                title={
                  !canManageInventory
                    ? "Manager or Admin access required"
                    : undefined
                }
                onClick={handleCancelCreatedDeployment}
              >
                <XCircle className="h-3.5 w-3.5" />
                {pending ? "Cancelling..." : "Cancel & Return to Stock"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelledNoteData)}
        onOpenChange={(v) => {
          if (!v) setCancelledNoteData(null);
        }}
      >
        <DialogContent mobileFullScreen className="overflow-y-auto sm:max-h-[92vh] sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
          <DialogHeader className="print:hidden">
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8 text-sm">
              <span>
                Cancellation Confirmation · {cancelledNoteData?.deploymentNo}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => triggerDeliveryNotePrint(true)}
              >
                <Printer className="h-3.5 w-3.5 text-rose-600" />
                Print Cancellation Note (2 Copies)
              </Button>
            </DialogTitle>
          </DialogHeader>
          {cancelledNoteData ? (
            <div className="space-y-4 text-xs print:space-y-0">
              <CancellationNoteSheet data={cancelledNoteData} />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <CustomSegmentDialog
        open={customSegmentDialogOpen}
        onOpenChange={setCustomSegmentDialogOpen}
        categories={categories}
        catalogItems={catalogItems}
        onSaved={(created) => {
          setCustomSegmentList((prev) =>
            [...prev.filter((s) => s.id !== created.id), created].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
          );
          if (created.active) {
            setActiveCustomSegmentIds((prev) =>
              prev.includes(created.id) ? prev : [...prev, created.id],
            );
          }
          router.refresh();
        }}
      />

      <QuickStockInDialog
        open={quickStockOpen}
        onOpenChange={setQuickStockOpen}
        items={catalogItems}
        locations={stockLocations}
        categories={categories}
        existingSerials={existingSerials}
        preset={quickStockPreset}
        onStockAdded={() => {
          router.refresh();
        }}
      />
      </div>
    </div>
  );
}
