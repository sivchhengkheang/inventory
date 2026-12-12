"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  DollarSign,
  Download,
  ExternalLink,
  Keyboard,
  MapPin,
  Monitor,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  RectangleHorizontal,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  EditProductPricesDialog,
  normalizePriceDraft,
  type PriceEditableProduct,
} from "@/components/shared/edit-product-prices-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import {
  buildSpecTags,
  CodePill,
  filterTabClassName,
  filterTabTrackClassName,
  PageHeader,
  ProfitLossPill,
  rowActionClassName,
  SpecTags,
  TableSection,
} from "@/components/shared/page-palette";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ITEM_CATEGORY_META } from "@/lib/categories";
import {
  cn,
  computeProfitLoss,
  formatCurrency,
  formatSignedCurrency,
} from "@/lib/utils";
import {
  adjustBulkStockAction,
  batchUpdateUnitsAction,
  clearBulkStockAction,
  deleteStockUnitsAction,
  updateStockUnitAction,
} from "@/modules/inventory/inventory.actions";

interface SerialUnitSummary {
  id: string;
  serialNumber: string;
  assetTag: string | null;
  barcode: string | null;
  brand: string | null;
  model: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  os: string | null;
  unitPrice: string | null;
  saleCost: string | null;
  isDeployed: boolean;
  allocationType: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  deploymentNo: string | null;
  remark: string | null;
  returnedAt: Date | string | null;
  status: string;
  warrantyEnd: Date | string | null;
  locationId: string;
  locationName: string;
  schoolName: string | null;
  stationCode: string | null;
}

interface StockItemRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  trackingMode: string;
  uom: string;
  minStockLevel: number;
  unitCost: string | null;
  unitPrice: string | null;
  saleCost: string | null;
  model: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  os: string | null;
  specs: string | null;
  hqQuantity: number;
  schoolQuantity: number;
  repairQuantity: number;
  components: SerialUnitSummary[];
}

function CategoryIcon({ category }: { category: string }) {
  const cls = "h-3.5 w-3.5 shrink-0";
  switch (category) {
    case "MINI_PC":
      return <Cpu className={cls} />;
    case "MONITOR":
      return <Monitor className={cls} />;
    case "KEYBOARD":
      return <Keyboard className={cls} />;
    case "MOUSE_PAD":
      return <RectangleHorizontal className={cls} />;
    case "SPARE_PART":
      return <Wrench className={cls} />;
    default:
      return <Package className={cls} />;
  }
}

export type ReconciledSummary = {
  serializedHqCount: number;
  bulkHqCount: number;
  serializedOutCount: number;
  bulkOutCount: number;
  serializedRepairCount: number;
  bulkRepairCount: number;
  scrappedCount: number;
  serializedHqValue: number;
  bulkHqValue: number;
  totalHqValue: number;
  deployedBuyValue: number;
  deployedSaleValue: number;
  deployedProfitLoss: number;
};

const BATCH_STATUS_OPTIONS = [
  { value: "", label: "Change Status..." },
  { value: "IN_STOCK", label: "In Stock" },
  { value: "STAGED", label: "Staged" },
  { value: "DEPLOYED", label: "Deployed" },
  { value: "IN_REPAIR", label: "In Repair" },
  { value: "QC_TESTING", label: "QC Testing" },
  { value: "REFURBISHED", label: "Refurbished" },
  { value: "SCRAPPED_RMA", label: "Broken" },
];

function getUnitSpecTags(
  item: StockItemRow,
  unit: SerialUnitSummary,
): string[] {
  if (item.category === "MONITOR") {
    return buildSpecTags([], item.specs);
  }
  return buildSpecTags([unit.cpu, unit.ram, unit.storage], item.specs);
}

function formatUnitSpecs(item: StockItemRow, unit: SerialUnitSummary): string {
  const tags = getUnitSpecTags(item, unit);
  return tags.length > 0 ? tags.join(" / ") : "—";
}

function formatUnitLocation(unit: SerialUnitSummary): string {
  const schoolLabLabel =
    unit.schoolName &&
    unit.schoolName.toLowerCase() === unit.locationName.toLowerCase()
      ? unit.schoolName
      : unit.schoolName
        ? `${unit.schoolName} · ${unit.locationName}`
        : unit.locationName;

  if (unit.recipientName && unit.schoolName) {
    return schoolLabLabel;
  }
  if (unit.recipientName) {
    return unit.recipientName;
  }
  return schoolLabLabel;
}

const STATUS_SORT_PRIORITY: Record<string, number> = {
  IN_STOCK: 0,
  REFURBISHED: 1,
  STAGED: 2,
  DEPLOYED: 3,
  IN_TRANSIT_OUT: 4,
  IN_REPAIR: 5,
  INSPECTING: 6,
  QC_TESTING: 7,
  IN_TRANSIT_IN: 8,
  SCRAPPED_RMA: 9,
};

function getStatusSortRank(status: string): number {
  return STATUS_SORT_PRIORITY[status] ?? 99;
}

export function StockLevelsView({
  items,
  categoryTotals,
  locations,
  batchLocations,
  initialCategory = "ALL",
  reconciled,
}: {
  items: StockItemRow[];
  categoryTotals: Record<string, number>;
  locations: Array<{ id: string; code: string; name: string }>;
  batchLocations?: Array<{
    id: string;
    code: string;
    name: string;
    type: string;
  }>;
  initialCategory?: string;
  reconciled?: ReconciledSummary;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "IN_STOCK" | "DEPLOYED" | "IN_REPAIR"
  >("ALL");
  const activeCategory = initialCategory || "ALL";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortField, setSortField] = useState<
    "item" | "price" | "status" | "location" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Bulk selection & batch update state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState("");
  const [batchLocationId, setBatchLocationId] = useState("");

  // Quick Move modal
  const [moveEntry, setMoveEntry] = useState<{
    item: StockItemRow;
    unit: SerialUnitSummary;
  } | null>(null);
  const [moveLocationId, setMoveLocationId] = useState("");

  // Unit Details modal
  const [detailEntry, setDetailEntry] = useState<{
    item: StockItemRow;
    unit: SerialUnitSummary;
  } | null>(null);

  // Edit Unit modal
  const [editEntry, setEditEntry] = useState<{
    item: StockItemRow;
    unit: SerialUnitSummary;
  } | null>(null);
  const [editSerial, setEditSerial] = useState("");
  const [editModel, setEditModel] = useState("");
  const [editBrand, setEditBrand] = useState("");
  const [editCpu, setEditCpu] = useState("");
  const [editRam, setEditRam] = useState("");
  const [editStorage, setEditStorage] = useState("");
  const [editOs, setEditOs] = useState("");
  const [editBarcode, setEditBarcode] = useState("");
  const [editAssetTag, setEditAssetTag] = useState("");
  const [editStatus, setEditStatus] = useState("IN_STOCK");
  const [editLocationId, setEditLocationId] = useState("");
  const [editRemark, setEditRemark] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editSaleCost, setEditSaleCost] = useState("");
  const [priceEditProducts, setPriceEditProducts] = useState<
    PriceEditableProduct[] | null
  >(null);

  // Delete confirmation modal (single unit, batch units, or bulk item stock)
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: "units"; ids: string[]; label: string }
    | { kind: "bulk"; item: StockItemRow }
    | null
  >(null);

  // Adjust Bulk modal
  const [adjustItem, setAdjustItem] = useState<StockItemRow | null>(null);
  const defaultLoc =
    locations.find((l) => l.code === "HQ-STOCK")?.id ?? locations[0]?.id ?? "";
  const [adjLocationId, setAdjLocationId] = useState(defaultLoc);
  const [adjDelta, setAdjDelta] = useState("-1");
  const [adjNote, setAdjNote] = useState("");

  const availableBatchLocations = batchLocations ?? locations;
  const selectedSet = new Set(selectedIds);

  function matchesStatus(status: string, target: typeof statusFilter): boolean {
    if (target === "ALL") return true;
    if (target === "IN_STOCK") {
      return status === "IN_STOCK" || status === "REFURBISHED";
    }
    if (target === "DEPLOYED") {
      return status === "DEPLOYED" || status === "IN_TRANSIT_OUT";
    }
    if (target === "IN_REPAIR") {
      return (
        status === "IN_REPAIR" ||
        status === "INSPECTING" ||
        status === "QC_TESTING" ||
        status === "IN_TRANSIT_IN"
      );
    }
    return true;
  }

  const extraCategories = Array.from(
    new Set(items.map((i) => i.category)),
  ).filter((c) => !ITEM_CATEGORY_META.some((m) => m.value === c));

  const presentCategories = [
    ...ITEM_CATEGORY_META.filter(
      (c) =>
        c.value in categoryTotals || items.some((i) => i.category === c.value),
    ),
    ...extraCategories.map((c) => ({
      value: c,
      label: c
        .toLowerCase()
        .split("_")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" "),
    })),
  ];

  const totalHq = Object.values(categoryTotals).reduce((a, b) => a + b, 0);

  function selectCategory(cat: string) {
    setPage(1);
    if (cat === "ALL") {
      router.push("/inventory");
    } else {
      router.push(`/inventory?category=${cat}`);
    }
  }

  const query = filter.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (activeCategory !== "ALL" && item.category !== activeCategory) {
      return false;
    }
    if (item.trackingMode === "BULK") {
      if (
        statusFilter === "ALL" &&
        item.hqQuantity + item.schoolQuantity + item.repairQuantity <= 0
      ) {
        return false;
      }
      if (statusFilter === "IN_STOCK" && item.hqQuantity <= 0) return false;
      if (statusFilter === "DEPLOYED" && item.schoolQuantity <= 0) return false;
      if (statusFilter === "IN_REPAIR" && item.repairQuantity <= 0)
        return false;
    }
    if (!query) return true;
    const itemMatch =
      item.sku.toLowerCase().includes(query) ||
      item.name.toLowerCase().includes(query) ||
      (item.model ?? "").toLowerCase().includes(query) ||
      (item.cpu ?? "").toLowerCase().includes(query) ||
      (item.ram ?? "").toLowerCase().includes(query) ||
      (item.storage ?? "").toLowerCase().includes(query);
    if (itemMatch) return true;
    return item.components.some(
      (c) =>
        matchesStatus(c.status, statusFilter) &&
        (c.serialNumber.toLowerCase().includes(query) ||
          (c.barcode ?? "").toLowerCase().includes(query) ||
          (c.recipientName ?? "").toLowerCase().includes(query)),
    );
  });

  const unitsInCategory = items
    .filter(
      (item) => activeCategory === "ALL" || item.category === activeCategory,
    )
    .flatMap((item) =>
      item.components
        .filter((unit) => {
          if (!query) return true;
          return (
            item.name.toLowerCase().includes(query) ||
            item.sku.toLowerCase().includes(query) ||
            (unit.model ?? "").toLowerCase().includes(query) ||
            unit.serialNumber.toLowerCase().includes(query) ||
            (unit.barcode ?? "").toLowerCase().includes(query) ||
            (unit.cpu ?? "").toLowerCase().includes(query) ||
            (unit.ram ?? "").toLowerCase().includes(query) ||
            (unit.storage ?? "").toLowerCase().includes(query) ||
            (unit.os ?? "").toLowerCase().includes(query) ||
            unit.locationName.toLowerCase().includes(query) ||
            (unit.schoolName ?? "").toLowerCase().includes(query) ||
            (unit.recipientName ?? "").toLowerCase().includes(query)
          );
        })
        .map((unit) => ({ item, unit })),
    );

  const filteredUnits = unitsInCategory
    .filter(({ unit }) => matchesStatus(unit.status, statusFilter))
    .sort((a, b) => {
      const rankDiff =
        getStatusSortRank(a.unit.status) - getStatusSortRank(b.unit.status);

      if (!sortField) {
        if (rankDiff !== 0) return rankDiff;
        const nameCmp = a.item.name.localeCompare(b.item.name);
        if (nameCmp !== 0) return nameCmp;
        return a.unit.serialNumber.localeCompare(b.unit.serialNumber);
      }

      const mult = sortDirection === "asc" ? 1 : -1;
      if (sortField === "price") {
        const pa = a.unit.unitPrice ? Number(a.unit.unitPrice) : 0;
        const pb = b.unit.unitPrice ? Number(b.unit.unitPrice) : 0;
        return (pa - pb) * mult;
      }
      if (sortField === "item") {
        const cmp = a.item.name.localeCompare(b.item.name);
        if (cmp !== 0) return cmp * mult;
        return (a.unit.model ?? "").localeCompare(b.unit.model ?? "") * mult;
      }
      if (sortField === "status") {
        if (rankDiff !== 0) return rankDiff * mult;
        return a.unit.serialNumber.localeCompare(b.unit.serialNumber) * mult;
      }
      return (
        formatUnitLocation(a.unit).localeCompare(formatUnitLocation(b.unit)) *
        mult
      );
    });

  function toggleSort(field: "item" | "price" | "status" | "location") {
    setPage(1);
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }

  function handleExportSelected() {
    if (selectedIds.length === 0) return;
    const selectedRows = filteredUnits.filter(({ unit }) =>
      selectedSet.has(unit.id),
    );
    const escapeCsv = (val: string) => `"${val.replaceAll('"', '""')}"`;
    const header = [
      "Serial Number",
      "Item",
      "Model",
      "Specs",
      "Price",
      "Cost",
      "Profit / Loss",
      "Status",
      "Location",
    ];
    const lines = [
      header.join(","),
      ...selectedRows.map(({ item, unit }) => {
        const saleCost = unit.isDeployed ? (unit.saleCost ?? "") : "";
        const pl = unit.isDeployed
          ? computeProfitLoss(unit.unitPrice, unit.saleCost)
          : null;
        return [
          unit.serialNumber,
          item.name,
          unit.model ?? "",
          formatUnitSpecs(item, unit),
          unit.unitPrice ?? "",
          saleCost,
          pl !== null ? formatSignedCurrency(pl) : "",
          unit.status,
          formatUnitLocation(unit),
        ]
          .map(escapeCsv)
          .join(",");
      }),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `koompi-stock-selected-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${selectedRows.length} selected item(s)`);
  }

  function handleConfirmQuickMove(e: FormEvent) {
    e.preventDefault();
    if (!moveEntry || !moveLocationId) return;
    startTransition(async () => {
      const res = await batchUpdateUnitsAction({
        unitIds: [moveEntry.unit.id],
        status: null,
        locationId: moveLocationId,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Moved ${moveEntry.unit.serialNumber}`);
      setMoveEntry(null);
      router.refresh();
    });
  }

  function handleBatchApply() {
    if (selectedIds.length === 0) return;
    if (!batchStatus && !batchLocationId) {
      toast.error("Select a new status or location first");
      return;
    }

    startTransition(async () => {
      const res = await batchUpdateUnitsAction({
        unitIds: selectedIds,
        status: batchStatus || null,
        locationId: batchLocationId || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        res.data.count > 0
          ? `Updated ${res.data.count} item(s)`
          : "Selected items already matched that status and location",
      );
      setSelectedIds([]);
      setBatchStatus("");
      setBatchLocationId("");
      router.refresh();
    });
  }

  function openEditUnitDialog(item: StockItemRow, unit: SerialUnitSummary) {
    setEditEntry({ item, unit });
    setEditSerial(unit.serialNumber);
    setEditModel(unit.model ?? "");
    setEditBrand(unit.brand ?? "");
    setEditCpu(unit.cpu ?? "");
    setEditRam(unit.ram ?? "");
    setEditStorage(unit.storage ?? "");
    setEditOs(unit.os ?? "");
    setEditBarcode(unit.barcode ?? "");
    setEditAssetTag(unit.assetTag ?? "");
    setEditStatus(unit.status);
    setEditLocationId(unit.locationId);
    setEditRemark(unit.remark ?? "");
    setEditPrice(unit.unitPrice ?? item.unitPrice ?? "");
    setEditSaleCost(unit.saleCost ?? item.saleCost ?? "");
  }

  function handleSaveUnitEdit(e: FormEvent) {
    e.preventDefault();
    if (!editEntry) return;
    const parsedPrice = normalizePriceDraft(editPrice);
    if (!parsedPrice.valid) {
      toast.error("Price must be a valid amount (e.g. 199.00)");
      return;
    }
    const parsedSaleCost = normalizePriceDraft(editSaleCost);
    if (!parsedSaleCost.valid) {
      toast.error("Cost must be a valid amount (e.g. 420.00)");
      return;
    }

    startTransition(async () => {
      const res = await updateStockUnitAction({
        id: editEntry.unit.id,
        serialNumber: editSerial,
        model: editModel || null,
        brand: editBrand || null,
        cpu: editCpu || null,
        ram: editRam || null,
        storage: editStorage || null,
        os: editOs || null,
        barcode: editBarcode || null,
        assetTag: editAssetTag || null,
        status: editStatus,
        locationId: editLocationId,
        remark: editRemark || null,
        unitPrice: parsedPrice.normalized,
        saleCost: parsedSaleCost.normalized,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated ${res.data.serialNumber}`);
      setEditEntry(null);
      router.refresh();
    });
  }

  function openSelectedPriceDialog() {
    const grouped = new Map<
      string,
      { item: StockItemRow; count: number; hasDeployed: boolean }
    >();
    for (const item of items) {
      for (const unit of item.components) {
        if (!selectedSet.has(unit.id)) continue;
        const current = grouped.get(item.id);
        if (current) {
          current.count += 1;
          if (unit.isDeployed) current.hasDeployed = true;
        } else {
          grouped.set(item.id, {
            item,
            count: 1,
            hasDeployed: unit.isDeployed,
          });
        }
      }
    }

    setPriceEditProducts(
      Array.from(grouped.values()).map(({ item, count, hasDeployed }) => ({
        id: item.id,
        name: item.name,
        subtitle: item.model || item.sku,
        unitPrice: item.unitPrice,
        saleCost: item.saleCost,
        isDeployed: hasDeployed,
        badgeText: `${count} ${count === 1 ? "unit" : "units"}`,
      })),
    );
  }

  function handleConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    startTransition(async () => {
      if (target.kind === "units") {
        const res = await deleteStockUnitsAction({ unitIds: target.ids });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(`Deleted ${res.data.count} item(s) from stock`);
        const deletedSet = new Set(target.ids);
        setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      } else {
        const res = await clearBulkStockAction({ itemId: target.item.id });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        toast.success(`Cleared ${target.item.name} from stock`);
      }
      setDeleteTarget(null);
      router.refresh();
    });
  }

  function handleAdjust(e: FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    startTransition(async () => {
      const res = await adjustBulkStockAction({
        itemId: adjustItem.id,
        locationId: adjLocationId,
        quantityDelta: Number(adjDelta),
        note: adjNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Quantity adjusted");
      setAdjNote("");
      setAdjustItem(null);
    });
  }

  const stockInHref =
    activeCategory !== "ALL"
      ? `/inventory/stock-in?category=${activeCategory}`
      : "/inventory/stock-in";

  const totalOut = items.reduce((sum, i) => sum + i.schoolQuantity, 0);
  const totalRepair = items.reduce((sum, i) => sum + i.repairQuantity, 0);
  const totalHqValue =
    reconciled?.totalHqValue ??
    items.reduce(
      (sum, i) => sum + i.hqQuantity * (i.unitPrice ? Number(i.unitPrice) : 0),
      0,
    );
  const bulkItems = filtered
    .filter((i) => i.trackingMode === "BULK")
    .sort((a, b) => {
      const aHasHq = a.hqQuantity > 0 ? 1 : 0;
      const bHasHq = b.hqQuantity > 0 ? 1 : 0;
      if (aHasHq !== bHasHq) return bHasHq - aHasHq;
      return a.name.localeCompare(b.name);
    });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Levels"
        subtitle="Items in HQ stock, items out, and total value"
        actions={
          <Link
            href={stockInHref}
            className={cn(
              buttonVariants({ size: "sm" }),
              "h-9 px-4 text-[13px]",
            )}
          >
            <Plus className="h-4 w-4" />
            Stock In
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">In HQ Stock</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {totalHq}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {reconciled.serializedHqCount} S/N · {reconciled.bulkHqCount}{" "}
                bulk
              </p>
            ) : null}
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Boxes className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Items Out</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {totalOut}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {reconciled.serializedOutCount} S/N · {reconciled.bulkOutCount}{" "}
                bulk
              </p>
            ) : null}
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Send className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">In Repair</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-amber-700">
              {totalRepair}
            </p>
            {reconciled && reconciled.scrappedCount > 0 ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                +{reconciled.scrappedCount} broken
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-500">
                Workshop queue
              </p>
            )}
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Wrench className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">HQ Value</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {formatCurrency(totalHqValue)}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {reconciled.deployedSaleValue > 0
                  ? `Sale P/L: ${formatSignedCurrency(reconciled.deployedProfitLoss)}`
                  : `${formatCurrency(reconciled.serializedHqValue)} S/N + ${formatCurrency(reconciled.bulkHqValue)} bulk`}
              </p>
            ) : null}
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <DollarSign className="h-4 w-4" />
          </span>
        </div>
      </div>

      <TableSection
        filterBar={
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search S/N, item, model, location..."
                    className="h-9 pl-8 text-[13px]"
                  />
                </div>

                <div className={filterTabTrackClassName}>
                  <button
                    type="button"
                    onClick={() => selectCategory("ALL")}
                    className={filterTabClassName(activeCategory === "ALL")}
                  >
                    All
                  </button>

                  {presentCategories.map((cat) => {
                    const active = activeCategory === cat.value;
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => selectCategory(cat.value)}
                        className={filterTabClassName(active)}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Status
                </span>
                <div className={filterTabTrackClassName}>
                  {(
                    [
                      { value: "ALL", label: "All" },
                      { value: "IN_STOCK", label: "In Stock" },
                      { value: "DEPLOYED", label: "Deployed" },
                      { value: "IN_REPAIR", label: "In Repair" },
                    ] as const
                  ).map((opt) => {
                    const active = statusFilter === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setStatusFilter(opt.value);
                          setPage(1);
                        }}
                        className={filterTabClassName(active)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <span className="text-[13px] whitespace-nowrap text-slate-500">
                <strong className="font-mono font-medium text-slate-700">
                  {filteredUnits.length + bulkItems.length}
                </strong>{" "}
                {filteredUnits.length + bulkItems.length === 1
                  ? "item"
                  : "items"}
              </span>
            </div>
          </div>
        }
      >
        {filteredUnits.length === 0 && bulkItems.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Cpu} title="No items found" />
          </div>
        ) : (
          <div className="space-y-4">
            {filteredUnits.length > 0
              ? (() => {
                  const effectiveSize =
                    pageSize <= 0
                      ? Math.max(1, filteredUnits.length)
                      : pageSize;
                  const totalPages = Math.max(
                    1,
                    Math.ceil(filteredUnits.length / effectiveSize),
                  );
                  const safePage = Math.min(page, totalPages);
                  const startIndex = (safePage - 1) * effectiveSize;
                  const pagedUnits = filteredUnits.slice(
                    startIndex,
                    startIndex + effectiveSize,
                  );
                  const pagedIds = pagedUnits.map((p) => p.unit.id);
                  const allPageSelected =
                    pagedIds.length > 0 &&
                    pagedIds.every((id) => selectedSet.has(id));
                  const somePageSelected =
                    pagedIds.some((id) => selectedSet.has(id)) &&
                    !allPageSelected;

                  function toggleSelectAllPage() {
                    if (allPageSelected) {
                      const pageSet = new Set(pagedIds);
                      setSelectedIds((prev) =>
                        prev.filter((id) => !pageSet.has(id)),
                      );
                    } else {
                      setSelectedIds((prev) =>
                        Array.from(new Set([...prev, ...pagedIds])),
                      );
                    }
                  }

                  function toggleUnitSelection(unitId: string) {
                    setSelectedIds((prev) =>
                      prev.includes(unitId)
                        ? prev.filter((id) => id !== unitId)
                        : [...prev, unitId],
                    );
                  }

                  return (
                    <>
                      {selectedIds.length > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-200/70 bg-sky-50/75 px-5 py-2.5">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="rounded-full bg-sky-600 px-2.5 py-0.5 font-mono font-semibold text-white">
                              {selectedIds.length}
                            </span>
                            <span className="font-medium text-slate-700">
                              selected
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedIds([])}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-500 hover:bg-white hover:text-slate-800"
                            >
                              <X className="h-3 w-3" />
                              Clear
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="w-44">
                              <StyledSelect
                                value={batchStatus}
                                onValueChange={setBatchStatus}
                                options={BATCH_STATUS_OPTIONS}
                                placeholder="Change Status..."
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="w-52">
                              <StyledSelect
                                value={batchLocationId}
                                onValueChange={setBatchLocationId}
                                options={[
                                  { value: "", label: "Assign Location..." },
                                  ...availableBatchLocations.map((l) => ({
                                    value: l.id,
                                    label: l.name,
                                  })),
                                ]}
                                placeholder="Assign Location..."
                                className="h-8 text-xs"
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 px-3 text-xs"
                              disabled={
                                pending || (!batchStatus && !batchLocationId)
                              }
                              onClick={handleBatchApply}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Apply Update
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 bg-white px-3 text-xs"
                              disabled={pending}
                              onClick={openSelectedPriceDialog}
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              Edit Price & Cost
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 bg-white px-3 text-xs"
                              onClick={handleExportSelected}
                            >
                              <Download className="h-3.5 w-3.5" />
                              Export Selected
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-8 px-3 text-xs"
                              disabled={pending}
                              onClick={() =>
                                setDeleteTarget({
                                  kind: "units",
                                  ids: selectedIds,
                                  label: `${selectedIds.length} selected item(s)`,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      <Table compact>
                        <TableHeader>
                          <TableRow className="h-9 text-xs">
                            <TableHead className="w-9 text-center">
                              <input
                                type="checkbox"
                                aria-label="Select all visible rows"
                                checked={allPageSelected}
                                ref={(el) => {
                                  if (el) el.indeterminate = somePageSelected;
                                }}
                                onChange={toggleSelectAllPage}
                                className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                              />
                            </TableHead>
                            <TableHead className="w-8 text-center">
                              No.
                            </TableHead>
                            <SortableTableHead
                              label="Item"
                              active={sortField === "item"}
                              direction={sortDirection}
                              onSort={() => toggleSort("item")}
                            />
                            <TableHead>S/N</TableHead>
                            <TableHead>Specs</TableHead>
                            <SortableTableHead
                              label="Price"
                              align="right"
                              active={sortField === "price"}
                              direction={sortDirection}
                              onSort={() => toggleSort("price")}
                            />
                            <TableHead className="text-right">Cost</TableHead>
                            <TableHead className="text-right whitespace-nowrap">
                              P/L
                            </TableHead>
                            <SortableTableHead
                              label="Status"
                              active={sortField === "status"}
                              direction={sortDirection}
                              onSort={() => toggleSort("status")}
                            />
                            <SortableTableHead
                              label="Location"
                              active={sortField === "location"}
                              direction={sortDirection}
                              onSort={() => toggleSort("location")}
                            />
                            <TableHead className="text-right">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedUnits.map(({ item, unit }, idx) => {
                            const specTags = getUnitSpecTags(item, unit);
                            const locationText = formatUnitLocation(unit);
                            const checked = selectedSet.has(unit.id);
                            const unitSaleCost = unit.isDeployed
                              ? unit.saleCost
                              : null;
                            const unitProfitLoss = unit.isDeployed
                              ? computeProfitLoss(unit.unitPrice, unitSaleCost)
                              : null;
                            return (
                              <TableRow
                                key={unit.id}
                                data-state={checked ? "selected" : undefined}
                                className="h-11 text-xs"
                              >
                                <TableCell className="text-center">
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${unit.serialNumber}`}
                                    checked={checked}
                                    onChange={() =>
                                      toggleUnitSelection(unit.id)
                                    }
                                    className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                                  />
                                </TableCell>
                                <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                                  {startIndex + idx + 1}
                                </TableCell>
                                <TableCell className="min-w-0 max-w-[135px]">
                                  <div className="flex items-center gap-1.5 ">
                                    <span className="text-slate-400">
                                      <CategoryIcon category={item.category} />
                                    </span>
                                    <span
                                      className="truncate font-semibold text-slate-900"
                                      title={item.name}
                                    >
                                      {item.name}
                                    </span>
                                  </div>
                                  {unit.model ? (
                                    <div
                                      className="truncate pl-5 text-[11px] text-slate-500"
                                      title={unit.model}
                                    >
                                      {unit.model}
                                    </div>
                                  ) : null}
                                </TableCell>
                                <TableCell>
                                  <CodePill
                                    href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                                    className="px-1.5 py-0.5 text-[10.5px]"
                                  >
                                    {unit.serialNumber}
                                  </CodePill>
                                </TableCell>
                                <TableCell className="max-w-[140px] whitespace-normal">
                                  <SpecTags tags={specTags} />
                                </TableCell>
                                <TableCell className="text-right font-medium tabular-nums text-slate-800">
                                  {unit.unitPrice
                                    ? formatCurrency(unit.unitPrice)
                                    : "—"}
                                </TableCell>
                                <TableCell className="text-right font-medium tabular-nums text-slate-800">
                                  {unitSaleCost
                                    ? formatCurrency(unitSaleCost)
                                    : "—"}
                                </TableCell>
                                <TableCell className="text-right">
                                  <ProfitLossPill diff={unitProfitLoss} />
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <StatusBadge value={unit.status} />
                                    {unit.returnedAt ? (
                                      <StatusBadge value="RETURNED" />
                                    ) : null}
                                  </div>
                                </TableCell>
                                <TableCell
                                  className="max-w-[115px] truncate text-slate-600"
                                  title={locationText}
                                >
                                  {locationText}
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex items-center justify-end gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDetailEntry({ item, unit })
                                      }
                                      className={cn(
                                        rowActionClassName,
                                        "h-7 px-2 text-[11px]",
                                      )}
                                    >
                                      View
                                      <ChevronRight className="h-3 w-3" />
                                    </button>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger
                                        aria-label={`More actions for ${unit.serialNumber}`}
                                        className="inline-flex h-7 w-6 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-200/70 hover:text-slate-800 group-hover/row:opacity-100 data-popup-open:bg-slate-200/70 data-popup-open:opacity-100"
                                      >
                                        <MoreHorizontal className="h-3.5 w-3.5" />
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent
                                        align="end"
                                        className="w-40"
                                      >
                                        <DropdownMenuItem
                                          onClick={() =>
                                            openEditUnitDialog(item, unit)
                                          }
                                          className="text-xs"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                          Edit Unit
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                          onClick={() => {
                                            setMoveEntry({ item, unit });
                                            setMoveLocationId(unit.locationId);
                                          }}
                                          className="text-xs"
                                        >
                                          <MapPin className="h-3.5 w-3.5" />
                                          Move Location
                                        </DropdownMenuItem>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          variant="destructive"
                                          onClick={() =>
                                            setDeleteTarget({
                                              kind: "units",
                                              ids: [unit.id],
                                              label: unit.serialNumber,
                                            })
                                          }
                                          className="text-xs"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          Delete
                                        </DropdownMenuItem>
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 px-5 py-3 text-xs text-slate-600">
                        <span>
                          Showing{" "}
                          <strong className="font-mono text-slate-900">
                            {startIndex + 1}–
                            {Math.min(
                              startIndex + pagedUnits.length,
                              filteredUnits.length,
                            )}
                          </strong>{" "}
                          of{" "}
                          <strong className="font-mono text-slate-900">
                            {filteredUnits.length}
                          </strong>{" "}
                          units
                        </span>

                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-500">Rows:</span>
                            {[25, 50, 100, 0].map((size) => (
                              <button
                                key={size}
                                type="button"
                                onClick={() => {
                                  setPageSize(size);
                                  setPage(1);
                                }}
                                className={cn(
                                  "rounded px-2 py-0.5 font-mono text-xs transition-colors",
                                  pageSize === size
                                    ? "bg-sky-600 font-semibold text-white"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                                )}
                              >
                                {size === 0 ? "All" : size}
                              </button>
                            ))}
                          </div>

                          {totalPages > 1 ? (
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={safePage <= 1}
                                onClick={() =>
                                  setPage((p) => Math.max(1, p - 1))
                                }
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                Prev
                              </Button>
                              <span className="px-1 font-mono tabular-nums">
                                {safePage} / {totalPages}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={safePage >= totalPages}
                                onClick={() =>
                                  setPage((p) => Math.min(totalPages, p + 1))
                                }
                              >
                                Next
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </>
                  );
                })()
              : null}

            {bulkItems.length > 0 ? (
              <div className="border-t border-border/80 bg-slate-50/40">
                <div className="flex items-center justify-between border-b border-border/60 px-5 py-2.5">
                  <div className="flex items-center gap-2">
                    <Boxes className="h-4 w-4 text-sky-600" />
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Accessories & Spare Parts
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Counted by qty
                  </span>
                </div>
                <Table compact>
                  <TableHeader>
                    <TableRow className="h-9 text-xs">
                      <TableHead className="w-10 text-center">No.</TableHead>
                      <TableHead>Item / Model</TableHead>
                      <TableHead>Specs</TableHead>
                      <TableHead>Unit</TableHead>
                      <TableHead className="text-right">In HQ</TableHead>
                      <TableHead className="text-right">Out</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                      <TableHead className="text-right">P/L</TableHead>
                      <TableHead className="text-right">HQ Value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkItems.map((row, idx) => {
                      const low = row.hqQuantity <= row.minStockLevel;
                      const unitPriceNum = row.unitPrice
                        ? Number(row.unitPrice)
                        : 0;
                      const stockValue = unitPriceNum * row.hqQuantity;
                      const bulkHasDeployed = row.schoolQuantity > 0;
                      const bulkSaleCost = bulkHasDeployed
                        ? row.saleCost
                        : null;
                      const bulkProfitLoss = bulkHasDeployed
                        ? computeProfitLoss(row.unitPrice, bulkSaleCost)
                        : null;
                      const bulkSpecTags = buildSpecTags(
                        [row.storage],
                        row.specs,
                      );
                      return (
                        <TableRow key={row.id} className="h-11 text-xs">
                          <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="max-w-[190px]">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">
                                <CategoryIcon category={row.category} />
                              </span>
                              <span
                                className="truncate font-semibold text-slate-900"
                                title={row.name}
                              >
                                {row.name}
                              </span>
                            </div>
                            {row.model ? (
                              <div
                                className="truncate pl-5.5 text-[11px] text-slate-500"
                                title={row.model}
                              >
                                {row.model}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="max-w-[200px] whitespace-normal">
                            <SpecTags tags={bulkSpecTags} />
                          </TableCell>
                          <TableCell className="font-mono text-slate-600">
                            {row.uom}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold tabular-nums text-slate-900">
                            {row.hqQuantity}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                            {row.schoolQuantity}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-slate-700">
                            {row.unitPrice
                              ? formatCurrency(row.unitPrice)
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-slate-700">
                            {bulkSaleCost ? formatCurrency(bulkSaleCost) : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <ProfitLossPill diff={bulkProfitLoss} />
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums text-slate-900">
                            {unitPriceNum > 0
                              ? formatCurrency(stockValue)
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {low ? (
                              <StatusBadge
                                value="LOW"
                                label={`Low (min ${row.minStockLevel})`}
                                tone="red"
                              />
                            ) : (
                              <StatusBadge value="OK" label="OK" tone="green" />
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setAdjustItem(row)}
                                className={cn(rowActionClassName, "h-7 px-2.5")}
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Adjust
                              </button>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`More actions for ${row.name}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-200/70 hover:text-slate-800 group-hover/row:opacity-100 data-popup-open:bg-slate-200/70 data-popup-open:opacity-100"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-40"
                                >
                                  <DropdownMenuItem
                                    onClick={() =>
                                      setPriceEditProducts([
                                        {
                                          id: row.id,
                                          name: row.name,
                                          subtitle: row.model || row.sku,
                                          unitPrice: row.unitPrice,
                                          saleCost: row.saleCost,
                                          isDeployed: bulkHasDeployed,
                                        },
                                      ])
                                    }
                                    className="text-xs"
                                  >
                                    <DollarSign className="h-3.5 w-3.5" />
                                    Edit Price & Cost
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => setAdjustItem(row)}
                                    className="text-xs"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                    Adjust Qty
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() =>
                                      setDeleteTarget({
                                        kind: "bulk",
                                        item: row,
                                      })
                                    }
                                    className="text-xs"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Clear Stock
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </div>
        )}
      </TableSection>

      {/* Unit Details Drawer (Barcode / Code, OS, Remark, Specs & Timeline link) */}
      <Sheet
        open={Boolean(detailEntry)}
        onOpenChange={(open) => {
          if (!open) setDetailEntry(null);
        }}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto bg-white p-0 sm:max-w-md"
        >
          <SheetHeader className="border-b border-slate-200/70 bg-slate-50/70 px-5 py-4">
            <SheetTitle className="flex flex-wrap items-center gap-2 pr-8 text-base">
              <span className="font-mono break-all">
                {detailEntry?.unit.serialNumber}
              </span>
              {detailEntry ? (
                <StatusBadge value={detailEntry.unit.status} />
              ) : null}
            </SheetTitle>
            <SheetDescription className="text-xs text-slate-500">
              {detailEntry
                ? `${detailEntry.item.name}${detailEntry.unit.model ? ` · ${detailEntry.unit.model}` : ""}`
                : ""}
            </SheetDescription>
          </SheetHeader>

          {detailEntry ? (
            <div className="space-y-5 p-5 text-xs">
              <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 sm:grid-cols-2">
                <div className="min-w-0 sm:col-span-2">
                  <p className="text-slate-400">Item / Model</p>
                  <p className="mt-0.5 break-words font-semibold text-slate-900">
                    {detailEntry.item.name}
                    {detailEntry.unit.model
                      ? ` · ${detailEntry.unit.model}`
                      : ""}
                  </p>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <p className="text-slate-400">Specs</p>
                  <div className="mt-1">
                    <SpecTags
                      tags={getUnitSpecTags(detailEntry.item, detailEntry.unit)}
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Barcode / Code</p>
                  <p className="mt-0.5 break-all font-mono text-slate-800">
                    {detailEntry.unit.barcode ??
                      detailEntry.unit.assetTag ??
                      "—"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">OS</p>
                  <p className="mt-0.5 break-words text-slate-800">
                    {detailEntry.unit.os ?? "—"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Price (Get In)</p>
                  <p className="mt-0.5 font-medium tabular-nums text-slate-800">
                    {detailEntry.unit.unitPrice
                      ? formatCurrency(detailEntry.unit.unitPrice)
                      : "—"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Cost (Sale)</p>
                  <p className="mt-0.5 font-medium tabular-nums text-slate-800">
                    {detailEntry.unit.isDeployed && detailEntry.unit.saleCost
                      ? formatCurrency(detailEntry.unit.saleCost)
                      : "—"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Profit / Loss</p>
                  <div className="mt-0.5">
                    <ProfitLossPill
                      diff={
                        detailEntry.unit.isDeployed
                          ? computeProfitLoss(
                              detailEntry.unit.unitPrice,
                              detailEntry.unit.saleCost,
                            )
                          : null
                      }
                    />
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-slate-400">Recipient / Location</p>
                  <p className="mt-0.5 break-words text-slate-800">
                    {formatUnitLocation(detailEntry.unit)}
                  </p>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <p className="text-slate-400">Remark</p>
                  <p className="mt-0.5 break-words text-slate-700">
                    {detailEntry.unit.remark ?? "—"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5 px-3 text-xs"
                    disabled={pending}
                    onClick={() => {
                      const entry = detailEntry;
                      setDetailEntry(null);
                      openEditUnitDialog(entry.item, entry.unit);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-1.5 px-3 text-xs"
                    disabled={pending}
                    onClick={() => {
                      const entry = detailEntry;
                      setDetailEntry(null);
                      setMoveEntry(entry);
                      setMoveLocationId(entry.unit.locationId);
                    }}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Move
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-1.5 px-3 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    disabled={pending}
                    onClick={() => {
                      const entry = detailEntry;
                      setDetailEntry(null);
                      setDeleteTarget({
                        kind: "units",
                        ids: [entry.unit.id],
                        label: entry.unit.serialNumber,
                      });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>

                <Link
                  href={`/inventory/units/${encodeURIComponent(detailEntry.unit.serialNumber)}`}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "h-9 gap-1.5 px-4 text-xs",
                  )}
                >
                  Full Timeline
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* Quick Move Location Modal */}
      <Dialog
        open={Boolean(moveEntry)}
        onOpenChange={(open) => {
          if (!open) setMoveEntry(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">
              Move Unit · {moveEntry?.unit.serialNumber}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleConfirmQuickMove} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">New Location</Label>
              <StyledSelect
                value={moveLocationId}
                onValueChange={setMoveLocationId}
                options={availableBatchLocations.map((l) => ({
                  value: l.id,
                  label: l.name,
                }))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setMoveEntry(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending || !moveLocationId}
              >
                Move Unit
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjust Bulk Modal */}
      <Dialog
        open={Boolean(adjustItem)}
        onOpenChange={(open) => {
          if (!open) setAdjustItem(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Adjust Qty · {adjustItem?.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdjust} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Location</Label>
                <StyledSelect
                  value={adjLocationId}
                  onValueChange={setAdjLocationId}
                  options={locations.map((l) => ({
                    value: l.id,
                    label: l.name,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Change (+/-)</Label>
                <Input
                  type="number"
                  required
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reason</Label>
              <Input
                required
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="Count check / damaged"
                className="h-9 text-sm"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save Adjustment
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Serialized Unit Modal */}
      <Dialog
        open={Boolean(editEntry)}
        onOpenChange={(open) => {
          if (!open) setEditEntry(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="pr-8 text-base">
              Edit Unit · {editEntry?.item.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveUnitEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Serial Number *</Label>
                <Input
                  required
                  value={editSerial}
                  onChange={(e) => setEditSerial(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Model</Label>
                <Input
                  value={editModel}
                  onChange={(e) => setEditModel(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Price (Get In $)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    $
                  </span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="0.00"
                    className="h-9 pl-6 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Cost (Sale $)</Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    $
                  </span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editSaleCost}
                    onChange={(e) => setEditSaleCost(e.target.value)}
                    placeholder="Empty until deployed"
                    className="h-9 pl-6 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="col-span-2 flex flex-col justify-center space-y-1 sm:col-span-1">
                <Label className="text-xs">Profit / Loss</Label>
                <div className="flex h-9 items-center">
                  <ProfitLossPill
                    diff={computeProfitLoss(
                      normalizePriceDraft(editPrice).normalized,
                      normalizePriceDraft(editSaleCost).normalized,
                    )}
                  />
                </div>
              </div>
            </div>
            <p className="text-[10px] text-slate-400">
              Cost is shown in the Stock Lists column only when deployed.
              Changes record in Manage → Log.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Status</Label>
                <StyledSelect
                  value={editStatus}
                  onValueChange={setEditStatus}
                  options={BATCH_STATUS_OPTIONS.filter((o) => o.value !== "")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Location</Label>
                <StyledSelect
                  value={editLocationId}
                  onValueChange={setEditLocationId}
                  options={availableBatchLocations.map((l) => ({
                    value: l.id,
                    label: l.name,
                  }))}
                />
              </div>
            </div>

            {editEntry?.item.category === "MINI_PC" ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">CPU</Label>
                  <Input
                    value={editCpu}
                    onChange={(e) => setEditCpu(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">RAM</Label>
                  <Input
                    value={editRam}
                    onChange={(e) => setEditRam(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Storage</Label>
                  <Input
                    value={editStorage}
                    onChange={(e) => setEditStorage(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">OS</Label>
                  <Input
                    value={editOs}
                    onChange={(e) => setEditOs(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Brand</Label>
                <Input
                  value={editBrand}
                  onChange={(e) => setEditBrand(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Barcode / Code</Label>
                <Input
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Asset Tag</Label>
                <Input
                  value={editAssetTag}
                  onChange={(e) => setEditAssetTag(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Remark</Label>
              <Input
                value={editRemark}
                onChange={(e) => setEditRemark(e.target.value)}
                placeholder="Optional note..."
                className="h-9 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
                onClick={() => setEditEntry(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                Save Changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Stock Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {deleteTarget?.kind === "bulk"
                ? "Clear Item Stock"
                : "Delete from Stock"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-xs text-slate-600">
            <p>
              {deleteTarget?.kind === "bulk" ? (
                <>
                  Clear all stock quantity for{" "}
                  <strong className="font-semibold text-slate-900">
                    {deleteTarget.item.name}
                  </strong>{" "}
                  from Stock Levels?
                </>
              ) : (
                <>
                  Permanently delete{" "}
                  <strong className="font-semibold text-slate-900">
                    {deleteTarget?.label}
                  </strong>{" "}
                  and its movement history from stock?
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
                onClick={handleConfirmDelete}
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleteTarget?.kind === "bulk" ? "Clear Stock" : "Delete"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <EditProductPricesDialog
        open={Boolean(priceEditProducts && priceEditProducts.length > 0)}
        onOpenChange={(open) => {
          if (!open) setPriceEditProducts(null);
        }}
        products={priceEditProducts ?? []}
        onSaved={() => {
          setPriceEditProducts(null);
          setSelectedIds([]);
          router.refresh();
        }}
      />
    </div>
  );
}
