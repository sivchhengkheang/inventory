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

  const availableMiniPcs = availableComponents.filter(
    (c) => c.item.category === "MINI_PC",
  );
  const availableMonitors = availableComponents.filter(
    (c) => c.item.category === "MONITOR",
  );
  const availableExtras = availableComponents.filter(
    (c) => c.item.category !== "MINI_PC" && c.item.category !== "MONITOR",
  );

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
  const resolvedKeyboardOptions =
    keyboardBulkOptions.length > 0 ? keyboardBulkOptions : bulkItems;
  const resolvedMousePadOptions =
    mousePadBulkOptions.length > 0 ? mousePadBulkOptions : bulkItems;

  const [pickMode, setPickMode] = useState<DeploymentPickMode>("UNIQUE");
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
  const [discountMode, setDiscountMode] = useState<DiscountMode>("FIXED");
  const [discountDraft, setDiscountDraft] = useState("");

  const isSetMode = pickMode !== "UNIQUE";
  const showExtraUnique =
    pickMode === "UNIQUE" || pickMode === "SET_AND_UNIQUE";
  const setSerialSet = new Set([
    ...stationMiniPcSerials,
    ...stationMonitorSerials,
  ]);
  const availableExtraMiniPcs =
    pickMode === "SET_AND_UNIQUE"
      ? availableMiniPcs.filter((c) => !setSerialSet.has(c.serialNumber))
      : availableMiniPcs;
  const availableExtraMonitors =
    pickMode === "SET_AND_UNIQUE"
      ? availableMonitors.filter((c) => !setSerialSet.has(c.serialNumber))
      : availableMonitors;
  const extraBulkOptions =
    pickMode === "SET_AND_UNIQUE"
      ? bulkItems.map((b) => ({
          ...b,
          hqQuantity: Math.max(
            0,
            b.hqQuantity -
              (b.id === setKeyboardItemId ? parsedSetCount : 0) -
              (b.id === setMousePadItemId ? parsedSetCount : 0),
          ),
        }))
      : bulkItems;

  function handleSetMiniPcChange(next: string[]) {
    setStationMiniPcSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMiniPcSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
    }
  }

  function handleSetMonitorChange(next: string[]) {
    setStationMonitorSerials(next);
    if (next.length > 0) {
      const nextSet = new Set(next);
      setMonitorSerials((prev) => prev.filter((sn) => !nextSet.has(sn)));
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
    isSetMode && parsedSetCount > 0
      ? [
          ...(setKeyboardItemId
            ? [{ itemId: setKeyboardItemId, quantity: parsedSetCount }]
            : []),
          ...(setMousePadItemId && setMousePadItemId !== setKeyboardItemId
            ? [{ itemId: setMousePadItemId, quantity: parsedSetCount }]
            : []),
        ]
      : [];

  const activeSetSerials = isSetMode
    ? Array.from(new Set([...stationMiniPcSerials, ...stationMonitorSerials]))
    : [];

  const selectedSerials = Array.from(
    new Set([...activeSetSerials, ...extraSelectedSerials]),
  );

  const mergedBulkSelected = (() => {
    const map = new Map<string, number>();
    for (const b of setBulkSelected) {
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
  const setProductRows = isSetMode
    ? buildProductRows(activeSetSerials, setBulkSelected)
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

  const setPriceCheck = normalizePriceDraft(setUnitPriceDraft);
  const resolvedSetUnitPrice =
    isSetMode && setPriceCheck.valid && setPriceCheck.normalized !== null
      ? Number(setPriceCheck.normalized)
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
    isSetMode && resolvedSetUnitPrice !== null
      ? Math.round(parsedSetCount * resolvedSetUnitPrice * 100) / 100
      : 0;
  const grossSaleSubtotal =
    (isSetMode && resolvedSetUnitPrice !== null ? setSubtotal : 0) +
    (hasAnyExtraSaleCost ? extraSaleSubtotal : 0);
  const hasAnySalePricing =
    (isSetMode && resolvedSetUnitPrice !== null) || hasAnyExtraSaleCost;

  const discountCheck = resolveDiscountAmount({
    subtotal: grossSaleSubtotal,
    mode: discountMode,
    rawValue: discountDraft,
  });

  const orderTotals = computeDeploymentTotals({
    setCount: isSetMode ? parsedSetCount : 0,
    setUnitPrice: isSetMode ? resolvedSetUnitPrice : null,
    extraSaleSubtotal: hasAnyExtraSaleCost ? extraSaleSubtotal : 0,
    discountAmount: discountCheck.valid ? discountCheck.discountAmount : 0,
  });

  const totalSaleValue = orderTotals.netTotal;
  const comparableBuyTotal =
    (isSetMode && resolvedSetUnitPrice !== null && setBuyValue > 0
      ? setBuyValue
      : 0) + (hasExtraComparableRow ? extraComparableBuyTotal : 0);
  const comparableGrossSaleTotal =
    (isSetMode && resolvedSetUnitPrice !== null && setBuyValue > 0
      ? setSubtotal
      : 0) + (hasExtraComparableRow ? extraComparableSaleTotal : 0);
  const comparableNetSaleTotal = Math.max(
    0,
    comparableGrossSaleTotal - orderTotals.appliedDiscount,
  );
  const hasComparableRow =
    (isSetMode && resolvedSetUnitPrice !== null && setBuyValue > 0) ||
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
      if (parsedSetCount < 1) {
        return "Enter at least 1 KOOMPI Mini Station set";
      }
      if (stationMiniPcSerials.length !== parsedSetCount) {
        return `Select ${parsedSetCount} Mini PC S/N for the sets (${stationMiniPcSerials.length}/${parsedSetCount} selected)`;
      }
      if (stationMonitorSerials.length !== parsedSetCount) {
        return `Select ${parsedSetCount} Monitor S/N for the sets (${stationMonitorSerials.length}/${parsedSetCount} selected)`;
      }
      if (
        !setKeyboardItemId ||
        !setMousePadItemId ||
        setKeyboardItemId === setMousePadItemId
      ) {
        return "Select both Keyboard & Mouse Set and Mouse Pad SKUs for the sets";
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
      if (isSetMode && (!setPriceCheck.valid || setPriceCheck.normalized === null)) {
        toast.error("Enter a valid Set Price ($)");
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
      setCount: isSetMode ? parsedSetCount : null,
      setComponents: setProductRows.map((row) => ({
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
    if (isSetMode && (!setPriceCheck.valid || setPriceCheck.normalized === null)) {
      toast.error("Enter a valid Set Price ($)");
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
        setCount: isSetMode ? parsedSetCount : null,
        setUnitPrice: isSetMode ? setPriceCheck.normalized : null,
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
        setMiniPcSerials: isSetMode ? stationMiniPcSerials : [],
        setMonitorSerials: isSetMode ? stationMonitorSerials : [],
        setBulkItems: isSetMode ? setBulkSelected : [],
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
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {isSchool ? (
                  <span className="max-w-[200px] truncate rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 font-sans font-medium text-sky-900">
                    {selectedSchool?.name ?? "—"} · {labName}
                  </span>
                ) : null}
                {isSetMode ? (
                  <span className="rounded-md border border-sky-300 bg-white px-2 py-0.5 font-semibold text-sky-900">
                    Sets: {parsedSetCount}
                  </span>
                ) : null}
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  PC:{" "}
                  {(isSetMode ? stationMiniPcSerials.length : 0) +
                    (showExtraUnique ? miniPcSerials.length : 0)}
                </span>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                  Mon:{" "}
                  {(isSetMode ? stationMonitorSerials.length : 0) +
                    (showExtraUnique ? monitorSerials.length : 0)}
                </span>
                {bulkUnitsCount > 0 ? (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-700">
                    Acc: {bulkUnitsCount}
                  </span>
                ) : null}
              </div>
            </div>

            {isSetMode ? (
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
                      {parsedSetCount} · {availableMiniPcs.length} in stock)
                    </Label>
                    <StockSerialPicker
                      value={stationMiniPcSerials}
                      onChange={handleSetMiniPcChange}
                      options={availableMiniPcs}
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

                  {availableExtras.length > 0 ? (
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Other S/N ({availableExtras.length} in stock)
                      </Label>
                      <StockSerialPicker
                        value={extraSerials}
                        onChange={setExtraSerials}
                        options={availableExtras}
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
                  {isSetMode ? (
                    <span className="ml-1.5 font-sans text-[11px] font-medium text-sky-700">
                      ({parsedSetCount} set{parsedSetCount === 1 ? "" : "s"})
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
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Get In</TableHead>
                    <TableHead className="text-right">Sale $</TableHead>
                    <TableHead className="text-right">P / L</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isSetMode ? (
                    <TableRow className="h-11 bg-sky-50/40 text-xs">
                      <TableCell className="min-w-0 max-w-[260px]">
                        <div className="truncate font-semibold text-slate-900">
                          KOOMPI Mini Station Set
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {stationMiniPcSerials.length} PC ·{" "}
                          {stationMonitorSerials.length} Mon · {parsedSetCount}{" "}
                          KB · {parsedSetCount} Pad
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-slate-800">
                        {parsedSetCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-slate-700">
                        {setBuyValue > 0 && parsedSetCount > 0
                          ? formatCurrency(setBuyValue / parsedSetCount)
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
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
                            className="h-8 w-24 pl-5 pr-2 text-right font-mono text-xs"
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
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
                        <TableCell className="text-right font-semibold tabular-nums text-slate-800">
                          {row.qty}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-slate-700">
                          {row.buyUnitPrice !== null
                            ? formatCurrency(row.buyUnitPrice)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right">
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
                              className="h-8 w-24 pl-5 pr-2 text-right font-mono text-xs"
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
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
                {isSetMode
                  ? ` · ${parsedSetCount}×${formatCurrency(resolvedSetUnitPrice ?? 450)}`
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
