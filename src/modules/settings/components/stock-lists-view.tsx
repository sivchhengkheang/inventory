"use client";

import { Fragment, useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DollarSign,
  Layers,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useGlobalYear } from "@/components/layout/global-year-provider";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { CustomSegmentDialog } from "@/components/shared/custom-segment-dialog";
import { EditProductPricesDialog } from "@/components/shared/edit-product-prices-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardActions,
  MobileCardList,
  MobileCardMeta,
  MobileGroupHeader,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  buildSpecTags,
  gridTableClassName,
  gridTableDenseClassName,
  PageHeader,
  ProfitLossPill,
  SpecTags,
  TableSection,
  rowActionClassName,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { SpecificationsEditor } from "@/components/shared/specifications-editor";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { YearGroupHeaderRow } from "@/components/shared/year-group";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCategoryLabel } from "@/lib/categories";
import { buildItemSpecsValue, extractSpecMetaFields } from "@/lib/spec-lines";
import { cn, computeProfitLoss, formatCurrency } from "@/lib/utils";
import { filterByYear, groupByYear } from "@/lib/year-group";
import {
  createCatalogItemAction,
  deleteCatalogItemAction,
  updateCatalogItemAction,
} from "@/modules/catalog/catalog.actions";
import {
  ConfirmDeleteDialog,
  LookupTabPanel,
  type StockListLookupRow,
} from "@/modules/settings/components/stock-list-shared";
import type { DeploymentSegmentRecord } from "@/modules/deployments/custom-segments";
import { deleteDeploymentSegmentAction } from "@/modules/settings/settings.actions";

export interface StockListItemRow {
  id: string;
  name: string;
  category: string;
  categoryLabel: string | null;
  brand: string | null;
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
  serialPrefix: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
  hqQuantity: number;
  deployedQuantity: number;
  deployedProfitLoss: number | null;
  hasSerialUnits: boolean;
  canDelete: boolean;
  createdAt?: Date | string;
}

type TabKey = "items" | "categories" | "brands" | "segments";

const VALID_TABS = new Set<TabKey>([
  "items",
  "categories",
  "brands",
  "segments",
]);

const TRACKING_OPTIONS = [
  { value: "SERIALIZED", label: "With S/N" },
  { value: "BULK", label: "Bulk Qty" },
];

function getItemSpecTags(item: StockListItemRow): string[] {
  if (item.category === "MINI_PC") {
    return buildSpecTags([item.cpu, item.ram, item.storage], item.specs);
  }
  return buildSpecTags([], item.specs);
}

interface ItemFormState {
  name: string;
  categoryCode: string;
  trackingMode: string;
  brand: string;
  model: string;
  unitPrice: string;
  saleCost: string;
  unitCost: string;
  minStockLevel: string;
  specs: string;
  serialPrefix: string;
  supplierId: string;
}

function createInitialItemForm(
  item: StockListItemRow | null,
  defaultCategory: string,
): ItemFormState {
  if (!item) {
    return {
      name: "",
      categoryCode: defaultCategory,
      trackingMode:
        defaultCategory === "MINI_PC" || defaultCategory === "MONITOR"
          ? "SERIALIZED"
          : "BULK",
      brand: "KOOMPI",
      model: "",
      unitPrice: "",
      saleCost: "",
      unitCost: "",
      minStockLevel: "5",
      specs: "",
      serialPrefix: "",
      supplierId: "",
    };
  }
  return {
    name: item.name,
    categoryCode: item.categoryLabel ? item.categoryLabel : item.category,
    trackingMode: item.trackingMode,
    brand: item.brand ?? "",
    model: item.model ?? "",
    unitPrice: item.unitPrice ?? "",
    saleCost: item.saleCost ?? "",
    unitCost: item.unitCost ?? "",
    minStockLevel: String(item.minStockLevel ?? 5),
    specs: buildItemSpecsValue(item),
    serialPrefix: item.serialPrefix ?? "",
    supplierId: item.supplierId ?? "",
  };
}

export function StockListsView({
  items,
  categories,
  brands,
  segments = [],
  suppliers = [],
  initialTab,
}: {
  items: StockListItemRow[];
  categories: StockListLookupRow[];
  brands: StockListLookupRow[];
  units?: StockListLookupRow[];
  segments?: DeploymentSegmentRecord[];
  suppliers?: Array<{ id: string; name: string; phone: string | null }>;
  initialTab?: string;
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const { selectedYear, setSelectedYear } = useGlobalYear();

  const resolvedTab: TabKey =
    initialTab && VALID_TABS.has(initialTab as TabKey)
      ? (initialTab as TabKey)
      : "items";
  const [activeTab, setActiveTab] = useState<TabKey>(resolvedTab);

  // Items tab state
  const [itemQuery, setItemQuery] = useState("");
  const [itemCategoryFilter, setItemCategoryFilter] = useState("ALL");
  const [collapsedYears, setCollapsedYears] = useState<Record<string, boolean>>(
    {},
  );
  const [itemSortField, setItemSortField] = useState<
    "name" | "price" | "cost" | "stock" | null
  >(null);
  const [itemSortDir, setItemSortDir] = useState<SortDirection>("asc");
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockListItemRow | null>(null);
  const [deletingItem, setDeletingItem] = useState<StockListItemRow | null>(
    null,
  );
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [bulkPriceDialogOpen, setBulkPriceDialogOpen] = useState(false);
  const [segmentDialogOpen, setSegmentDialogOpen] = useState(false);
  const [editingSegment, setEditingSegment] =
    useState<DeploymentSegmentRecord | null>(null);
  const [deletingSegment, setDeletingSegment] =
    useState<DeploymentSegmentRecord | null>(null);
  const [itemForm, setItemForm] = useState<ItemFormState>(() =>
    createInitialItemForm(null, categories[0]?.code ?? "MINI_PC"),
  );

  function refreshAll() {
    router.refresh();
  }

  function toggleItemSort(field: "name" | "price" | "cost" | "stock") {
    if (itemSortField === field) {
      setItemSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setItemSortField(field);
      setItemSortDir("asc");
    }
  }

  // Filter & sort items (auto-bucketed by createdAt year)
  const yearScopedItems = useMemo(
    () => filterByYear(items, selectedYear, (item) => item.createdAt),
    [items, selectedYear],
  );

  const filteredItems = yearScopedItems
    .filter((item) => {
      const itemCatKey = item.categoryLabel || item.category;
      if (
        itemCategoryFilter !== "ALL" &&
        item.category !== itemCategoryFilter &&
        itemCatKey !== itemCategoryFilter
      ) {
        return false;
      }
      const q = itemQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.model ?? "").toLowerCase().includes(q) ||
        (item.brand ?? "").toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (!itemSortField) return 0;
      const mult = itemSortDir === "asc" ? 1 : -1;
      if (itemSortField === "name") return a.name.localeCompare(b.name) * mult;
      if (itemSortField === "price") {
        const pa = a.unitPrice ? Number(a.unitPrice) : 0;
        const pb = b.unitPrice ? Number(b.unitPrice) : 0;
        return (pa - pb) * mult;
      }
      if (itemSortField === "cost") {
        const ca = a.saleCost ? Number(a.saleCost) : 0;
        const cb = b.saleCost ? Number(b.saleCost) : 0;
        return (ca - cb) * mult;
      }
      return (a.hqQuantity - b.hqQuantity) * mult;
    });

  const groupedItems = useMemo(
    () => groupByYear(filteredItems, (item) => item.createdAt),
    [filteredItems],
  );

  const categorySelectOptions = (() => {
    const map = new Map<string, { value: string; label: string }>();
    for (const c of categories) {
      map.set(c.code, { value: c.code, label: c.label });
    }
    if (itemForm.categoryCode && !map.has(itemForm.categoryCode)) {
      map.set(itemForm.categoryCode, {
        value: itemForm.categoryCode,
        label: formatCategoryLabel(itemForm.categoryCode),
      });
    }
    return Array.from(map.values());
  })();

  const brandSelectOptions = (() => {
    const list = [{ value: "", label: "No Brand" }];
    const seen = new Set<string>([""]);
    for (const b of brands) {
      if (!seen.has(b.label)) {
        seen.add(b.label);
        list.push({ value: b.label, label: b.label });
      }
    }
    if (itemForm.brand && !seen.has(itemForm.brand)) {
      list.push({ value: itemForm.brand, label: itemForm.brand });
    }
    return list;
  })();

  function openNewItemDialog() {
    setEditingItem(null);
    setItemForm(createInitialItemForm(null, categories[0]?.code ?? "MINI_PC"));
    setItemDialogOpen(true);
  }

  function openEditItemDialog(item: StockListItemRow) {
    setEditingItem(item);
    const matchingCat = categories.find(
      (c) =>
        c.code === item.category ||
        (item.categoryLabel &&
          c.label.toLowerCase() === item.categoryLabel.toLowerCase()),
    );
    const form = createInitialItemForm(item, categories[0]?.code ?? "MINI_PC");
    if (matchingCat) {
      form.categoryCode = matchingCat.code;
    }
    setItemForm(form);
    setItemDialogOpen(true);
  }

  function handleSaveItem(e: FormEvent) {
    e.preventDefault();
    const selectedCat = categories.find(
      (c) => c.code === itemForm.categoryCode,
    );
    const metaSpecs =
      itemForm.categoryCode === "MINI_PC"
        ? extractSpecMetaFields(itemForm.specs)
        : { cpu: null, ram: null, storage: null, os: null };
    const payload = {
      ...(editingItem ? { id: editingItem.id } : {}),
      name: itemForm.name,
      category: itemForm.categoryCode,
      categoryLabel:
        selectedCat?.label ?? formatCategoryLabel(itemForm.categoryCode),
      trackingMode: itemForm.trackingMode,
      brand: itemForm.brand || null,
      model: itemForm.model || null,
      unitPrice: itemForm.unitPrice || null,
      saleCost: itemForm.saleCost || null,
      unitCost: itemForm.unitCost || null,
      uom: editingItem?.uom || "pcs",
      minStockLevel: Number(itemForm.minStockLevel) || 0,
      ...metaSpecs,
      specs: itemForm.specs || null,
      serialPrefix:
        itemForm.trackingMode === "SERIALIZED"
          ? itemForm.serialPrefix || null
          : null,
      supplierId: itemForm.supplierId || null,
    };

    startTransition(async () => {
      const res = editingItem
        ? await updateCatalogItemAction(payload)
        : await createCatalogItemAction(payload);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editingItem ? "Item defaults updated" : "Item added");
      setItemDialogOpen(false);
      refreshAll();
    });
  }

  function confirmDeleteItem() {
    if (!deletingItem) return;
    const target = deletingItem;
    startTransition(async () => {
      const res = await deleteCatalogItemAction({
        id: target.id,
        force: !target.canDelete,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Item "${target.name}" removed`);
      setDeletingItem(null);
      setSelectedItemIds((prev) => prev.filter((id) => id !== target.id));
      refreshAll();
    });
  }

  const selectedItemSet = new Set(selectedItemIds);
  const selectedProducts = items.filter((item) => selectedItemSet.has(item.id));
  const filteredItemIds = filteredItems.map((item) => item.id);
  const allFilteredSelected =
    filteredItemIds.length > 0 &&
    filteredItemIds.every((id) => selectedItemSet.has(id));

  function enterSelectionMode() {
    setSelectionMode(true);
  }

  function exitSelectionMode() {
    setSelectionMode(false);
    setSelectedItemIds([]);
  }

  function toggleSelectAllFiltered() {
    const pageSet = new Set(filteredItemIds);
    if (allFilteredSelected) {
      setSelectedItemIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedItemIds((prev) =>
        Array.from(new Set([...prev, ...filteredItemIds])),
      );
    }
  }

  function toggleItemSelection(itemId: string) {
    setSelectedItemIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId],
    );
  }

  function openBulkPriceDialog() {
    setBulkPriceDialogOpen(true);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-2.5 md:space-y-4">
      <PageHeader
        title="Product"
        actions={
          <>
            {activeTab === "items" ? (
              <Button
                type="button"
                size="sm"
                className="h-8.5 gap-1 rounded-xl px-3 text-[12px] font-medium shadow-xs md:hidden"
                disabled={!canManageInventory}
                title={
                  !canManageInventory
                    ? "Admin or Warehouse role required"
                    : undefined
                }
                onClick={openNewItemDialog}
              >
                <Plus className="h-3.5 w-3.5" />
                Item
              </Button>
            ) : null}
            <Link
              href="/inventory/stock-in"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "hidden h-8 gap-1.5 rounded-lg border-slate-200/90 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 sm:h-8.5 sm:px-3 sm:text-xs md:inline-flex",
              )}
            >
              <PackagePlus className="h-3.5 w-3.5" />
              <span className="sm:hidden">Stock In</span>
              <span className="hidden sm:inline">Go to Stock In</span>
            </Link>
          </>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          const tab = next as TabKey;
          setActiveTab(tab);
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            if (tab === "items") url.searchParams.delete("tab");
            else url.searchParams.set("tab", tab);
            window.history.replaceState(null, "", url.toString());
          }
        }}
        className="space-y-3"
      >
        <ResponsiveFilterTabs
          value={activeTab}
          onValueChange={(next) => {
          const tab = next as TabKey;
          setActiveTab(tab);
          if (typeof window !== "undefined") {
            const url = new URL(window.location.href);
            if (tab === "items") url.searchParams.delete("tab");
            else url.searchParams.set("tab", tab);
            window.history.replaceState(null, "", url.toString());
          }
        }}
          mobilePrefix="Section"
          ariaLabel="Product section"
          className="sm:hidden"
          options={[
            {
              value: "items",
              label: "Items",
              icon: <Package className="h-3.5 w-3.5" />,
            },
            {
              value: "categories",
              label: "Categories",
              icon: <Tag className="h-3.5 w-3.5" />,
            },
            { value: "brands", label: "Brands" },
            {
              value: "segments",
              label: "Segments",
              icon: <Layers className="h-3.5 w-3.5" />,
            },
          ]}
        />
        <TabsList className="hidden flex-wrap sm:inline-flex">
          <TabsTrigger value="items">
            <Package className="h-3.5 w-3.5" />
            Items
          </TabsTrigger>
          <TabsTrigger value="categories">
            <Tag className="h-3.5 w-3.5" />
            Categories
          </TabsTrigger>
          <TabsTrigger value="brands">Brands</TabsTrigger>
          <TabsTrigger value="segments">
            <Layers className="h-3.5 w-3.5" />
            Segments
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Items & Specs / Prices */}
        <TabsContent value="items" className="space-y-3">
          <TableSection
            commandBar={
              <>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                  <Button
                    type="button"
                    size="sm"
                    className="hidden h-8 rounded-lg px-3 text-xs font-medium shadow-xs md:inline-flex"
                    disabled={!canManageInventory}
                    title={
                      !canManageInventory
                        ? "Admin or Warehouse role required"
                        : undefined
                    }
                    onClick={openNewItemDialog}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="sm:hidden">Item</span>
                    <span className="hidden sm:inline">New Item</span>
                  </Button>

                  <ResponsiveFilterTabs
                    value={itemCategoryFilter}
                    onValueChange={setItemCategoryFilter}
                    mobilePrefix="Category"
                    ariaLabel="Filter items by category"
                    options={[
                      { value: "ALL", label: "All" },
                      ...categories.map((cat) => ({
                        value: cat.code,
                        label: cat.label,
                      })),
                    ]}
                  />
                </div>

                <div className="flex w-full flex-nowrap items-center gap-2 sm:w-auto sm:flex-wrap">
                  <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <Input
                      value={itemQuery}
                      onChange={(e) => setItemQuery(e.target.value)}
                      placeholder="Search items…"
                      className="h-9 w-full rounded-[10px] border-0 bg-[#767680]/[0.08] pl-8 text-xs placeholder:text-[#526071] focus-visible:bg-white md:h-8 md:rounded-lg md:border md:border-slate-200/80 md:bg-slate-50/70"
                    />
                  </div>
                  {!selectionMode ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9 shrink-0 rounded-[10px] border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50 md:h-8 md:rounded-lg"
                      onClick={enterSelectionMode}
                    >
                      Select
                    </Button>
                  ) : null}
                </div>
              </>
            }
            filterBar={
              selectionMode ? (
                <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-600 px-2 font-mono text-[11px] font-semibold text-white">
                      {selectedProducts.length}
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      selected
                    </span>
                    {selectedProducts.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedItemIds([])}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-white hover:text-slate-800"
                      >
                        <X className="h-3 w-3" />
                        Clear
                      </button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7.5 rounded-lg bg-white px-2.5 text-xs font-medium"
                      onClick={toggleSelectAllFiltered}
                    >
                      {allFilteredSelected ? "Deselect All" : "Select All"}
                    </Button>
                    {selectedProducts.length === 0 ? (
                      <span className="text-[11px] text-slate-500">
                        Click any row to select
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedProducts.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 px-3 text-xs"
                        disabled={pending || !canManageInventory}
                        title={
                          !canManageInventory
                            ? "Manager or Admin access required"
                            : undefined
                        }
                        onClick={openBulkPriceDialog}
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Edit Price & Cost
                      </Button>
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
              ) : undefined
            }
          >
            {filteredItems.length === 0 ? (
              <EmptyState
                icon={Package}
                title={
                  selectedYear !== "ALL"
                    ? `No items added in ${selectedYear}`
                    : "No matching items"
                }
                action={
                  selectedYear !== "ALL" && items.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setSelectedYear("ALL")}
                    >
                      Show All Years
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <MobileCardList>
                  {groupedItems.map((group) => {
                    const isCollapsed = Boolean(collapsedYears[group.key]);
                    const gStock = group.items.reduce(
                      (sum, i) => sum + (i.hqQuantity || 0),
                      0,
                    );
                    const gDeployed = group.items.reduce(
                      (sum, i) => sum + (i.deployedQuantity || 0),
                      0,
                    );
                    return (
                      <Fragment key={`m-it-${group.key}`}>
                        <MobileGroupHeader
                          label={group.label}
                          count={group.items.length}
                          unitLabel="items"
                          collapsed={isCollapsed}
                          onToggle={() =>
                            setCollapsedYears((prev) => ({
                              ...prev,
                              [group.key]: !prev[group.key],
                            }))
                          }
                          summary={
                            <>
                              <span className="font-medium text-slate-700">
                                {gStock} in
                              </span>
                              {gDeployed > 0 ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700">
                                  {gDeployed} out
                                </span>
                              ) : null}
                            </>
                          }
                        />
                        {isCollapsed
                          ? null
                          : group.items.map((item) => {
                              const modelBrand = [item.model, item.brand]
                                .filter(Boolean)
                                .join(" · ");
                              const selected = selectedItemSet.has(item.id);
                              const hasDeployed = item.deployedQuantity > 0;
                              const unitProfitLoss =
                                hasDeployed && item.deployedProfitLoss !== null
                                  ? item.deployedProfitLoss
                                  : computeProfitLoss(
                                      item.unitPrice,
                                      item.saleCost,
                                    );
                              return (
                                <MobileRecordCard
                                  key={`m-item-${item.id}`}
                                  selected={selected}
                                  onClick={
                                    selectionMode
                                      ? () => toggleItemSelection(item.id)
                                      : undefined
                                  }
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-slate-900">
                                        {item.name}
                                      </p>
                                      <p className="truncate text-[11px] text-slate-500">
                                        {item.categoryLabel || item.category}
                                        {modelBrand ? ` · ${modelBrand}` : ""}
                                      </p>
                                    </div>
                                    {!selectionMode ? (
                                      <div
                                        className="flex shrink-0 items-center gap-1"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          className="size-8 rounded-full bg-slate-100/80 text-slate-600 hover:bg-slate-200/80"
                                          aria-label={`Edit ${item.name}`}
                                          disabled={!canManageInventory}
                                          onClick={() => openEditItemDialog(item)}
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          className="size-8 rounded-full text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                                          aria-label={`Delete ${item.name}`}
                                          disabled={
                                            !canManageInventory ||
                                            !item.canDelete
                                          }
                                          onClick={() => setDeletingItem(item)}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    ) : null}
                                  </div>
                                  <MobileCardMeta className="pt-0.5">
                                    <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                      In {item.hqQuantity}
                                    </span>
                                    <span className="font-mono text-[#185e74] tabular-nums">
                                      Out {item.deployedQuantity}
                                    </span>
                                    {item.unitPrice ? (
                                      <span className="tabular-nums">
                                        {formatCurrency(item.unitPrice)}
                                        {item.saleCost ? ` → ${formatCurrency(item.saleCost)}` : ""}
                                      </span>
                                    ) : item.saleCost ? (
                                      <span className="tabular-nums">
                                        Sale {formatCurrency(item.saleCost)}
                                      </span>
                                    ) : null}
                                    {unitProfitLoss !== null ? (
                                      <ProfitLossPill diff={unitProfitLoss} />
                                    ) : null}
                                  </MobileCardMeta>
                                </MobileRecordCard>
                              );
                            })}
                      </Fragment>
                    );
                  })}
                </MobileCardList>
                <div className="hidden md:block">
                <Table compact className={gridTableDenseClassName}>
                    <TableHeader>
                      <TableRow className="h-8.5 bg-transparent">
                        <SortableTableHead
                          label="Item / Model"
                          active={itemSortField === "name"}
                          direction={itemSortDir}
                          onSort={() => toggleItemSort("name")}
                          className="w-[22%]"
                        />
                        <TableHead className="w-[16%]">Category</TableHead>
                        <TableHead className="w-[9%]">Specs</TableHead>
                        <SortableTableHead
                          label="Buy Cost"
                          active={itemSortField === "price"}
                          direction={itemSortDir}
                          onSort={() => toggleItemSort("price")}
                          className="w-[10%]"
                        />
                        <SortableTableHead
                          label="Sale Price"
                          active={itemSortField === "cost"}
                          direction={itemSortDir}
                          onSort={() => toggleItemSort("cost")}
                          className="w-[10%]"
                        />
                        <TableHead
                          className="w-[10%] whitespace-nowrap"
                          title="Profit / Loss (Sale Price - Buy Cost)"
                        >
                          P/L
                        </TableHead>
                        <SortableTableHead
                          label="Stock"
                          active={itemSortField === "stock"}
                          direction={itemSortDir}
                          onSort={() => toggleItemSort("stock")}
                          className="w-[9%]"
                        />
                        <TableHead className="w-[14%] text-right">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupedItems.map((group) => {
                        const isCollapsed = Boolean(collapsedYears[group.key]);
                        const gStock = group.items.reduce(
                          (sum, i) => sum + (i.hqQuantity || 0),
                          0,
                        );
                        const gDeployed = group.items.reduce(
                          (sum, i) => sum + (i.deployedQuantity || 0),
                          0,
                        );

                        return (
                          <Fragment key={group.key}>
                            <YearGroupHeaderRow
                              colSpan={8}
                              yearLabel={group.label}
                              count={group.items.length}
                              unitLabel="items"
                              collapsed={isCollapsed}
                              onToggle={() =>
                                setCollapsedYears((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }))
                              }
                              summary={
                                <>
                                  <span className="font-medium text-slate-700">
                                    {gStock} in stock
                                  </span>
                                  {gDeployed > 0 ? (
                                    <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700">
                                      {gDeployed} out
                                    </span>
                                  ) : null}
                                </>
                              }
                            />
                            {isCollapsed
                              ? null
                              : group.items.map((item) => {
                                  const specTags = getItemSpecTags(item);
                                  const modelBrand =
                                    [item.model, item.brand]
                                      .filter(Boolean)
                                      .join(" · ") || "—";
                                  const selected = selectedItemSet.has(item.id);
                                  const hasDeployed = item.deployedQuantity > 0;
                                  const displayedCost = item.saleCost;
                                  const unitProfitLoss =
                                    hasDeployed &&
                                    item.deployedProfitLoss !== null
                                      ? item.deployedProfitLoss
                                      : computeProfitLoss(
                                          item.unitPrice,
                                          displayedCost,
                                        );
                                  return (
                                    <TableRow
                                      key={item.id}
                                      data-state={
                                        selected ? "selected" : undefined
                                      }
                                      onClick={(e) => {
                                        if (!selectionMode) return;
                                        if (
                                          (e.target as HTMLElement).closest(
                                            "button, [role='menuitem']",
                                          )
                                        ) {
                                          return;
                                        }
                                        toggleItemSelection(item.id);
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
                                        <div
                                          className="truncate font-semibold text-slate-900"
                                          title={item.name}
                                        >
                                          {item.name}
                                        </div>
                                        <div
                                          className="truncate text-[11px] text-slate-400"
                                          title={modelBrand}
                                        >
                                          {modelBrand}
                                        </div>
                                      </TableCell>
                                      <TableCell>
                                        <StatusBadge
                                          value={item.category}
                                          label={
                                            item.categoryLabel ||
                                            formatCategoryLabel(item.category)
                                          }
                                        />
                                      </TableCell>
                                      <TableCell className="whitespace-normal">
                                        <SpecTags tags={specTags} />
                                      </TableCell>
                                      <TableCell className="font-mono font-medium tabular-nums text-slate-900">
                                        {item.unitPrice ? (
                                          formatCurrency(item.unitPrice)
                                        ) : (
                                          <span className="text-slate-400">
                                            —
                                          </span>
                                        )}
                                      </TableCell>
                                      <TableCell className="font-mono font-medium tabular-nums text-slate-900">
                                        {displayedCost ? (
                                          formatCurrency(displayedCost)
                                        ) : (
                                          <span className="text-slate-400">
                                            —
                                          </span>
                                        )}
                                      </TableCell>
                                      <TableCell>
                                        <ProfitLossPill diff={unitProfitLoss} />
                                      </TableCell>
                                      <TableCell className="font-mono tabular-nums text-slate-700">
                                        {item.hqQuantity}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <div className="flex items-center justify-end gap-1.5">
                                          <button
                                            type="button"
                                            className={rowActionClassName}
                                            disabled={pending || !canManageInventory}
                                            title={
                                              !canManageInventory
                                                ? "Manager or Admin access required"
                                                : undefined
                                            }
                                            onClick={() =>
                                              openEditItemDialog(item)
                                            }
                                          >
                                            <Pencil className="h-3 w-3" />
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            aria-label={`Delete ${item.name}`}
                                            title={
                                              !canManageInventory
                                                ? "Manager or Admin access required"
                                                : `Delete ${item.name}`
                                            }
                                            disabled={pending || !canManageInventory}
                                            onClick={() =>
                                              setDeletingItem(item)
                                            }
                                            className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </TableSection>
        </TabsContent>

        {/* Tab 2: Categories */}
        <TabsContent value="categories">
          <LookupTabPanel
            kind="CATEGORY"
            singularLabel="Category"
            placeholder="e.g. Cables, Docking Station..."
            rows={categories}
            onMutated={refreshAll}
          />
        </TabsContent>

        {/* Tab 3: Brands */}
        <TabsContent value="brands">
          <LookupTabPanel
            kind="BRAND"
            singularLabel="Brand"
            placeholder="e.g. KOOMPI, Logitech, Dell..."
            rows={brands}
            onMutated={refreshAll}
          />
        </TabsContent>

        {/* Tab 4: Custom Deployment Segments */}
        <TabsContent value="segments">
          <TableSection
            commandBar={
              <>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 rounded-lg px-3 text-xs font-medium shadow-xs"
                  disabled={!canManageInventory}
                  title={
                    !canManageInventory
                      ? "Manager or Admin access required"
                      : undefined
                  }
                  onClick={() => {
                    setEditingSegment(null);
                    setSegmentDialogOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Segment
                </Button>
                <span className="text-xs text-slate-500">
                  Optional deployment segments
                </span>
              </>
            }
          >
            {segments.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={Layers}
                  title="No custom segments yet — click New Segment to add one"
                />
              </div>
            ) : (
              <>
                <MobileCardList>
                  {segments.map((seg) => (
                    <MobileRecordCard key={`m-seg-${seg.id}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-slate-900">
                            {seg.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {seg.deliveryTitle}
                          </p>
                        </div>
                        <StatusBadge
                          value={seg.active ? "ACTIVE" : "INACTIVE"}
                          label={seg.active ? "Active" : "Hidden"}
                          className="shrink-0"
                        />
                      </div>
                      <MobileCardMeta>
                        <span>
                          {seg.segmentType === "SET" ? "Bundled Set" : "Item"}
                        </span>
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {seg.defaultSetPrice
                            ? formatCurrency(seg.defaultSetPrice)
                            : "From item(s)"}
                        </span>
                      </MobileCardMeta>
                      <MobileCardActions>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canManageInventory}
                          onClick={() => {
                            setEditingSegment(seg);
                            setSegmentDialogOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          disabled={!canManageInventory}
                          onClick={() => setDeletingSegment(seg)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </MobileCardActions>
                    </MobileRecordCard>
                  ))}
                </MobileCardList>
                <div className="hidden md:block">
                <Table className={gridTableClassName}>
                    <TableHeader>
                      <TableRow className="h-8.5 bg-transparent">
                        <TableHead className="w-[17%]">Segment</TableHead>
                        <TableHead className="w-[11%]">Type</TableHead>
                        <TableHead className="w-[20%]">
                          Delivery Note Title
                        </TableHead>
                        <TableHead className="w-[22%]">Components</TableHead>
                        <TableHead className="w-[11%]">Price</TableHead>
                        <TableHead className="w-[9%]">Status</TableHead>
                        <TableHead className="w-[10%] text-right">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {segments.map((seg) => (
                        <TableRow key={seg.id}>
                          <TableCell className="truncate font-semibold text-slate-900">
                            {seg.name}
                          </TableCell>
                          <TableCell>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                              {seg.segmentType === "SET" ? "Bundled Set" : "Item"}
                            </span>
                          </TableCell>
                          <TableCell className="truncate text-xs text-slate-600">
                            {seg.deliveryTitle}
                          </TableCell>
                          <TableCell className="truncate text-xs text-slate-600">
                            {seg.slots
                              .map((slot) =>
                                seg.segmentType === "SET"
                                  ? `${slot.quantityPerSet}× ${slot.label}`
                                  : slot.label,
                              )
                              .join(" · ")}
                          </TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">
                            {seg.defaultSetPrice
                              ? formatCurrency(seg.defaultSetPrice)
                              : "From item(s)"}
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              value={seg.active ? "ACTIVE" : "INACTIVE"}
                              label={seg.active ? "Active" : "Hidden"}
                            />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={!canManageInventory}
                                title={
                                  !canManageInventory
                                    ? "Manager or Admin access required"
                                    : undefined
                                }
                                onClick={() => {
                                  setEditingSegment(seg);
                                  setSegmentDialogOpen(true);
                                }}
                                className={rowActionClassName}
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={!canManageInventory}
                                title={
                                  !canManageInventory
                                    ? "Manager or Admin access required"
                                    : `Delete ${seg.name}`
                                }
                                onClick={() => setDeletingSegment(seg)}
                                className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-rose-500"
                                aria-label={`Delete ${seg.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </TableSection>
        </TabsContent>
      </Tabs>

      {/* Item Add / Edit Dialog */}
      <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
        <DialogContent className="sm:max-h-[90vh] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              {editingItem ? `Edit Item · ${editingItem.name}` : "New Item"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveItem} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="product-item-name" className="text-xs">
                  Item Name *
                </Label>
                <Input
                  id="product-item-name"
                  required
                  value={itemForm.name}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="e.g. KOOMPI Mini PC"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <StyledSelect
                  value={itemForm.categoryCode}
                  onValueChange={(nextCat) =>
                    setItemForm((f) => ({
                      ...f,
                      categoryCode: nextCat,
                      trackingMode: editingItem?.hasSerialUnits
                        ? f.trackingMode
                        : nextCat === "MINI_PC" || nextCat === "MONITOR"
                          ? "SERIALIZED"
                          : "BULK",
                    }))
                  }
                  options={categorySelectOptions}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Model</Label>
                <Input
                  value={itemForm.model}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, model: e.target.value }))
                  }
                  placeholder="KOOMPI Mini v2"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Buy Cost ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={itemForm.unitPrice}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, unitPrice: e.target.value }))
                  }
                  placeholder="390.00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Sale Price ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={itemForm.saleCost}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, saleCost: e.target.value }))
                  }
                  placeholder="0.00"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Brand</Label>
                <StyledSelect
                  value={itemForm.brand}
                  onValueChange={(val) =>
                    setItemForm((f) => ({ ...f, brand: val }))
                  }
                  options={brandSelectOptions}
                />
              </div>
            </div>

            <SpecificationsEditor
              value={itemForm.specs}
              onChange={(nextSpecs) =>
                setItemForm((f) => ({ ...f, specs: nextSpecs }))
              }
              label="Specifications"
            />

            <div
              className={cn(
                "grid gap-3",
                itemForm.trackingMode === "SERIALIZED"
                  ? "sm:grid-cols-2"
                  : "sm:grid-cols-1",
              )}
            >
              <div className="space-y-1">
                <Label className="text-xs">Tracking</Label>
                <StyledSelect
                  value={itemForm.trackingMode}
                  disabled={Boolean(editingItem?.hasSerialUnits)}
                  onValueChange={(val) =>
                    setItemForm((f) => ({ ...f, trackingMode: val }))
                  }
                  options={TRACKING_OPTIONS}
                />
              </div>
              {itemForm.trackingMode === "SERIALIZED" ? (
                <div className="space-y-1">
                  <Label className="text-xs">Default S/N Prefix</Label>
                  <Input
                    value={itemForm.serialPrefix}
                    onChange={(e) =>
                      setItemForm((f) => ({
                        ...f,
                        serialPrefix: e.target.value,
                      }))
                    }
                    placeholder="e.g. KMPMINI26000"
                    className="h-9 font-mono text-xs"
                  />
                </div>
              ) : null}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                Default Supplier{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </Label>
              <StyledSelect
                value={itemForm.supplierId}
                onValueChange={(val) =>
                  setItemForm((f) => ({ ...f, supplierId: val }))
                }
                options={[
                  { value: "", label: "No default supplier" },
                  ...suppliers.map((s) => ({
                    value: s.id,
                    label: s.phone ? `${s.name} (${s.phone})` : s.name,
                  })),
                ]}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setItemDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                {editingItem ? "Save Changes" : "Add Item"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <EditProductPricesDialog
        open={bulkPriceDialogOpen}
        onOpenChange={setBulkPriceDialogOpen}
        products={selectedProducts.map((item) => ({
          id: item.id,
          name: item.name,
          subtitle:
            [item.model, item.brand].filter(Boolean).join(" · ") || undefined,
          unitPrice: item.unitPrice,
          saleCost: item.saleCost,
          isDeployed: item.deployedQuantity > 0,
        }))}
        onSaved={() => {
          setBulkPriceDialogOpen(false);
          exitSelectionMode();
          refreshAll();
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingItem)}
        title="Delete Item"
        targetName={deletingItem?.name ?? ""}
        targetCode={deletingItem?.model ?? ""}
        warning={
          deletingItem && !deletingItem.canDelete
            ? `This item has stock (${deletingItem.hqQuantity} in stock) or unit/movement history. Deleting it will permanently remove its stock units and movement history too.`
            : undefined
        }
        confirmLabel="Delete Item"
        pending={pending}
        onClose={() => setDeletingItem(null)}
        onConfirm={confirmDeleteItem}
      />

      <CustomSegmentDialog
        open={segmentDialogOpen}
        onOpenChange={setSegmentDialogOpen}
        editing={editingSegment}
        categories={categories.map((c) => ({ code: c.code, label: c.label }))}
        catalogItems={items.map((item) => ({
          id: item.id,
          name: item.name,
          category: item.category,
          categoryLabel: item.categoryLabel,
          trackingMode: item.trackingMode,
        }))}
        onSaved={() => refreshAll()}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingSegment)}
        title="Delete Segment"
        targetName={deletingSegment?.name ?? ""}
        targetCode={deletingSegment?.deliveryTitle ?? ""}
        confirmLabel="Delete Segment"
        pending={pending}
        onClose={() => setDeletingSegment(null)}
        onConfirm={() => {
          if (!deletingSegment) return;
          const target = deletingSegment;
          startTransition(async () => {
            const res = await deleteDeploymentSegmentAction({ id: target.id });
            if (!res.ok) {
              toast.error(res.error);
              return;
            }
            toast.success(`Deleted segment "${target.name}"`);
            setDeletingSegment(null);
            refreshAll();
          });
        }}
      />
    </div>
  );
}
