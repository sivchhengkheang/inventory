"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Boxes,
  Check,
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
import { useStaffRole } from "@/components/layout/staff-role-provider";
import {
  EditProductPricesDialog,
  normalizePriceDraft,
  type PriceEditableProduct,
} from "@/components/shared/edit-product-prices-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  buildSpecTags,
  CodePill,
  gridTableDenseClassName,
  OverviewStrip,
  PageHeader,
  ProfitLossPill,
  rowActionClassName,
  SpecTags,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import {
  DEFAULT_PAGE_SIZE,
  TablePagination,
} from "@/components/shared/table-pagination";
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
  { value: "", label: "Status..." },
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
  // Always show the physical location clearly for units currently in warehouse/repair
  if (
    unit.status === "IN_STOCK" ||
    unit.status === "IN_REPAIR" ||
    unit.status === "INSPECTING"
  ) {
    return unit.locationName;
  }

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
  initialStatus = "ALL",
  initialLowStock = false,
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
  initialStatus?: "ALL" | "IN_STOCK" | "DEPLOYED" | "IN_REPAIR";
  initialLowStock?: boolean;
  reconciled?: ReconciledSummary;
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "IN_STOCK" | "DEPLOYED" | "IN_REPAIR"
  >(initialStatus);
  const [lowStockOnly, setLowStockOnly] = useState(initialLowStock);
  const activeCategory = initialCategory || "ALL";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [sortField, setSortField] = useState<
    "item" | "price" | "status" | "location" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  // Bulk selection & batch update state
  const [selectionMode, setSelectionMode] = useState(false);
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
    locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
    locations[0]?.id ??
    "";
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
    .filter(({ item, unit }) => {
      if (
        lowStockOnly &&
        !(item.minStockLevel > 0 && item.hqQuantity <= item.minStockLevel)
      ) {
        return false;
      }
      return matchesStatus(unit.status, statusFilter);
    })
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

  const filteredUnitIds = filteredUnits.map((p) => p.unit.id);
  const allFilteredSelected =
    filteredUnitIds.length > 0 &&
    filteredUnitIds.every((id) => selectedSet.has(id));

  function toggleSelectAllFiltered() {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredUnitIds);
    }
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedIds([]);
    setBatchStatus("");
    setBatchLocationId("");
  }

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
      "Buy Cost",
      "Sale Price",
      "Profit / Loss",
      "Status",
      "Location",
    ];
    const lines = [
      header.join(","),
      ...selectedRows.map(({ item, unit }) => {
        const saleCost = unit.saleCost ?? item.saleCost ?? "";
        const pl = computeProfitLoss(unit.unitPrice, saleCost);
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
      setSelectionMode(false);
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
        subtitle: item.model ?? undefined,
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
        setSelectedIds((prev) => {
          const next = prev.filter((id) => !deletedSet.has(id));
          if (next.length === 0) setSelectionMode(false);
          return next;
        });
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
    .filter(
      (i) =>
        i.trackingMode === "BULK" &&
        (!lowStockOnly || (i.minStockLevel > 0 && i.hqQuantity <= i.minStockLevel)),
    )
    .sort((a, b) => {
      const aHasHq = a.hqQuantity > 0 ? 1 : 0;
      const bHasHq = b.hqQuantity > 0 ? 1 : 0;
      if (aHasHq !== bHasHq) return bHasHq - aHasHq;
      return a.name.localeCompare(b.name);
    });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Lists"
        actions={
          <div className="flex items-center gap-2">
            <a
              href="/api/export?type=stock"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
              )}
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Export CSV</span>
            </a>
            <Link
              href={stockInHref}
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-8 rounded-lg px-2.5 text-[11.5px] font-medium shadow-xs sm:h-8.5 sm:px-3.5 sm:text-xs",
              )}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="sm:hidden">Stock</span>
              <span className="hidden sm:inline">Stock In</span>
            </Link>
          </div>
        }
      />

      <OverviewStrip
        items={[
          {
            label: "In Stock",
            mobileLabel: "Stock",
            value: totalHq,
            sublabel: reconciled
              ? `${reconciled.serializedHqCount} S/N · ${reconciled.bulkHqCount} bulk`
              : undefined,
            icon: <Boxes className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Items Out",
            mobileLabel: "Out",
            value: totalOut,
            sublabel: reconciled
              ? `${reconciled.serializedOutCount} S/N · ${reconciled.bulkOutCount} bulk`
              : undefined,
            icon: <Send className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "In Repair",
            mobileLabel: "Repair",
            value: totalRepair,
            sublabel:
              reconciled && reconciled.scrappedCount > 0
                ? `+${reconciled.scrappedCount} broken`
                : "workshop",
            icon: <Wrench className="h-3.5 w-3.5" />,
            tone: "amber",
          },
          {
            label: "Stock Value",
            mobileLabel: "Value",
            value: formatCurrency(totalHqValue),
            sublabel: reconciled
              ? reconciled.deployedSaleValue > 0
                ? `P/L ${formatSignedCurrency(reconciled.deployedProfitLoss)}`
                : `${formatCurrency(reconciled.serializedHqValue)} S/N`
              : undefined,
            icon: <DollarSign className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
        ]}
      />

      <TableSection
        commandBar={
          <>
            <ResponsiveFilterTabs
              value={activeCategory}
              onValueChange={selectCategory}
              mobilePrefix="Category"
              ariaLabel="Filter by category"
              options={[
                { value: "ALL", label: "All" },
                ...presentCategories.map((cat) => ({
                  value: cat.value,
                  label: cat.label,
                })),
              ]}
            />

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Search S/N or item…"
                className="h-9 w-full rounded-[10px] border-0 bg-[#767680]/[0.08] pr-7 pl-8 text-xs placeholder:text-[#526071] focus-visible:bg-white md:h-8 md:rounded-lg md:border md:border-slate-200/80 md:bg-slate-50/70"
              />
              {filter ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("");
                    setPage(1);
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </>
        }
        filterBar={
          selectionMode && filteredUnits.length > 0 ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-7 items-center rounded-lg px-2.5 text-xs font-semibold tabular-nums",
                    selectedIds.length > 0
                      ? "bg-sky-600 text-white"
                      : "bg-slate-200/75 text-slate-700",
                  )}
                >
                  {selectedIds.length} selected
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7.5 rounded-lg bg-white px-2.5 text-xs font-medium"
                  onClick={toggleSelectAllFiltered}
                >
                  {allFilteredSelected ? "Deselect All" : "Select All"}
                </Button>
                {selectedIds.length === 0 ? (
                  <span className="text-[11px] text-slate-500">
                    Click any row to select
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {selectedIds.length > 0 ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200/80 bg-white p-0.5">
                      <div className="w-32">
                        <StyledSelect
                          value={batchStatus}
                          onValueChange={setBatchStatus}
                          options={BATCH_STATUS_OPTIONS}
                          placeholder="Status..."
                          className="!h-7 rounded-md border-0 bg-transparent text-xs shadow-none"
                        />
                      </div>
                      <span className="h-4 w-px bg-slate-200/80" />
                      <div className="w-38">
                        <StyledSelect
                          value={batchLocationId}
                          onValueChange={setBatchLocationId}
                          options={[
                            { value: "", label: "Location..." },
                            ...availableBatchLocations.map((l) => ({
                              value: l.id,
                              label: l.name,
                            })),
                          ]}
                          placeholder="Location..."
                          className="!h-7 rounded-md border-0 bg-transparent text-xs shadow-none"
                        />
                      </div>
                      <Button
                        type="button"
                        variant={
                          batchStatus || batchLocationId ? "default" : "ghost"
                        }
                        size="sm"
                        className="h-7 rounded-md px-2.5 text-xs"
                        disabled={
                          pending || (!batchStatus && !batchLocationId)
                        }
                        onClick={handleBatchApply}
                      >
                        Apply
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title={
                        !canManageInventory
                          ? "Manager or Admin access required"
                          : "Edit Price & Cost"
                      }
                      className="h-8 gap-1 bg-white px-2.5 text-xs"
                      disabled={pending || !canManageInventory}
                      onClick={openSelectedPriceDialog}
                    >
                      <DollarSign className="h-3.5 w-3.5 text-slate-500" />
                      Price
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Export Selected"
                      className="h-8 gap-1 bg-white px-2.5 text-xs"
                      onClick={handleExportSelected}
                    >
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                      Export
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1 border-red-200 bg-white px-2.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                      disabled={pending || !canManageInventory}
                      title={
                        !canManageInventory
                          ? "Manager or Admin access required"
                          : undefined
                      }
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
                  </>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                  onClick={exitSelectionMode}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">
                  Status
                </span>
                <ResponsiveFilterTabs
                  value={statusFilter}
                  onValueChange={(next) => {
                    setStatusFilter(next);
                    setPage(1);
                  }}
                  mobilePrefix="Status"
                  ariaLabel="Filter by status"
                  options={[
                    { value: "ALL", label: "All" },
                    { value: "IN_STOCK", label: "In Stock" },
                    { value: "DEPLOYED", label: "Deployed" },
                    { value: "IN_REPAIR", label: "In Repair" },
                  ]}
                />
                {lowStockOnly ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLowStockOnly(false);
                      setPage(1);
                      router.replace(
                        activeCategory === "ALL"
                          ? "/inventory"
                          : `/inventory?category=${activeCategory}`,
                      );
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100"
                    title="Clear low stock filter"
                  >
                    <span>Low stock only</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2.5 sm:justify-end">
                <span className="text-[11px] whitespace-nowrap text-slate-500">
                  <strong className="font-medium text-slate-700">
                    {filteredUnits.length + bulkItems.length}
                  </strong>{" "}
                  {filteredUnits.length + bulkItems.length === 1
                    ? "item"
                    : "items"}
                </span>
                {filteredUnits.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7.5 gap-1.5 rounded-lg bg-white px-2.5 text-xs font-medium text-slate-700"
                    onClick={() => setSelectionMode(true)}
                  >
                    <Check className="h-3.5 w-3.5 text-slate-500" />
                    Select
                  </Button>
                ) : null}
              </div>
            </div>
          )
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

                  function toggleUnitSelection(unitId: string) {
                    setSelectedIds((prev) =>
                      prev.includes(unitId)
                        ? prev.filter((id) => id !== unitId)
                        : [...prev, unitId],
                    );
                  }

                  return (
                    <>
                      <MobileCardList>
                        {pagedUnits.map(({ item, unit }) => {
                          const locationText = formatUnitLocation(unit);
                          const selected = selectedSet.has(unit.id);
                          const unitSaleCost = unit.saleCost ?? item.saleCost;
                          const unitProfitLoss = computeProfitLoss(
                            unit.unitPrice,
                            unitSaleCost,
                          );
                          return (
                            <MobileRecordCard
                              key={`m-${unit.id}`}
                              selected={selected}
                              showChevron={!selectionMode}
                              onClick={() => {
                                if (selectionMode) {
                                  toggleUnitSelection(unit.id);
                                } else {
                                  setDetailEntry({ item, unit });
                                }
                              }}
                            >
                              <div className="flex items-center justify-between gap-2.5">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  {selectionMode ? (
                                    <span
                                      aria-hidden="true"
                                      className={cn(
                                        "flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                                        selected
                                          ? "border-[#38A7C8] bg-[#38A7C8] text-white"
                                          : "border-slate-300 bg-white",
                                      )}
                                    >
                                      {selected ? (
                                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                      ) : null}
                                    </span>
                                  ) : (
                                    <span className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-[10px] bg-slate-100 text-slate-500">
                                      <CategoryIcon category={item.category} />
                                    </span>
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-slate-900">
                                      {item.name}
                                    </p>
                                    <p className="truncate text-[11px] text-slate-500">
                                      <span className="font-mono font-medium text-[#185e74]">
                                        {unit.serialNumber}
                                      </span>
                                      {" · "}
                                      <span>{locationText}</span>
                                    </p>
                                  </div>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                  <StatusBadge value={unit.status} />
                                  {unitProfitLoss !== null ? (
                                    <ProfitLossPill diff={unitProfitLoss} />
                                  ) : unit.returnedAt ? (
                                    <StatusBadge value="RETURNED" />
                                  ) : null}
                                </div>
                              </div>
                            </MobileRecordCard>
                          );
                        })}
                      </MobileCardList>

                      <div className="hidden md:block">
                <Table compact className={gridTableDenseClassName}>
                        <TableHeader>
                          <TableRow className="h-8.5 bg-transparent">
                            <SortableTableHead
                              label="Item"
                              active={sortField === "item"}
                              direction={sortDirection}
                              onSort={() => toggleSort("item")}
                              className="w-[20%]"
                            />
                            <TableHead className="w-[19%]">S/N</TableHead>
                            <SortableTableHead
                              label="Buy Cost"
                              active={sortField === "price"}
                              direction={sortDirection}
                              onSort={() => toggleSort("price")}
                              className="w-[9%]"
                            />
                            <TableHead className="w-[9%]">Sale Price</TableHead>
                            <TableHead className="w-[9%] whitespace-nowrap">
                              P/L
                            </TableHead>
                            <SortableTableHead
                              label="Status"
                              active={sortField === "status"}
                              direction={sortDirection}
                              onSort={() => toggleSort("status")}
                              className="w-[11%]"
                            />
                            <SortableTableHead
                              label="Location"
                              active={sortField === "location"}
                              direction={sortDirection}
                              onSort={() => toggleSort("location")}
                              className="w-[13%]"
                            />
                            <TableHead className="w-[10%] text-right">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {pagedUnits.map(({ item, unit }) => {
                            const locationText = formatUnitLocation(unit);
                            const selected = selectedSet.has(unit.id);
                            const unitSaleCost = unit.saleCost ?? item.saleCost;
                            const unitProfitLoss = computeProfitLoss(
                              unit.unitPrice,
                              unitSaleCost,
                            );
                            return (
                              <TableRow
                                key={unit.id}
                                data-state={selected ? "selected" : undefined}
                                onClick={(e) => {
                                  if (!selectionMode) return;
                                  if (
                                    (e.target as HTMLElement).closest(
                                      "button, [role='menuitem']",
                                    )
                                  ) {
                                    return;
                                  }
                                  toggleUnitSelection(unit.id);
                                }}
                                className={cn(
                                  "text-xs",
                                  selectionMode &&
                                    "cursor-pointer select-none hover:bg-sky-50/70",
                                  selected &&
                                    "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-sky-600)]",
                                )}
                              >
                                <TableCell>
                                  <div className="flex items-center justify-start gap-1.5">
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
                                      className="truncate pl-5 text-[11px] text-slate-400"
                                      title={unit.model}
                                    >
                                      {unit.model}
                                    </div>
                                  ) : null}
                                </TableCell>
                                <TableCell>
                                  <CodePill
                                    href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                                    className={cn(
                                      "text-[11px]",
                                      selectionMode && "[&_a]:pointer-events-none",
                                    )}
                                  >
                                    {unit.serialNumber}
                                  </CodePill>
                                </TableCell>
                                <TableCell className="font-medium tabular-nums text-slate-800">
                                  {unit.unitPrice
                                    ? formatCurrency(unit.unitPrice)
                                    : "—"}
                                </TableCell>
                                <TableCell className="font-medium tabular-nums text-slate-800">
                                  {unitSaleCost
                                    ? formatCurrency(unitSaleCost)
                                    : "—"}
                                </TableCell>
                                <TableCell>
                                  <ProfitLossPill diff={unitProfitLoss} />
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap items-center justify-start gap-1">
                                    <StatusBadge value={unit.status} />
                                    {unit.returnedAt ? (
                                      <StatusBadge value="RETURNED" />
                                    ) : null}
                                  </div>
                                </TableCell>
                                <TableCell
                                  className="truncate text-slate-600"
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
                                      className={rowActionClassName}
                                    >
                                      View
                                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                    </button>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger
                                        aria-label={`More actions for ${unit.serialNumber}`}
                                        className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
                                      >
                                        <MoreHorizontal className="h-3.5 w-3.5" />
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent
                                        align="end"
                                        className="w-40"
                                      >
                                        <DropdownMenuItem
                                          disabled={!canManageInventory}
                                          title={
                                            !canManageInventory
                                              ? "Manager or Admin access required"
                                              : undefined
                                          }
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
                                          disabled={!canManageInventory}
                                          title={
                                            !canManageInventory
                                              ? "Manager or Admin access required"
                                              : undefined
                                          }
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
                      </div>

                      <TablePagination
                        start={startIndex + 1}
                        end={Math.min(
                          startIndex + pagedUnits.length,
                          filteredUnits.length,
                        )}
                        total={filteredUnits.length}
                        unitLabel="units"
                        page={safePage}
                        totalPages={totalPages}
                        pageSize={pageSize}
                        onPageSizeChange={(size) => {
                          setPageSize(size);
                          setPage(1);
                        }}
                        onPageChange={setPage}
                      />
                    </>
                  );
                })()
              : null}

            {bulkItems.length > 0 ? (
              <div className="border-t border-border/80 bg-slate-50/40">
                <div className="flex items-center justify-between border-b border-border/60 px-3 py-2.5 sm:px-5">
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

                <MobileCardList>
                  {bulkItems.map((row) => {
                    const low = row.hqQuantity <= row.minStockLevel;
                    const unitPriceNum = row.unitPrice
                      ? Number(row.unitPrice)
                      : 0;
                    const stockValue = unitPriceNum * row.hqQuantity;
                    return (
                      <MobileRecordCard key={`m-bulk-${row.id}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            <span className="mt-0.5 shrink-0 text-slate-400">
                              <CategoryIcon category={row.category} />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-slate-900">
                                {row.name}
                              </p>
                              {row.model ? (
                                <p className="truncate text-[11px] text-slate-400">
                                  {row.model}
                                </p>
                              ) : null}
                            </div>
                          </div>
                          {low ? (
                            <StatusBadge
                              value="LOW"
                              label={`Low (min ${row.minStockLevel})`}
                              tone="red"
                            />
                          ) : (
                            <StatusBadge value="OK" label="OK" tone="green" />
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2 pt-0.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[10.5px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              In: {row.hqQuantity}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              Out: {row.schoolQuantity}
                            </span>
                            {unitPriceNum > 0 ? (
                              <span className="tabular-nums text-slate-600">
                                {formatCurrency(stockValue)}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={!canManageInventory}
                              onClick={() => setAdjustItem(row)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200/85 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors active:bg-slate-100 disabled:opacity-40"
                            >
                              <SlidersHorizontal className="h-3 w-3 text-slate-500" />
                              Adjust
                            </button>
                            <button
                              type="button"
                              disabled={!canManageInventory}
                              onClick={() =>
                                setPriceEditProducts([
                                  {
                                    id: row.id,
                                    name: row.name,
                                    subtitle: row.model ?? undefined,
                                    unitPrice: row.unitPrice,
                                    saleCost: row.saleCost,
                                    isDeployed: row.schoolQuantity > 0,
                                  },
                                ])
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200/85 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors active:bg-slate-100 disabled:opacity-40"
                            >
                              <DollarSign className="h-3 w-3 text-slate-500" />
                              Price
                            </button>
                          </div>
                        </div>
                      </MobileRecordCard>
                    );
                  })}
                </MobileCardList>

                <div className="hidden md:block">
                <Table compact className={gridTableDenseClassName}>
                  <TableHeader>
                    <TableRow className="h-8.5 bg-transparent">
                      <TableHead className="w-[23%]">Item / Model</TableHead>
                      <TableHead className="w-[9%]">In Stock</TableHead>
                      <TableHead className="w-[7%]">Out</TableHead>
                      <TableHead className="w-[9%]">Buy Cost</TableHead>
                      <TableHead className="w-[9%]">Sale Price</TableHead>
                      <TableHead className="w-[9%]">P/L</TableHead>
                      <TableHead className="w-[11%]">Stock Value</TableHead>
                      <TableHead className="w-[11%]">Status</TableHead>
                      <TableHead className="w-[12%] text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkItems.map((row) => {
                      const low = row.hqQuantity <= row.minStockLevel;
                      const unitPriceNum = row.unitPrice
                        ? Number(row.unitPrice)
                        : 0;
                      const stockValue = unitPriceNum * row.hqQuantity;
                      const bulkSaleCost = row.saleCost;
                      const bulkProfitLoss = computeProfitLoss(
                        row.unitPrice,
                        bulkSaleCost,
                      );
                      return (
                        <TableRow key={row.id} className="text-xs">
                          <TableCell>
                            <div className="flex items-center justify-start gap-2">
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
                                className="truncate pl-5.5 text-[11px] text-slate-400"
                                title={row.model}
                              >
                                {row.model}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono font-semibold tabular-nums text-slate-900">
                            {row.hqQuantity}
                          </TableCell>
                          <TableCell className="font-mono tabular-nums text-muted-foreground">
                            {row.schoolQuantity}
                          </TableCell>
                          <TableCell className="tabular-nums text-slate-700">
                            {row.unitPrice
                              ? formatCurrency(row.unitPrice)
                              : "—"}
                          </TableCell>
                          <TableCell className="tabular-nums text-slate-700">
                            {bulkSaleCost ? formatCurrency(bulkSaleCost) : "—"}
                          </TableCell>
                          <TableCell>
                            <ProfitLossPill diff={bulkProfitLoss} />
                          </TableCell>
                          <TableCell className="font-medium tabular-nums text-slate-900">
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
                                disabled={!canManageInventory}
                                title={
                                  !canManageInventory
                                    ? "Manager or Admin access required"
                                    : undefined
                                }
                                onClick={() => setAdjustItem(row)}
                                className={rowActionClassName}
                              >
                                <SlidersHorizontal className="h-3 w-3" />
                                Adjust
                              </button>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`More actions for ${row.name}`}
                                  className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-40"
                                >
                                  <DropdownMenuItem
                                    disabled={!canManageInventory}
                                    title={
                                      !canManageInventory
                                        ? "Manager or Admin access required"
                                        : undefined
                                    }
                                    onClick={() =>
                                      setPriceEditProducts([
                                        {
                                          id: row.id,
                                          name: row.name,
                                          subtitle: row.model ?? undefined,
                                          unitPrice: row.unitPrice,
                                          saleCost: row.saleCost,
                                          isDeployed: row.schoolQuantity > 0,
                                        },
                                      ])
                                    }
                                    className="text-xs"
                                  >
                                    <DollarSign className="h-3.5 w-3.5" />
                                    Edit Price & Cost
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    disabled={!canManageInventory}
                                    title={
                                      !canManageInventory
                                        ? "Manager or Admin access required"
                                        : undefined
                                    }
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
              </div>
            ) : null}
          </div>
        )}
      </TableSection>

      {/* Unit Details Drawer */}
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
          <SheetHeader className="border-b border-slate-200/80 px-5 py-4">
            <SheetTitle className="flex flex-wrap items-center gap-2 pr-8 text-base">
              {detailEntry ? (
                <CodePill className="text-sm font-semibold text-slate-900">
                  {detailEntry.unit.serialNumber}
                </CodePill>
              ) : null}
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

          {detailEntry ? (() => {
            const detailTags = getUnitSpecTags(detailEntry.item, detailEntry.unit);
            return (
            <div className="space-y-4 p-5 text-xs">
              {/* Specs */}
              {detailTags.length > 0 ? (
                <div className="rounded-xl border border-slate-200/85 bg-white px-3.5 py-3">
                  <p className="mb-2 text-[11px] font-medium text-slate-400">
                    Specs
                  </p>
                  <SpecTags inline tags={detailTags} />
                </div>
              ) : null}

              {/* Pricing Strip */}
              <div className="grid grid-cols-1 divide-y divide-slate-200/70 rounded-xl border border-slate-200/85 bg-slate-50/50 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Buy Cost</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                    {detailEntry.unit.unitPrice
                      ? formatCurrency(detailEntry.unit.unitPrice)
                      : "—"}
                  </p>
                </div>
                <div className="px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Sale Price</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                    {(detailEntry.unit.saleCost ?? detailEntry.item.saleCost)
                      ? formatCurrency(
                          (detailEntry.unit.saleCost ??
                            detailEntry.item.saleCost)!,
                        )
                      : "—"}
                  </p>
                </div>
                <div className="px-3.5 py-2.5">
                  <p className="text-[11px] text-slate-400">Profit</p>
                  <div className="mt-0.5">
                    <ProfitLossPill
                      diff={computeProfitLoss(
                        detailEntry.unit.unitPrice,
                        detailEntry.unit.saleCost ?? detailEntry.item.saleCost,
                      )}
                    />
                  </div>
                </div>
              </div>

              {/* Key-Value Details */}
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/85 bg-white">
                <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                  <span className="shrink-0 text-slate-400">
                    Current Location
                  </span>
                  <span className="truncate font-medium text-slate-800">
                    {formatUnitLocation(detailEntry.unit)}
                  </span>
                </div>
                {detailEntry.unit.schoolName &&
                detailEntry.unit.schoolName.toLowerCase() !==
                  detailEntry.unit.locationName.toLowerCase() &&
                (detailEntry.unit.status === "IN_REPAIR" ||
                  detailEntry.unit.status === "INSPECTING") ? (
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <span className="shrink-0 text-slate-400">
                      Assigned School
                    </span>
                    <span className="truncate font-medium text-slate-800">
                      {detailEntry.unit.schoolName}
                    </span>
                  </div>
                ) : null}
                {detailEntry.unit.barcode ? (
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <span className="shrink-0 text-slate-400">Barcode</span>
                    <span className="truncate font-mono text-slate-800">
                      {detailEntry.unit.barcode}
                    </span>
                  </div>
                ) : null}
                {detailEntry.unit.os ? (
                  <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <span className="shrink-0 text-slate-400">OS</span>
                    <span className="truncate text-slate-800">
                      {detailEntry.unit.os}
                    </span>
                  </div>
                ) : null}
                {detailEntry.unit.remark ? (
                  <div className="px-3.5 py-2.5">
                    <p className="text-slate-400">Note</p>
                    <p className="mt-1 break-words leading-relaxed text-slate-700">
                      {detailEntry.unit.remark}
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 px-2.5 text-xs"
                    disabled={pending || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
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
                    className="h-8 gap-1.5 px-2.5 text-xs"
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
                    className="h-8 gap-1.5 px-2.5 text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
                    disabled={pending || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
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
                    "h-8 gap-1.5 px-3 text-xs",
                  )}
                >
                  View History
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
            );
          })() : null}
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
            <DialogTitle className="text-sm font-semibold">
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Adjust Qty · {adjustItem?.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdjust} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setAdjustItem(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending || !canManageInventory}
              >
                Save Adjustment
              </Button>
            </div>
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
            <DialogTitle className="pr-8 text-sm font-semibold">
              Edit Unit · {editEntry?.item.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveUnitEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                <Label className="text-xs">Buy Cost ($)</Label>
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
                <Label className="text-xs">Sale Price ($)</Label>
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                disabled={pending || !canManageInventory}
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
            <DialogTitle className="text-sm font-semibold">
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
                  from Stock Lists?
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
                disabled={pending || !canManageInventory}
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
          setSelectionMode(false);
          router.refresh();
        }}
      />
    </div>
  );
}
