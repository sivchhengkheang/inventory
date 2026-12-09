"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MapPin,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Ruler,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  PageHeader,
  TableSection,
  filterPillClassName,
  rowActionClassName,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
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
import { cn, formatCurrency } from "@/lib/utils";
import {
  createCatalogItemAction,
  deleteCatalogItemAction,
  updateCatalogItemAction,
} from "@/modules/catalog/catalog.actions";
import { createLookupOptionAction } from "@/modules/inventory/inventory.actions";
import {
  createLocationAction,
  deleteLocationAction,
  deleteLookupAction,
  updateLocationAction,
  updateLookupAction,
} from "@/modules/settings/settings.actions";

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
  model: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  os: string | null;
  specs: string | null;
  serialPrefix: string | null;
  hqQuantity: number;
  hasSerialUnits: boolean;
  canDelete: boolean;
}

export interface StockListLookupRow {
  id: string;
  kind: "CATEGORY" | "BRAND" | "UNIT";
  code: string;
  label: string;
  usedCount: number;
  isCore: boolean;
  canDelete: boolean;
}

export interface StockListLocationRow {
  id: string;
  code: string;
  name: string;
  type: string;
  isSystem: boolean;
  school?: { name: string } | null;
  mapUrl: string | null;
  stockQuantity: number;
  canDelete: boolean;
}

type TabKey = "items" | "categories" | "brands" | "units" | "locations";

const VALID_TABS = new Set<TabKey>([
  "items",
  "categories",
  "brands",
  "units",
  "locations",
]);

const LOCATION_TYPE_OPTIONS = [
  { value: "HQ_STOCK", label: "HQ Stock" },
  { value: "SCHOOL_LAB", label: "School Lab" },
  { value: "SCHOOL_SPARES", label: "School Spares" },
  { value: "STAGING", label: "Staging" },
  { value: "REPAIR_BENCH", label: "Repair Bench" },
  { value: "REFURBISHED", label: "Refurbished" },
  { value: "TRANSIT", label: "In Transit" },
  { value: "ALLOCATED", label: "Partner / External" },
  { value: "SCRAP", label: "Broken / Scrap" },
];

const TRACKING_OPTIONS = [
  { value: "SERIALIZED", label: "With S/N" },
  { value: "BULK", label: "Bulk Qty" },
];

function summarizeItemSpecs(item: StockListItemRow): string {
  if (item.category === "MINI_PC") {
    const parts = [item.cpu, item.ram, item.storage].filter(Boolean);
    return parts.join(" / ") || item.specs || "—";
  }
  return item.specs || "—";
}

interface ItemFormState {
  name: string;
  sku: string;
  categoryCode: string;
  trackingMode: string;
  brand: string;
  model: string;
  unitPrice: string;
  unitCost: string;
  uom: string;
  minStockLevel: string;
  cpu: string;
  ram: string;
  storage: string;
  os: string;
  specs: string;
  serialPrefix: string;
}

function createInitialItemForm(
  item: StockListItemRow | null,
  defaultCategory: string,
  defaultUnit: string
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
      unitCost: "",
      uom: defaultUnit,
      minStockLevel: "5",
      cpu: "",
      ram: "",
      storage: "",
      os: "",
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
    unitCost: item.unitCost ?? "",
    uom: item.uom || defaultUnit,
    minStockLevel: String(item.minStockLevel ?? 5),
    cpu: item.cpu ?? "",
    ram: item.ram ?? "",
    storage: item.storage ?? "",
    os: item.os ?? "",
    specs: item.specs ?? "",
    serialPrefix: item.serialPrefix ?? "",
  };
}

/** Shared destructive confirmation modal for removing an item or location. */
function ConfirmDeleteDialog({
  open,
  title,
  targetName,
  targetCode,
  warning,
  confirmLabel,
  pending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  targetName: string;
  targetCode: string;
  warning?: string;
  confirmLabel: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm">{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-xs text-slate-600">
          <p>
            Remove{" "}
            <strong className="font-semibold text-slate-900">
              {targetName}
            </strong>{" "}
            (<span className="font-mono">{targetCode}</span>)?
          </p>
          {warning ? (
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/80 px-3 py-2.5 text-rose-700">
              {warning}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={onConfirm}
              disabled={pending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shared lookup table panel for Categories, Brands, and Units. */
function LookupTabPanel({
  kind,
  singularLabel,
  placeholder,
  rows,
  showCode,
  onMutated,
}: {
  kind: "CATEGORY" | "BRAND" | "UNIT";
  singularLabel: string;
  placeholder: string;
  rows: StockListLookupRow[];
  showCode?: boolean;
  onMutated: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  const filteredRows = rows.filter((row) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      row.label.toLowerCase().includes(q) ||
      row.code.toLowerCase().includes(q)
    );
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      toast.error(`Please enter a ${singularLabel.toLowerCase()} name`);
      return;
    }
    startTransition(async () => {
      const res = await createLookupOptionAction({ kind, label: trimmed });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} "${res.data.label}" added`);
      setNewLabel("");
      setAddOpen(false);
      onMutated();
    });
  }

  function handleSaveEdit(id: string) {
    const trimmed = editingLabel.trim();
    if (!trimmed) {
      toast.error(`Please enter a ${singularLabel.toLowerCase()} name`);
      return;
    }
    startTransition(async () => {
      const res = await updateLookupAction({ id, label: trimmed });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} updated`);
      setEditingId(null);
      setEditingLabel("");
      onMutated();
    });
  }

  function handleDelete(row: StockListLookupRow) {
    startTransition(async () => {
      const res = await deleteLookupAction({ id: row.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} "${row.label}" removed`);
      onMutated();
    });
  }

  return (
    <>
      <TableSection
        commandBar={
          <>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-[13px]"
              onClick={() => {
                setNewLabel("");
                setAddOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New {singularLabel}
            </Button>

            <div className="relative min-w-[180px] flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${singularLabel.toLowerCase()}...`}
                className="h-9 pl-8 text-xs"
              />
            </div>

            <span className="ml-auto text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filteredRows.length}
              </strong>{" "}
              total
            </span>
          </>
        }
      >
        {filteredRows.length === 0 ? (
          <EmptyState
            icon={Tag}
            title={`No ${singularLabel.toLowerCase()} options found`}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Name</TableHead>
                {showCode ? <TableHead>Code</TableHead> : null}
                <TableHead className="text-right">Used By Items</TableHead>
                <TableHead className="w-36 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row, idx) => {
              const isEditing = editingId === row.id;
              return (
                <TableRow key={row.id} className="h-11 text-xs">
                  <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="font-medium text-slate-900">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          autoFocus
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSaveEdit(row.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          className="h-8 max-w-[220px] text-xs"
                        />
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="outline"
                          disabled={pending || !editingLabel.trim()}
                          onClick={() => handleSaveEdit(row.id)}
                          aria-label="Save name"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel edit"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span>{row.label}</span>
                        {row.isCore ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                            Core
                          </span>
                        ) : null}
                      </div>
                    )}
                  </TableCell>
                  {showCode ? (
                    <TableCell>
                      <CodePill>{row.code}</CodePill>
                    </TableCell>
                  ) : null}
                  <TableCell className="text-right font-mono tabular-nums text-slate-600">
                    {row.usedCount}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        className={rowActionClassName}
                        disabled={pending}
                        onClick={() => {
                          setEditingId(row.id);
                          setEditingLabel(row.label);
                        }}
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        className={cn(
                          "h-8 w-8 rounded-full",
                          row.canDelete
                            ? "text-slate-400 hover:bg-red-50 hover:text-red-600"
                            : "text-slate-300 hover:bg-slate-100 hover:text-slate-500"
                        )}
                        disabled={pending}
                        onClick={() => handleDelete(row)}
                        aria-label={`Delete ${row.label}`}
                        title={
                          row.isCore
                            ? "Core category"
                            : row.usedCount > 0
                              ? `Used by ${row.usedCount} item(s)`
                              : `Delete ${row.label}`
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            </TableBody>
          </Table>
        )}
      </TableSection>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">New {singularLabel}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">{singularLabel} Name</Label>
              <Input
                autoFocus
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={placeholder}
                className="h-9 text-sm"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Add {singularLabel}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Unified Settings page to customize Items, Specs, Prices, Categories, Brands, Units, and Locations. */
export function StockListsView({
  items,
  categories,
  brands,
  units,
  locations,
  initialTab,
}: {
  items: StockListItemRow[];
  categories: StockListLookupRow[];
  brands: StockListLookupRow[];
  units: StockListLookupRow[];
  locations: StockListLocationRow[];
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
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [showItemExtras, setShowItemExtras] = useState(false);
  const [editingItem, setEditingItem] = useState<StockListItemRow | null>(null);
  const [deletingItem, setDeletingItem] = useState<StockListItemRow | null>(null);
  const [itemForm, setItemForm] = useState<ItemFormState>(() =>
    createInitialItemForm(
      null,
      categories[0]?.code ?? "MINI_PC",
      units[0]?.code ?? "pcs"
    )
  );

  // Locations tab state
  const [locDialogOpen, setLocDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] =
    useState<StockListLocationRow | null>(null);
  const [deletingLocation, setDeletingLocation] =
    useState<StockListLocationRow | null>(null);
  const [locCode, setLocCode] = useState("");
  const [locName, setLocName] = useState("");
  const [locType, setLocType] = useState("HQ_STOCK");
  const [locMapUrl, setLocMapUrl] = useState("");

  function refreshAll() {
    router.refresh();
  }

  // Filter items
  const filteredItems = items.filter((item) => {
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

  const unitSelectOptions = (() => {
    const list: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    for (const u of units) {
      if (!seen.has(u.code)) {
        seen.add(u.code);
        list.push({ value: u.code, label: u.label });
      }
    }
    if (itemForm.uom && !seen.has(itemForm.uom)) {
      list.push({ value: itemForm.uom, label: itemForm.uom });
    }
    return list;
  })();

  function openNewItemDialog() {
    setEditingItem(null);
    setShowItemExtras(false);
    setItemForm(
      createInitialItemForm(
        null,
        categories[0]?.code ?? "MINI_PC",
        units[0]?.code ?? "pcs"
      )
    );
    setItemDialogOpen(true);
  }

  function openEditItemDialog(item: StockListItemRow) {
    setEditingItem(item);
    setShowItemExtras(false);
    const matchingCat = categories.find(
      (c) =>
        c.code === item.category ||
        (item.categoryLabel &&
          c.label.toLowerCase() === item.categoryLabel.toLowerCase())
    );
    const form = createInitialItemForm(
      item,
      categories[0]?.code ?? "MINI_PC",
      units[0]?.code ?? "pcs"
    );
    if (matchingCat) {
      form.categoryCode = matchingCat.code;
    }
    setItemForm(form);
    setItemDialogOpen(true);
  }

  function handleSaveItem(e: FormEvent) {
    e.preventDefault();
    const selectedCat = categories.find((c) => c.code === itemForm.categoryCode);
    const payload = {
      ...(editingItem ? { id: editingItem.id } : {}),
      sku: itemForm.sku || null,
      name: itemForm.name,
      category: itemForm.categoryCode,
      categoryLabel: selectedCat?.label ?? formatCategoryLabel(itemForm.categoryCode),
      trackingMode: itemForm.trackingMode,
      brand: itemForm.brand || null,
      model: itemForm.model || null,
      unitPrice: itemForm.unitPrice || null,
      unitCost: itemForm.unitCost || null,
      uom: itemForm.uom || "pcs",
      minStockLevel: Number(itemForm.minStockLevel) || 0,
      cpu: itemForm.categoryCode === "MINI_PC" ? itemForm.cpu || null : null,
      ram: itemForm.categoryCode === "MINI_PC" ? itemForm.ram || null : null,
      storage:
        itemForm.categoryCode === "MINI_PC" ? itemForm.storage || null : null,
      os: itemForm.categoryCode === "MINI_PC" ? itemForm.os || null : null,
      specs:
        itemForm.categoryCode === "MINI_PC" ? null : itemForm.specs || null,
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
      refreshAll();
    });
  }

  function openNewLocationDialog() {
    setEditingLocation(null);
    setLocCode("");
    setLocName("");
    setLocType("HQ_STOCK");
    setLocMapUrl("");
    setLocDialogOpen(true);
  }

  function openEditLocationDialog(loc: StockListLocationRow) {
    setEditingLocation(loc);
    setLocCode(loc.code);
    setLocName(loc.name);
    setLocType(loc.type);
    setLocMapUrl(loc.mapUrl ?? "");
    setLocDialogOpen(true);
  }

  function handleSaveLocation(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = editingLocation
        ? await updateLocationAction({
            id: editingLocation.id,
            code: editingLocation.isSystem ? undefined : locCode,
            name: locName,
            type: editingLocation.isSystem ? undefined : locType,
            mapUrl: locMapUrl || null,
          })
        : await createLocationAction({
            code: locCode,
            name: locName,
            type: locType,
            mapUrl: locMapUrl || null,
          });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editingLocation ? "Location updated" : "Location added");
      setLocDialogOpen(false);
      refreshAll();
    });
  }

  function confirmDeleteLocation() {
    if (!deletingLocation) return;
    const target = deletingLocation;
    startTransition(async () => {
      const res = await deleteLocationAction({
        id: target.id,
        force: target.isSystem || !target.canDelete,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Location "${target.name}" removed`);
      setDeletingLocation(null);
      refreshAll();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Items & Locations"
        subtitle="Manage items, prices, specs, categories, brands, units, and locations"
        actions={
          <Link
            href="/inventory/stock-in"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-9 gap-1.5 text-xs"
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
            Items ({items.length})
          </TabsTrigger>
          <TabsTrigger value="categories">
            <Tag className="h-3.5 w-3.5" />
            Categories ({categories.length})
          </TabsTrigger>
          <TabsTrigger value="brands">
            Brands ({brands.length})
          </TabsTrigger>
          <TabsTrigger value="units">
            <Ruler className="h-3.5 w-3.5" />
            Units ({units.length})
          </TabsTrigger>
          <TabsTrigger value="locations">
            <MapPin className="h-3.5 w-3.5" />
            Locations ({locations.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Items & Specs / Prices */}
        <TabsContent value="items" className="space-y-3">
          <TableSection
            commandBar={
              <>
                <Button
                  type="button"
                  size="sm"
                  className="h-9 px-4 text-[13px]"
                  onClick={openNewItemDialog}
                >
                  <Plus className="h-4 w-4" />
                  New Item
                </Button>

                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={itemQuery}
                    onChange={(e) => setItemQuery(e.target.value)}
                    placeholder="Search item, SKU, model..."
                    className="h-9 pl-8 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className={filterPillClassName(itemCategoryFilter === "ALL")}
                    onClick={() => setItemCategoryFilter("ALL")}
                  >
                    All ({items.length})
                  </button>
                  {categories.map((cat) => {
                    const count = items.filter(
                      (i) =>
                        i.category === cat.code ||
                        (i.categoryLabel &&
                          i.categoryLabel.toLowerCase() ===
                            cat.label.toLowerCase())
                    ).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className={filterPillClassName(
                          itemCategoryFilter === cat.code
                        )}
                        onClick={() => setItemCategoryFilter(cat.code)}
                      >
                        {cat.label} ({count})
                      </button>
                    );
                  })}
                </div>
              </>
            }
          >
            {filteredItems.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No matching items"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="h-9 text-xs">
                    <TableHead className="w-10 text-center">No.</TableHead>
                    <TableHead>Item / Model</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Specs</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">In HQ</TableHead>
                    <TableHead className="w-28 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredItems.map((item, idx) => (
                    <TableRow key={item.id} className="h-11 text-xs">
                      <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {[item.model, item.brand].filter(Boolean).join(" · ") ||
                            item.sku}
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
                      <TableCell className="max-w-[240px] truncate font-mono text-slate-700">
                        {summarizeItemSpecs(item)}
                      </TableCell>
                      <TableCell className="font-mono text-slate-600">
                        {item.uom}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums text-slate-900">
                        {item.unitPrice ? formatCurrency(item.unitPrice) : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-slate-700">
                        {item.hqQuantity}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className={rowActionClassName}
                            disabled={pending}
                            onClick={() => openEditItemDialog(item)}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            className="h-8 w-8 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"
                            disabled={pending}
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Delete ${item.name}`}
                            title={`Delete ${item.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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
            showCode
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

        {/* Tab 4: Units */}
        <TabsContent value="units">
          <LookupTabPanel
            kind="UNIT"
            singularLabel="Unit"
            placeholder="e.g. pcs, set, box, pack..."
            rows={units}
            showCode
            onMutated={refreshAll}
          />
        </TabsContent>

        {/* Tab 5: Locations */}
        <TabsContent value="locations">
          <TableSection
            commandBar={
              <>
                <Button
                  type="button"
                  size="sm"
                  className="h-9 px-4 text-[13px]"
                  onClick={openNewLocationDialog}
                >
                  <Plus className="h-4 w-4" />
                  New Location
                </Button>
                <span className="text-[13px] text-slate-500">
                  <strong className="font-mono font-medium text-slate-700">
                    {locations.length}
                  </strong>{" "}
                  locations
                </span>
              </>
            }
          >
            <Table>
              <TableHeader>
                <TableRow className="h-9 text-xs">
                  <TableHead className="w-12 text-center">No.</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Google Map</TableHead>
                  <TableHead>Scope</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead className="w-28 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locations.map((loc, idx) => (
                  <TableRow key={loc.id} className="h-11 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <CodePill>{loc.code}</CodePill>
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {loc.name}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={loc.type} />
                    </TableCell>
                    <TableCell>
                      {loc.mapUrl ? (
                        <a
                          href={loc.mapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="clay-pill inline-flex h-7 items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100/80"
                        >
                          <MapPin className="h-3 w-3" />
                          Open Map
                          <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEditLocationDialog(loc)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-slate-200 px-2.5 text-[11px] text-slate-400 hover:border-sky-300 hover:text-sky-700"
                        >
                          <Plus className="h-3 w-3" />
                          Add Map URL
                        </button>
                      )}
                    </TableCell>
                    <TableCell className="text-slate-500">
                      {loc.isSystem ? "System" : "Custom"}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-slate-700">
                      {loc.stockQuantity}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          className={rowActionClassName}
                          disabled={pending}
                          onClick={() => openEditLocationDialog(loc)}
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          className="h-8 w-8 rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600"
                          disabled={pending}
                          onClick={() => setDeletingLocation(loc)}
                          aria-label={`Delete ${loc.name}`}
                          title={`Delete ${loc.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableSection>
        </TabsContent>
      </Tabs>

      {/* Item Add / Edit Dialog */}
      <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
        <DialogContent className="max-w-xl">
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
                  placeholder="KOOMPI Mini Station PC"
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
                      trackingMode:
                        editingItem?.hasSerialUnits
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

            <div className="grid gap-3 sm:grid-cols-3">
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
                <Label className="text-xs">Price ($)</Label>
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

            {itemForm.categoryCode === "MINI_PC" ? (
              <div className="grid gap-2.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">CPU</Label>
                  <Input
                    value={itemForm.cpu}
                    onChange={(e) =>
                      setItemForm((f) => ({ ...f, cpu: e.target.value }))
                    }
                    placeholder="Intel N150"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">RAM</Label>
                  <Input
                    value={itemForm.ram}
                    onChange={(e) =>
                      setItemForm((f) => ({ ...f, ram: e.target.value }))
                    }
                    placeholder="16GB DDR4"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Storage</Label>
                  <Input
                    value={itemForm.storage}
                    onChange={(e) =>
                      setItemForm((f) => ({ ...f, storage: e.target.value }))
                    }
                    placeholder="256GB NVMe"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">
                  {itemForm.categoryCode === "MONITOR"
                    ? "Display Specs"
                    : "Specs"}
                </Label>
                <Input
                  value={itemForm.specs}
                  onChange={(e) =>
                    setItemForm((f) => ({ ...f, specs: e.target.value }))
                  }
                  placeholder={
                    itemForm.categoryCode === "MONITOR"
                      ? 'e.g. 24-inch 1920x1080 IPS 70Hz (HDMI + VGA)'
                      : "e.g. USB Wired 104-key, 1.5m cable"
                  }
                  className="h-9 text-xs"
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Unit</Label>
                <StyledSelect
                  value={itemForm.uom}
                  onValueChange={(val) =>
                    setItemForm((f) => ({ ...f, uom: val }))
                  }
                  options={unitSelectOptions}
                />
              </div>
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
              ) : (
                <div className="space-y-1">
                  <Label className="text-xs">Min Stock</Label>
                  <Input
                    type="number"
                    min={0}
                    value={itemForm.minStockLevel}
                    onChange={(e) =>
                      setItemForm((f) => ({
                        ...f,
                        minStockLevel: e.target.value,
                      }))
                    }
                    className="h-9 font-mono text-xs"
                  />
                </div>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowItemExtras((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800"
              >
                {showItemExtras ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                More Details (OS, Cost, Min Stock)
              </button>

              {showItemExtras ? (
                <div className="mt-2 grid gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-3">
                  {itemForm.categoryCode === "MINI_PC" ? (
                    <div className="space-y-1">
                      <Label className="text-xs">OS</Label>
                      <Input
                        value={itemForm.os}
                        onChange={(e) =>
                          setItemForm((f) => ({ ...f, os: e.target.value }))
                        }
                        placeholder="KOOMPI OS"
                        className="h-9 bg-white text-xs"
                      />
                    </div>
                  ) : null}
                  <div className="space-y-1">
                    <Label className="text-xs">Cost ($)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={itemForm.unitCost}
                      onChange={(e) =>
                        setItemForm((f) => ({ ...f, unitCost: e.target.value }))
                      }
                      placeholder="0.00"
                      className="h-9 bg-white font-mono text-xs"
                    />
                  </div>
                  {itemForm.trackingMode === "SERIALIZED" ? (
                    <div className="space-y-1">
                      <Label className="text-xs">Min Stock</Label>
                      <Input
                        type="number"
                        min={0}
                        value={itemForm.minStockLevel}
                        onChange={(e) =>
                          setItemForm((f) => ({
                            ...f,
                            minStockLevel: e.target.value,
                          }))
                        }
                        className="h-9 bg-white font-mono text-xs"
                      />
                    </div>
                  ) : null}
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

      {/* Location Add / Edit Dialog */}
      <Dialog open={locDialogOpen} onOpenChange={setLocDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              {editingLocation ? "Edit Location" : "New Location"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveLocation} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Code</Label>
              <Input
                required
                disabled={Boolean(editingLocation?.isSystem)}
                value={locCode}
                onChange={(e) => setLocCode(e.target.value)}
                placeholder="HQ-SHELF-A"
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Name</Label>
              <Input
                required
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                placeholder="HQ Shelf A"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Type</Label>
              <StyledSelect
                value={locType}
                disabled={Boolean(editingLocation?.isSystem)}
                onValueChange={setLocType}
                options={LOCATION_TYPE_OPTIONS}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="location-map-url" className="text-xs">
                Google Maps URL (Optional)
              </Label>
              <Input
                id="location-map-url"
                type="url"
                value={locMapUrl}
                onChange={(e) => setLocMapUrl(e.target.value)}
                placeholder="https://maps.google.com/?q=..."
                className="h-9 text-xs"
              />
              <p className="text-[11px] text-slate-400">
                Paste the Google Maps link so staff can open the school or office location in 1 click.
              </p>
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              {editingLocation ? "Save Location" : "Add Location"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={Boolean(deletingItem)}
        title="Delete Item"
        targetName={deletingItem?.name ?? ""}
        targetCode={deletingItem?.sku ?? ""}
        warning={
          deletingItem && !deletingItem.canDelete
            ? `This item has stock (${deletingItem.hqQuantity} in HQ) or unit/movement history. Deleting it will permanently remove its stock units and movement history too.`
            : undefined
        }
        confirmLabel="Delete Item"
        pending={pending}
        onClose={() => setDeletingItem(null)}
        onConfirm={confirmDeleteItem}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingLocation)}
        title="Delete Location"
        targetName={deletingLocation?.name ?? ""}
        targetCode={deletingLocation?.code ?? ""}
        warning={
          deletingLocation &&
          (deletingLocation.isSystem || !deletingLocation.canDelete)
            ? `This is a default location or has stock (${deletingLocation.stockQuantity} in stock) or lab/history links. Deleting it removes the location and clears its links.`
            : undefined
        }
        confirmLabel="Delete Location"
        pending={pending}
        onClose={() => setDeletingLocation(null)}
        onConfirm={confirmDeleteLocation}
      />
    </div>
  );
}
