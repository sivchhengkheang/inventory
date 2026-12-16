"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Plus,
  Printer,
  Send,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  CancellationNoteSheet,
  DeliveryNoteSheet,
  triggerDeliveryNotePrint,
  type DeliveryNoteData,
} from "@/components/shared/delivery-note-sheet";
import { normalizePriceDraft } from "@/components/shared/edit-product-prices-dialog";
import {
  filterPillClassName,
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
  ALLOCATION_TYPES,
  getAllocationTypeMeta,
} from "@/modules/deployments/allocation-types";
import { buildDeliveryNoteItems } from "@/modules/deployments/delivery-note-items";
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
  { id: 3, title: "Check List" },
  { id: 4, title: "Sign & Save" },
];

function buildItemSearchHaystack(item: {
  name: string;
  sku: string;
  model?: string | null;
  categoryLabel?: string | null;
}): string {
  return `${item.name} ${item.sku} ${item.model ?? ""} ${item.categoryLabel ?? ""}`.toLowerCase();
}

function isRouterLikeItem(item: {
  name: string;
  sku: string;
  model?: string | null;
  categoryLabel?: string | null;
}): boolean {
  return buildItemSearchHaystack(item).includes("router");
}

function isContentServerLikeItem(item: {
  name: string;
  sku: string;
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
  initialSchoolId?: string;
  initialLabId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState(1);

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
    (c) => !isContentServerLikeItem(c.item),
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

  const isSetMode = pickMode !== "UNIQUE";
  const hasActiveMiniSet = isSetMode && includeMiniSet;
  const hasActiveServerSet = isSetMode && includeServerSet;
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
  const setSerialSet = new Set([...miniSetSerialSet, ...serverSetSerialSet]);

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
      ? availableExtras.filter((c) => !setSerialSet.has(c.serialNumber))
      : availableExtras;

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
                : 0),
          ),
        }))
      : bulkItems;

  function toggleMiniSetPackage() {
    if (includeMiniSet) {
      setIncludeMiniSet(false);
      if (!includeServerSet) setIncludeServerSet(true);
    } else {
      setIncludeMiniSet(true);
    }
  }

  function toggleServerSetPackage() {
    if (includeServerSet) {
      setIncludeServerSet(false);
      if (!includeMiniSet) setIncludeMiniSet(true);
    } else {
      setIncludeServerSet(true);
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

  const selectedSerials = Array.from(
    new Set([
      ...activeSetSerials,
      ...activeServerSetSerials,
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
      const key = comp.item.id ?? comp.item.sku;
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
          subtitle: comp.item.model || comp.item.sku,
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
          subtitle: item.model || item.sku,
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
  const extraProductRows = showExtraUnique
    ? buildProductRows(extraSelectedSerials, extraBulkSelected)
    : [];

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

  for (const row of extraProductRows) {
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
  const grossSaleSubtotal =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null ? setSubtotal : 0) +
    (hasActiveServerSet && resolvedServerSetUnitPrice !== null
      ? serverSetSubtotal
      : 0) +
    (hasAnyExtraSaleCost ? extraSaleSubtotal : 0);
  const hasAnySalePricing =
    (hasActiveMiniSet && resolvedSetUnitPrice !== null) ||
    (hasActiveServerSet && resolvedServerSetUnitPrice !== null) ||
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
    extraSaleSubtotal: hasAnyExtraSaleCost ? extraSaleSubtotal : 0,
    discountAmount: discountCheck.valid ? discountCheck.discountAmount : 0,
  });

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
      if (!hasActiveMiniSet && !hasActiveServerSet) {
        return "Enable KOOMPI Mini Station Set or KOOMPI Content Server";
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
          return "Select both Keyboard & Mouse Set and Mouse Pad SKUs for the station sets";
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
    if (step === 1 && !canProceedStep1()) {
      toast.error(
        isSchool
          ? "Select sponsor, school, and target lab"
          : "Enter recipient name or select a partner",
      );
      return;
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
      for (const row of extraProductRows) {
        const check = normalizePriceDraft(getRowSaleCostDraft(row));
        if (!check.valid) {
          toast.error(`Invalid Sale Cost for "${row.name}"`);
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
    ? recipientName.trim() ||
      createdReceipt?.signedBy ||
      selectedSchool?.focalPerson ||
      ""
    : createdReceipt?.signedBy && createdReceipt.signedBy !== deliveryToName
      ? createdReceipt.signedBy
      : "";

  const deliveryNoteData: DeliveryNoteData = {
    deploymentNo: createdReceipt?.deploymentNo ?? "PREVIEW",
    allocationType,
    date: handoverDate,
    toName: deliveryToName,
    contactPerson: deliveryContactPerson,
    phoneNumber:
      recipientPhone.trim() || (isSchool ? selectedSchool?.phone : "") || "",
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
      extraItems: extraProductRows.map((row) => ({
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
    if (!discountCheck.valid) {
      toast.error(discountCheck.error ?? "Invalid discount");
      return;
    }

    const saleCostsPayload: Array<{ itemId: string; saleCost: string | null }> =
      [];
    for (const row of extraProductRows) {
      const check = normalizePriceDraft(getRowSaleCostDraft(row));
      if (!check.valid) {
        toast.error(`Invalid Sale Cost for "${row.name}"`);
        return;
      }
      if (check.normalized !== null || row.defaultSaleCost !== null) {
        saleCostsPayload.push({
          itemId: row.itemId,
          saleCost: check.normalized,
        });
      }
    }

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
        warrantyMonths: Number(warrantyMonths),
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
        extraSerials: showExtraUnique ? extraSerials : [],
        bulkItems: showExtraUnique ? extraBulkSelected : [],
        saleCosts: saleCostsPayload,
        notes,
        handoverSignedBy: null,
        handoverSignature: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Deployment ${res.data.deploymentNo} saved (Pending Delivery). Ready to print Delivery Note or confirm signature.`,
      );
      if (!handoverSignedBy.trim()) {
        setHandoverSignedBy(
          recipientName.trim() ||
            (isSchool ? selectedSchool?.focalPerson : "") ||
            "",
        );
      }
      if (!signContactPhone.trim()) {
        setSignContactPhone(
          recipientPhone.trim() || (isSchool ? selectedSchool?.phone : "") || "",
        );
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
    <div className="space-y-3">
      <div className="print:hidden">
        <PageHeader title="New Deployment" backHref="/deployments" />
      </div>

      {/* 4-step progress strip */}
      <div className="grid gap-2 sm:grid-cols-4 print:hidden">
        {WIZARD_STEPS.map((ws) => {
          const active = step === ws.id;
          const done = step > ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => {
                if (!createdReceipt && ws.id < step) setStep(ws.id);
              }}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-all",
                active
                  ? "border-sky-500 bg-sky-50/70 text-sky-900 shadow-sm"
                  : done
                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                    : "border-border/80 bg-white text-slate-500",
              )}
            >
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-bold",
                  active
                    ? "bg-sky-600 text-white"
                    : done
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-500",
                )}
              >
                {done ? "✓" : ws.id}
              </span>
              <span className="font-semibold">{ws.title}</span>
            </button>
          );
        })}
      </div>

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
                    <Label className="text-xs">Funder *</Label>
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
                    <Label className="text-xs">School *</Label>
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
                    <Label className="text-xs">Lab *</Label>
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
                        disabled={!schoolId}
                        aria-label="Add new lab to school"
                        title="Add another lab to this school"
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
                  <Label className="text-xs">Name / Company *</Label>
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

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Date *</Label>
                <Input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Warranty (months)</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        ) : step === 2 ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Mode
                </span>
                <div className="flex flex-wrap gap-1.5">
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
                      className={filterPillClassName(pickMode === mode.value)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                {isSetMode ? (
                  <>
                    <span className="h-4 w-px bg-slate-200" />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={toggleMiniSetPackage}
                        className={filterPillClassName(includeMiniSet)}
                      >
                        KOOMPI Mini Station
                      </button>
                      <button
                        type="button"
                        onClick={toggleServerSetPackage}
                        className={filterPillClassName(includeServerSet)}
                      >
                        KOOMPI Content Server
                      </button>
                    </div>
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {isSchool ? (
                  <span className="max-w-[200px] truncate rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-sans font-medium text-sky-900">
                    {selectedSchool?.name ?? "—"} · {labName}
                  </span>
                ) : null}
                {hasActiveMiniSet ? (
                  <span className="rounded-md border border-sky-300 bg-white px-2 py-0.5 font-semibold text-sky-900">
                    Mini: {activeMiniSetCount}
                  </span>
                ) : null}
                {hasActiveServerSet ? (
                  <span className="rounded-md border border-indigo-300 bg-white px-2 py-0.5 font-semibold text-indigo-900">
                    Server: {activeServerSetCount}
                  </span>
                ) : null}
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  PC:{" "}
                  {(hasActiveMiniSet ? stationMiniPcSerials.length : 0) +
                    (hasActiveServerSet ? serverSetMiniPcSerials.length : 0) +
                    (showExtraUnique ? miniPcSerials.length : 0)}
                </span>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  Mon:{" "}
                  {(hasActiveMiniSet ? stationMonitorSerials.length : 0) +
                    (showExtraUnique ? monitorSerials.length : 0)}
                </span>
                {bulkUnitsCount > 0 ? (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                    Acc: {bulkUnitsCount}
                  </span>
                ) : null}
              </div>
            </div>

            {hasActiveMiniSet ? (
              <div className="space-y-3 rounded-xl border border-sky-200/90 bg-sky-50/30 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      KOOMPI Mini Station Set
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600">
                      ${DEFAULT_SET_UNIT_PRICE}/set
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Sets *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={200}
                      value={setCountDraft}
                      onChange={(e) => setSetCountDraft(e.target.value)}
                      className="h-8 w-20 bg-white text-right font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Set Mini PC S/N ({stationMiniPcSerials.length}/
                      {parsedSetCount} · {availableMiniStationMiniPcs.length} in
                      stock)
                    </Label>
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
                    <Label className="text-xs">
                      Set Monitor S/N ({stationMonitorSerials.length}/
                      {parsedSetCount} · {availableMonitors.length} in stock)
                    </Label>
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
                    <Label className="text-xs">
                      Keyboard &amp; Mouse ({parsedSetCount})
                    </Label>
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
                    <Label className="text-xs">
                      Mouse Pad ({parsedSetCount})
                    </Label>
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
            ) : null}

            {hasActiveServerSet ? (
              <div className="space-y-3 rounded-xl border border-indigo-200/90 bg-indigo-50/30 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      KOOMPI Content Server
                    </span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600">
                      {resolvedServerSetUnitPrice !== null
                        ? `${formatCurrency(resolvedServerSetUnitPrice)}/set`
                        : "Fetched from items"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">Sets *</Label>
                    <Input
                      type="number"
                      min={1}
                      max={200}
                      value={serverSetCountDraft}
                      onChange={(e) => setServerSetCountDraft(e.target.value)}
                      className="h-8 w-20 bg-white text-right font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Content Server S/N ({serverSetMiniPcSerials.length}/
                      {parsedServerSetCount} · {availableServerMiniPcs.length}{" "}
                      in stock)
                    </Label>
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
                      {serializedRouterMatches.length > 0 &&
                      routerBulkMatches.length > 0 ? (
                        <div className="flex items-center rounded-md border border-indigo-200 bg-white p-0.5 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => setServerRouterPickMode("SERIAL")}
                            className={cn(
                              "rounded px-1.5 py-0.5 font-medium",
                              !useBulkRouterForServer
                                ? "bg-indigo-600 text-white"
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
                                ? "bg-indigo-600 text-white"
                                : "text-slate-600",
                            )}
                          >
                            Bulk
                          </button>
                        </div>
                      ) : null}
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
            ) : null}

            {showExtraUnique ? (
              <div
                className={cn(
                  "space-y-3",
                  isSetMode
                    ? "rounded-xl border border-slate-200 bg-white p-3.5"
                    : undefined,
                )}
              >
                {isSetMode ? (
                  <p className="border-b border-slate-100 pb-1.5 text-xs font-semibold text-slate-900">
                    Extra Unique Items
                  </p>
                ) : null}

                <div
                  className={cn(
                    "grid gap-3",
                    availableExtras.length > 0
                      ? "lg:grid-cols-3"
                      : "lg:grid-cols-2",
                  )}
                >
                  <div className="space-y-1">
                    <Label className="text-xs">
                      {isSetMode ? "Extra Mini PC" : "Mini PC S/N"} (
                      {availableExtraMiniPcs.length} in stock)
                    </Label>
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
                    <Label className="text-xs">
                      {isSetMode ? "Extra Monitor" : "Monitor S/N"} (
                      {availableExtraMonitors.length} in stock)
                    </Label>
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
                      <Label className="text-xs">
                        Other S/N ({availableExtraOtherSerials.length} in stock)
                      </Label>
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
                    <Label className="text-xs font-semibold">
                      {isSetMode ? "Extra Accessories" : "Accessories"}
                    </Label>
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
            ) : null}
          </div>
        ) : step === 3 ? (
          <div className="space-y-3.5 text-xs">
            <div className="grid gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Items</p>
                <p className="mt-0.5 font-mono text-base font-bold text-slate-900">
                  {totalSelectedUnits}
                  {hasActiveMiniSet || hasActiveServerSet ? (
                    <span className="ml-1.5 font-sans text-[11px] font-medium text-sky-700">
                      (
                      {[
                        hasActiveMiniSet
                          ? `${activeMiniSetCount} mini set${activeMiniSetCount === 1 ? "" : "s"}`
                          : null,
                        hasActiveServerSet
                          ? `${activeServerSetCount} server set${activeServerSetCount === 1 ? "" : "s"}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      )
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">Get In</p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-slate-900">
                  {totalBuyValue > 0 ? formatCurrency(totalBuyValue) : "—"}
                </p>
              </div>
              <div className="rounded-xl border bg-emerald-50/60 px-3 py-2.5">
                <p className="text-[11px] text-emerald-700">Net Total</p>
                <p className="tabular-nums mt-0.5 text-base font-bold text-emerald-800">
                  {hasAnySalePricing ? formatCurrency(totalSaleValue) : "—"}
                  {orderTotals.appliedDiscount > 0 ? (
                    <span className="ml-1.5 font-mono text-[10.5px] font-medium text-amber-700">
                      (-{formatCurrency(orderTotals.appliedDiscount)})
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-muted-foreground">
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

            <div className="overflow-hidden rounded-xl border border-border">
              <Table compact>
                <TableHeader>
                  <TableRow className="h-9 text-xs">
                    <TableHead>Product</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead>Get In</TableHead>
                    <TableHead>Sale $</TableHead>
                    <TableHead>P / L</TableHead>
                    <TableHead>Total</TableHead>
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
                      <TableCell className="font-semibold tabular-nums text-slate-900">
                        {resolvedSetUnitPrice !== null
                          ? formatCurrency(setSubtotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ) : null}

                  {hasActiveServerSet ? (
                    <TableRow className="h-11 bg-indigo-50/40 text-xs">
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
                      <TableCell className="font-semibold tabular-nums text-slate-900">
                        {resolvedServerSetUnitPrice !== null
                          ? formatCurrency(serverSetSubtotal)
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ) : null}

                  {extraProductRows.map((row) => {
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
                      <TableRow key={row.itemId} className="h-11 text-xs">
                        <TableCell className="min-w-0 max-w-[240px]">
                          <div className="truncate font-semibold text-slate-900">
                            {isSetMode ? `Extra · ${row.name}` : row.name}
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
                        <TableCell className="font-semibold tabular-nums text-slate-900">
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
            {/* Step 4.1: Save & Print */}
            <div
              className={cn(
                "rounded-xl border px-4 py-3 text-xs print:hidden",
                createdReceipt
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-sky-200 bg-sky-50/50",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-bold",
                      createdReceipt
                        ? "bg-emerald-600 text-white"
                        : "bg-sky-600 text-white",
                    )}
                  >
                    1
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
                    disabled={pending}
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
                        disabled={pending}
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
            </div>

            {/* Step 4.2: Confirm Delivery & Sign */}
            <div
              className={cn(
                "space-y-3 rounded-xl border px-4 py-3 text-xs print:hidden",
                !createdReceipt
                  ? "border-slate-200 bg-slate-50/60 opacity-65"
                  : createdReceipt.signedBy
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-sky-300 bg-white shadow-sm",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10.5px] font-bold",
                      createdReceipt?.signedBy
                        ? "bg-emerald-600 text-white"
                        : createdReceipt
                          ? "bg-sky-600 text-white"
                          : "bg-slate-200 text-slate-600",
                    )}
                  >
                    2
                  </span>
                  <p className="font-semibold text-slate-900">
                    Confirm Delivery &amp; {sendTypeMeta.signStepTitle}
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
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-3.5 text-xs"
                    disabled={
                      pending ||
                      !handoverSignedBy.trim() ||
                      !signContactPhone.trim() ||
                      !handoverProofImage
                    }
                    onClick={handleConfirmDeliverySign}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    {pending ? "Confirming..." : "Confirm Sign"}
                  </Button>
                </div>
              ) : null}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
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
                className="h-9 text-sm"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Create Lab
            </Button>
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
            <DialogTitle className="text-sm">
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
                disabled={pending}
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
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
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
                Print Cancellation Note (2-Copy Landscape)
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
    </div>
  );
}
