"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  DollarSign,
  Layers,
  MoreHorizontal,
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
import { CustomSegmentDialog } from "@/components/shared/custom-segment-dialog";
import {
  EditProductPricesDialog,
  normalizePriceDraft,
} from "@/components/shared/edit-product-prices-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import {
  buildSpecTags,
  filterTabClassName,
  filterTabTrackClassName,
  gridTableClassName,
  gridTableDenseClassName,
  PageHeader,
  ProfitLossPill,
  SpecTags,
  TableSection,
  rowActionClassName,
} from "@/components/shared/page-palette";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { SpecificationsEditor } from "@/components/shared/specifications-editor";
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
import {
  createCatalogItemAction,
  deleteCatalogItemAction,
  updateCatalogItemAction,
  updateCatalogPricesAction,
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
  sku: string;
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
  hqQuantity: number;
  deployedQuantity: number;
  deployedProfitLoss: number | null;
  hasSerialUnits: boolean;
  canDelete: boolean;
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
  sku: string;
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
}

function createInitialItemForm(
  item: StockListItemRow | null,
  defaultCategory: string,
): ItemFormState {
  if (!item) {
    return {
      name: "",
      sku: "",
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
    };
  }
  return {
    name: item.name,
    sku: item.sku,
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
  };
}

export function StockListsView({
  items,
  categories,
  brands,
  segments = [],
  initialTab,
}: {
  items: StockListItemRow[];
  categories: StockListLookupRow[];
  brands: StockListLookupRow[];
  units?: StockListLookupRow[];
  segments?: DeploymentSegmentRecord[];
  initialTab?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const resolvedTab: TabKey =
    initialTab && VALID_TABS.has(initialTab as TabKey)
      ? (initialTab as TabKey)
      : "items";
  const [activeTab, setActiveTab] = useState<TabKey>(resolvedTab);

  // Items tab state
  const [itemQuery, setItemQuery] = useState("");
  const [itemCategoryFilter, setItemCategoryFilter] = useState("ALL");
  const [itemSortField, setItemSortField] = useState<
    "name" | "price" | "cost" | "stock" | null
  >(null);
  const [itemSortDir, setItemSortDir] = useState<SortDirection>("asc");
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockListItemRow | null>(null);
  const [deletingItem, setDeletingItem] = useState<StockListItemRow | null>(
    null,
  );
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [inlineEdit, setInlineEdit] = useState<{
    itemId: string;
    field: "unitPrice" | "saleCost";
  } | null>(null);
  const [inlineValue, setInlineValue] = useState("");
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

  // Filter & sort items
  const filteredItems = items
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
        item.sku.toLowerCase().includes(q) ||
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
      sku: itemForm.sku || null,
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

  function startInlineEdit(
    item: StockListItemRow,
    field: "unitPrice" | "saleCost",
  ) {
    setInlineEdit({ itemId: item.id, field });
    setInlineValue(
      (field === "unitPrice" ? item.unitPrice : item.saleCost) ?? "",
    );
  }

  function cancelInlineEdit() {
    setInlineEdit(null);
    setInlineValue("");
  }

  function saveInlineEdit(
    item: StockListItemRow,
    field: "unitPrice" | "saleCost",
  ) {
    const parsed = normalizePriceDraft(inlineValue);
    if (!parsed.valid) {
      toast.error(
        `${field === "unitPrice" ? "Price" : "Cost"} must be a valid amount (e.g. 199.00)`,
      );
      return;
    }
    const existingVal = field === "unitPrice" ? item.unitPrice : item.saleCost;
    const current = normalizePriceDraft(existingVal).normalized;
    if (current === parsed.normalized) {
      cancelInlineEdit();
      return;
    }

    startTransition(async () => {
      const res = await updateCatalogPricesAction({
        items: [
          {
            id: item.id,
            ...(field === "unitPrice"
              ? { unitPrice: parsed.normalized }
              : { saleCost: parsed.normalized }),
          },
        ],
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Updated ${field === "unitPrice" ? "Price" : "Cost"} for ${item.name}`,
      );
      cancelInlineEdit();
      refreshAll();
    });
  }

  function renderMoneyCell(
    item: StockListItemRow,
    field: "unitPrice" | "saleCost",
    displayValue: string | null,
    canInlineEdit = true,
  ) {
    const isEditing =
      inlineEdit?.itemId === item.id && inlineEdit.field === field;
    const label = field === "unitPrice" ? "Price" : "Cost";

    if (isEditing) {
      return (
        <div className="inline-flex items-center justify-start gap-1">
          <div className="relative">
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
              $
            </span>
            <Input
              type="number"
              step="0.01"
              min="0"
              autoFocus
              aria-label={`${label} for ${item.name}`}
              value={inlineValue}
              onChange={(e) => setInlineValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveInlineEdit(item, field);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  cancelInlineEdit();
                }
              }}
              className="h-7 w-22 pl-5 pr-1.5 text-left font-mono text-xs"
            />
          </div>
          <button
            type="button"
            aria-label={`Save ${label.toLowerCase()} for ${item.name}`}
            disabled={pending}
            onClick={() => saveInlineEdit(item, field)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Cancel ${label.toLowerCase()} edit for ${item.name}`}
            disabled={pending}
            onClick={cancelInlineEdit}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    }

    if (!canInlineEdit) {
      return <span className="text-slate-400">—</span>;
    }

    return (
      <button
        type="button"
        onClick={() => startInlineEdit(item, field)}
        title={`Click to edit ${label}`}
        className="group/price inline-flex items-center justify-start gap-1 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-slate-100"
      >
        <span>{displayValue ? formatCurrency(displayValue) : "—"}</span>
        <Pencil className="h-3 w-3 text-slate-400 opacity-0 transition-opacity group-hover/price:opacity-100 group-hover/row:opacity-75" />
      </button>
    );
  }

  const selectedItemSet = new Set(selectedItemIds);
  const selectedProducts = items.filter((item) => selectedItemSet.has(item.id));
  const filteredItemIds = filteredItems.map((item) => item.id);
  const allFilteredSelected =
    filteredItemIds.length > 0 &&
    filteredItemIds.every((id) => selectedItemSet.has(id));
  const someFilteredSelected =
    filteredItemIds.some((id) => selectedItemSet.has(id)) &&
    !allFilteredSelected;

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
    <div className="space-y-4">
      <PageHeader
        title="Product"
        actions={
          <Link
            href="/inventory/stock-in"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
            )}
          >
            <PackagePlus className="h-3.5 w-3.5" />
            Go to Stock In
          </Link>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as TabKey)}
        className="space-y-3"
      >
        <TabsList className="flex-wrap">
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
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 rounded-lg px-3 text-xs font-medium shadow-xs"
                    onClick={openNewItemDialog}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Item
                  </Button>

                  <div className={filterTabTrackClassName}>
                    <button
                      type="button"
                      className={filterTabClassName(
                        itemCategoryFilter === "ALL",
                      )}
                      onClick={() => setItemCategoryFilter("ALL")}
                    >
                      All
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={filterTabClassName(
                          itemCategoryFilter === cat.code,
                        )}
                        onClick={() => setItemCategoryFilter(cat.code)}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={itemQuery}
                    onChange={(e) => setItemQuery(e.target.value)}
                    placeholder="Search item, SKU, model..."
                    className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                  />
                </div>
              </>
            }
          >
            {filteredItems.length === 0 ? (
              <EmptyState icon={Package} title="No matching items" />
            ) : (
              <>
                {selectedProducts.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-200/70 bg-sky-50/75 px-5 py-2.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-full bg-sky-600 px-2.5 py-0.5 font-mono font-semibold text-white">
                        {selectedProducts.length}
                      </span>
                      <span className="font-medium text-slate-700">
                        selected
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedItemIds([])}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-500 hover:bg-white hover:text-slate-800"
                      >
                        <X className="h-3 w-3" />
                        Clear
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 px-3 text-xs"
                        disabled={pending}
                        onClick={openBulkPriceDialog}
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Edit Price & Cost
                      </Button>
                    </div>
                  </div>
                ) : null}

                <Table compact className={gridTableDenseClassName}>
                  <TableHeader>
                    <TableRow className="h-8.5 bg-transparent">
                      <TableHead className="w-[4%] text-center">
                        <input
                          type="checkbox"
                          aria-label="Select all visible products"
                          checked={allFilteredSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = someFilteredSelected;
                          }}
                          onChange={toggleSelectAllFiltered}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                        />
                      </TableHead>
                      <SortableTableHead
                        label="Item / Model"
                        active={itemSortField === "name"}
                        direction={itemSortDir}
                        onSort={() => toggleItemSort("name")}
                        className="w-[19%]"
                      />
                      <TableHead className="w-[16%]">Category</TableHead>
                      <TableHead className="w-[9%]">Specs</TableHead>
                      <SortableTableHead
                        label="Price"
                        active={itemSortField === "price"}
                        direction={itemSortDir}
                        onSort={() => toggleItemSort("price")}
                        className="w-[10%]"
                      />
                      <SortableTableHead
                        label="Cost"
                        active={itemSortField === "cost"}
                        direction={itemSortDir}
                        onSort={() => toggleItemSort("cost")}
                        className="w-[10%]"
                      />
                      <TableHead
                        className="w-[10%] whitespace-nowrap"
                        title="Profit / Loss (Cost - Price)"
                      >
                        P/L
                      </TableHead>
                      <SortableTableHead
                        label="Stock"
                        active={itemSortField === "stock"}
                        direction={itemSortDir}
                        onSort={() => toggleItemSort("stock")}
                        className="w-[8%]"
                      />
                      <TableHead className="w-[14%] text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredItems.map((item) => {
                      const specTags = getItemSpecTags(item);
                      const modelBrand =
                        [item.model, item.brand].filter(Boolean).join(" · ") ||
                        item.sku;
                      const checked = selectedItemSet.has(item.id);
                      const hasDeployed = item.deployedQuantity > 0;
                      const displayedCost = item.saleCost;
                      const unitProfitLoss =
                        hasDeployed && item.deployedProfitLoss !== null
                          ? item.deployedProfitLoss
                          : computeProfitLoss(item.unitPrice, displayedCost);
                      return (
                        <TableRow
                          key={item.id}
                          data-state={checked ? "selected" : undefined}
                          className="text-xs"
                        >
                          <TableCell className="text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select ${item.name}`}
                              checked={checked}
                              onChange={() => toggleItemSelection(item.id)}
                              className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                            />
                          </TableCell>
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
                            {renderMoneyCell(
                              item,
                              "unitPrice",
                              item.unitPrice,
                              true,
                            )}
                          </TableCell>
                          <TableCell
                            className="font-mono font-medium tabular-nums text-slate-900"
                            title="Click to edit Cost (Sale)"
                          >
                            {renderMoneyCell(
                              item,
                              "saleCost",
                              displayedCost,
                              true,
                            )}
                          </TableCell>
                          <TableCell>
                            <ProfitLossPill diff={unitProfitLoss} />
                          </TableCell>
                          <TableCell className="font-mono tabular-nums text-slate-700">
                            {item.hqQuantity}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                className={rowActionClassName}
                                disabled={pending}
                                onClick={() => openEditItemDialog(item)}
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              <DropdownMenu>
                                <DropdownMenuTrigger
                                  aria-label={`More actions for ${item.name}`}
                                  className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="w-44"
                                >
                                  <DropdownMenuItem
                                    onClick={() =>
                                      startInlineEdit(item, "unitPrice")
                                    }
                                    className="text-xs"
                                  >
                                    <DollarSign className="h-3.5 w-3.5" />
                                    Edit Price (Get In)
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      startInlineEdit(item, "saleCost")
                                    }
                                    className="text-xs"
                                  >
                                    <DollarSign className="h-3.5 w-3.5" />
                                    Edit Cost (Sale)
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() => setDeletingItem(item)}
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
              <Table className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <TableHead className="w-[17%]">Segment</TableHead>
                    <TableHead className="w-[11%]">Type</TableHead>
                    <TableHead className="w-[20%]">Delivery Note Title</TableHead>
                    <TableHead className="w-[22%]">Components</TableHead>
                    <TableHead className="w-[11%]">Price</TableHead>
                    <TableHead className="w-[9%]">Status</TableHead>
                    <TableHead className="w-[10%] text-right">Action</TableHead>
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
                            onClick={() => setDeletingSegment(seg)}
                            className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-rose-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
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
            )}
          </TableSection>
        </TabsContent>
      </Tabs>

      {/* Item Add / Edit Dialog */}
      <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {editingItem ? `Edit Item · ${editingItem.sku}` : "New Item"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveItem} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Item Name</Label>
                <Input
                  required
                  value={itemForm.name}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, name: e.target.value }))
                  }
                  placeholder="Mini_PC"
                  className="h-9 text-sm"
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
                <Label className="text-xs">Price (Get In $)</Label>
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
                <Label className="text-xs">Cost (Sale $)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={itemForm.saleCost}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, saleCost: e.target.value }))
                  }
                  placeholder="Empty until deployed"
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

            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              {editingItem ? "Save Changes" : "Add Item"}
            </Button>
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
            [item.model, item.brand].filter(Boolean).join(" · ") || item.sku,
          unitPrice: item.unitPrice,
          saleCost: item.saleCost,
          isDeployed: item.deployedQuantity > 0,
        }))}
        onSaved={() => {
          setBulkPriceDialogOpen(false);
          setSelectedItemIds([]);
          refreshAll();
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingItem)}
        title="Delete Item"
        targetName={deletingItem?.name ?? ""}
        targetCode={deletingItem?.sku ?? ""}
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
          sku: item.sku,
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
