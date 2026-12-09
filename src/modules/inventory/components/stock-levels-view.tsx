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
  ExternalLink,
  Keyboard,
  Monitor,
  Package,
  Plus,
  RectangleHorizontal,
  Send,
  SlidersHorizontal,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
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
import { ITEM_CATEGORY_META } from "@/lib/categories";
import { cn, formatCurrency } from "@/lib/utils";
import {
  adjustBulkStockAction,
  batchUpdateUnitsAction,
} from "@/modules/inventory/inventory.actions";

interface SerialUnitSummary {
  id: string;
  serialNumber: string;
  assetTag: string | null;
  barcode: string | null;
  model: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  os: string | null;
  unitPrice: string | null;
  allocationType: string | null;
  recipientName: string | null;
  recipientPhone: string | null;
  deploymentNo: string | null;
  remark: string | null;
  returnedAt: Date | string | null;
  status: string;
  warrantyEnd: Date | string | null;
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
};

const BATCH_STATUS_OPTIONS = [
  { value: "", label: "Keep current status" },
  { value: "IN_STOCK", label: "In Stock" },
  { value: "STAGED", label: "Staged" },
  { value: "DEPLOYED", label: "Deployed" },
  { value: "IN_REPAIR", label: "In Repair" },
  { value: "QC_TESTING", label: "QC Testing" },
  { value: "REFURBISHED", label: "Refurbished" },
  { value: "SCRAPPED_RMA", label: "Broken" },
];

function formatUnitSpecs(item: StockItemRow, unit: SerialUnitSummary): string {
  if (item.category === "MONITOR") {
    return item.specs ?? "—";
  }
  return (
    [unit.cpu, unit.ram, unit.storage].filter(Boolean).join(" / ") ||
    item.specs ||
    "—"
  );
}

function formatUnitLocation(unit: SerialUnitSummary): string {
  if (unit.recipientName && unit.schoolName) {
    return `${unit.schoolName} · ${unit.locationName}`;
  }
  if (unit.recipientName) {
    return unit.recipientName;
  }
  if (unit.schoolName) {
    return `${unit.schoolName} · ${unit.locationName}`;
  }
  return unit.locationName;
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
  batchLocations?: Array<{ id: string; code: string; name: string; type: string }>;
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

  // Bulk selection & batch update state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState("");
  const [batchLocationId, setBatchLocationId] = useState("");

  // Unit Details modal
  const [detailEntry, setDetailEntry] = useState<{
    item: StockItemRow;
    unit: SerialUnitSummary;
  } | null>(null);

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
    new Set(items.map((i) => i.category))
  ).filter((c) => !ITEM_CATEGORY_META.some((m) => m.value === c));

  const presentCategories = [
    ...ITEM_CATEGORY_META.filter(
      (c) =>
        c.value in categoryTotals || items.some((i) => i.category === c.value)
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

  function getCategoryCount(categoryValue: string): number {
    return items
      .filter(
        (i) => categoryValue === "ALL" || i.category === categoryValue
      )
      .reduce((sum, i) => {
        if (i.trackingMode === "SERIALIZED") {
          return (
            sum +
            i.components.filter((u) => matchesStatus(u.status, statusFilter))
              .length
          );
        }
        if (statusFilter === "IN_STOCK") return sum + i.hqQuantity;
        if (statusFilter === "DEPLOYED") return sum + i.schoolQuantity;
        if (statusFilter === "IN_REPAIR") return sum + i.repairQuantity;
        return sum + (i.hqQuantity + i.schoolQuantity + i.repairQuantity > 0 ? 1 : 0);
      }, 0);
  }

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
      if (statusFilter === "IN_STOCK" && item.hqQuantity <= 0) return false;
      if (statusFilter === "DEPLOYED" && item.schoolQuantity <= 0) return false;
      if (statusFilter === "IN_REPAIR" && item.repairQuantity <= 0) return false;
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
          (c.recipientName ?? "").toLowerCase().includes(query))
    );
  });

  const filteredUnits = items
    .filter((item) => activeCategory === "ALL" || item.category === activeCategory)
    .flatMap((item) =>
      item.components
        .filter((unit) => {
          if (!matchesStatus(unit.status, statusFilter)) return false;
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
        .map((unit) => ({ item, unit }))
    );

  const allStatusUnitsCount = items.reduce(
    (sum, i) => sum + i.components.length,
    0
  );
  const inStockUnitsCount = items.reduce(
    (sum, i) =>
      sum +
      i.components.filter((u) => matchesStatus(u.status, "IN_STOCK")).length,
    0
  );
  const deployedUnitsCount = items.reduce(
    (sum, i) =>
      sum +
      i.components.filter((u) => matchesStatus(u.status, "DEPLOYED")).length,
    0
  );
  const repairUnitsCount = items.reduce(
    (sum, i) =>
      sum +
      i.components.filter((u) => matchesStatus(u.status, "IN_REPAIR")).length,
    0
  );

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
          : "Selected items already matched that status and location"
      );
      setSelectedIds([]);
      setBatchStatus("");
      setBatchLocationId("");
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
      0
    );
  const bulkItems = filtered.filter((i) => i.trackingMode === "BULK");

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
              "h-9 px-4 text-[13px]"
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {totalHq}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {reconciled.serializedHqCount} S/N · {reconciled.bulkHqCount} bulk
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
              {totalOut}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {reconciled.serializedOutCount} S/N · {reconciled.bulkOutCount} bulk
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700">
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatCurrency(totalHqValue)}
            </p>
            {reconciled ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                {formatCurrency(reconciled.serializedHqValue)} S/N +{" "}
                {formatCurrency(reconciled.bulkHqValue)} bulk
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
                <Input
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search S/N, item, model, location..."
                  className="h-9 w-64 text-[13px] sm:w-72"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectCategory("ALL")}
                    className={filterPillClassName(activeCategory === "ALL")}
                  >
                    <Boxes className="h-3.5 w-3.5" />
                    <span>All</span>
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        activeCategory === "ALL" ? "text-sky-100" : "text-slate-400"
                      )}
                    >
                      {getCategoryCount("ALL")}
                    </span>
                  </button>

                  {presentCategories.map((cat) => {
                    const active = activeCategory === cat.value;
                    const count = getCategoryCount(cat.value);
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => selectCategory(cat.value)}
                        className={filterPillClassName(active)}
                      >
                        <CategoryIcon category={cat.value} />
                        <span>{cat.label}</span>
                        <span
                          className={cn(
                            "font-mono text-xs tabular-nums",
                            active ? "text-sky-100" : "text-slate-400"
                          )}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <span className="text-[13px] text-slate-500">
                <strong className="font-mono font-medium text-slate-700">
                  {filteredUnits.length + bulkItems.length}
                </strong>{" "}
                {filteredUnits.length + bulkItems.length === 1 ? "item" : "items"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Status
              </span>
              {(
                [
                  { value: "ALL", label: "All", count: allStatusUnitsCount },
                  { value: "IN_STOCK", label: "In Stock", count: inStockUnitsCount },
                  { value: "DEPLOYED", label: "Deployed", count: deployedUnitsCount },
                  { value: "IN_REPAIR", label: "In Repair", count: repairUnitsCount },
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
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                      active
                        ? "border-sky-300 bg-sky-50 font-semibold text-sky-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {opt.count}
                    </span>
                  </button>
                );
              })}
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
            {filteredUnits.length > 0 ? (() => {
              const effectiveSize =
                pageSize <= 0 ? Math.max(1, filteredUnits.length) : pageSize;
              const totalPages = Math.max(
                1,
                Math.ceil(filteredUnits.length / effectiveSize)
              );
              const safePage = Math.min(page, totalPages);
              const startIndex = (safePage - 1) * effectiveSize;
              const pagedUnits = filteredUnits.slice(
                startIndex,
                startIndex + effectiveSize
              );
              const pagedIds = pagedUnits.map((p) => p.unit.id);
              const allPageSelected =
                pagedIds.length > 0 &&
                pagedIds.every((id) => selectedSet.has(id));
              const somePageSelected =
                pagedIds.some((id) => selectedSet.has(id)) && !allPageSelected;

              function toggleSelectAllPage() {
                if (allPageSelected) {
                  const pageSet = new Set(pagedIds);
                  setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
                } else {
                  setSelectedIds((prev) =>
                    Array.from(new Set([...prev, ...pagedIds]))
                  );
                }
              }

              function toggleUnitSelection(unitId: string) {
                setSelectedIds((prev) =>
                  prev.includes(unitId)
                    ? prev.filter((id) => id !== unitId)
                    : [...prev, unitId]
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
                            placeholder="Status..."
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="w-52">
                          <StyledSelect
                            value={batchLocationId}
                            onValueChange={setBatchLocationId}
                            options={[
                              { value: "", label: "Keep current location" },
                              ...availableBatchLocations.map((l) => ({
                                value: l.id,
                                label: l.name,
                              })),
                            ]}
                            placeholder="Location..."
                            className="h-8 text-xs"
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 px-3 text-xs"
                          disabled={pending || (!batchStatus && !batchLocationId)}
                          onClick={handleBatchApply}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Apply Update
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  <Table className="[&_[data-slot=table-head]]:px-2 [&_[data-slot=table-cell]]:px-2">
                    <TableHeader>
                      <TableRow className="h-9 text-xs">
                        <TableHead className="w-8 text-center">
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
                        <TableHead className="w-8 text-center">No.</TableHead>
                        <TableHead>Item / Model</TableHead>
                        <TableHead>S/N</TableHead>
                        <TableHead>Specs</TableHead>
                        <TableHead className="text-right">Price</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead className="text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedUnits.map(({ item, unit }, idx) => {
                        const specsText = formatUnitSpecs(item, unit);
                        const locationText = formatUnitLocation(unit);
                        const checked = selectedSet.has(unit.id);
                        return (
                          <TableRow
                            key={unit.id}
                            className={cn(
                              "h-10 text-xs",
                              checked && "bg-sky-50/55"
                            )}
                          >
                            <TableCell className="text-center">
                              <input
                                type="checkbox"
                                aria-label={`Select ${unit.serialNumber}`}
                                checked={checked}
                                onChange={() => toggleUnitSelection(unit.id)}
                                className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 accent-sky-600"
                              />
                            </TableCell>
                            <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                              {startIndex + idx + 1}
                            </TableCell>
                            <TableCell className="min-w-0 max-w-[160px]">
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-400">
                                  <CategoryIcon category={item.category} />
                                </span>
                                <span className="truncate font-medium text-slate-900">
                                  {item.name}
                                </span>
                              </div>
                              {unit.model ? (
                                <div className="truncate pl-5 text-[11px] text-slate-500">
                                  {unit.model}
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              <CodePill
                                href={`/inventory/units/${encodeURIComponent(unit.serialNumber)}`}
                                className="px-2 py-0.5 text-[11px]"
                              >
                                {unit.serialNumber}
                              </CodePill>
                            </TableCell>
                            <TableCell
                              className="max-w-[140px] truncate font-mono text-[11px] text-slate-700"
                              title={specsText}
                            >
                              {specsText}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums text-slate-700">
                              {unit.unitPrice ? formatCurrency(unit.unitPrice) : "—"}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                <StatusBadge value={unit.status} />
                                {unit.returnedAt ? (
                                  <StatusBadge value="RETURNED" />
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell
                              className="max-w-[180px] truncate text-muted-foreground"
                              title={locationText}
                            >
                              {locationText}
                            </TableCell>
                            <TableCell className="text-right">
                              <button
                                type="button"
                                onClick={() => setDetailEntry({ item, unit })}
                                className={cn(rowActionClassName, "h-7 px-2.5")}
                              >
                                View
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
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
                          filteredUnits.length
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
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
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
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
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
            })() : null}

            {bulkItems.length > 0 ? (
              <div className="border-t border-border/80 bg-slate-50/40">
                <div className="flex items-center justify-between border-b border-border/60 px-5 py-2.5">
                  <div className="flex items-center gap-2">
                    <Boxes className="h-4 w-4 text-sky-600" />
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Keyboard & Mouse Pad
                    </span>
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                      {bulkItems.length}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Counted by qty
                  </span>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow className="h-9 text-xs">
                      <TableHead className="w-12 text-center">No.</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead>Model / Specs</TableHead>
                      <TableHead>Unit</TableHead>
                      <TableHead className="text-right">In HQ</TableHead>
                      <TableHead className="text-right">Out</TableHead>
                      <TableHead className="text-right">Price</TableHead>
                      <TableHead className="text-right">HQ Value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bulkItems.map((row, idx) => {
                      const low = row.hqQuantity <= row.minStockLevel;
                      const unitPriceNum = row.unitPrice ? Number(row.unitPrice) : 0;
                      const stockValue = unitPriceNum * row.hqQuantity;
                      const specLine =
                        [row.model, row.specs, row.storage].filter(Boolean).join(" · ") ||
                        "—";
                      return (
                        <TableRow key={row.id} className="h-9 text-xs">
                          <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">
                                <CategoryIcon category={row.category} />
                              </span>
                              <span>{row.name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="max-w-52 truncate text-slate-600" title={specLine}>
                            {specLine}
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
                          <TableCell className="text-right font-mono tabular-nums text-slate-700">
                            {row.unitPrice ? formatCurrency(row.unitPrice) : "—"}
                          </TableCell>
                          <TableCell className="text-right font-mono font-medium tabular-nums text-slate-900">
                            {unitPriceNum > 0 ? formatCurrency(stockValue) : "—"}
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
                            <button
                              type="button"
                              onClick={() => setAdjustItem(row)}
                              className={rowActionClassName}
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              Adjust
                            </button>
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

      {/* Unit Details Modal (Barcode / Code, OS, Remark, Specs & Timeline link) */}
      <Dialog
        open={Boolean(detailEntry)}
        onOpenChange={(open) => {
          if (!open) setDetailEntry(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <span className="font-mono">
                {detailEntry?.unit.serialNumber}
              </span>
              {detailEntry ? (
                <StatusBadge value={detailEntry.unit.status} />
              ) : null}
            </DialogTitle>
          </DialogHeader>

          {detailEntry ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div>
                  <p className="text-slate-400">Item / Model</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {detailEntry.item.name}
                    {detailEntry.unit.model
                      ? ` · ${detailEntry.unit.model}`
                      : ""}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Specs</p>
                  <p className="mt-0.5 font-mono text-slate-800">
                    {formatUnitSpecs(detailEntry.item, detailEntry.unit)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Barcode / Code</p>
                  <p className="mt-0.5 font-mono text-slate-800">
                    {detailEntry.unit.barcode ?? detailEntry.unit.assetTag ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">OS</p>
                  <p className="mt-0.5 text-slate-800">
                    {detailEntry.unit.os ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Price</p>
                  <p className="mt-0.5 font-mono text-slate-800">
                    {detailEntry.unit.unitPrice
                      ? formatCurrency(detailEntry.unit.unitPrice)
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Recipient / Location</p>
                  <p className="mt-0.5 text-slate-800">
                    {formatUnitLocation(detailEntry.unit)}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-slate-400">Remark</p>
                  <p className="mt-0.5 text-slate-700">
                    {detailEntry.unit.remark ?? "—"}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-4 text-xs"
                  onClick={() => setDetailEntry(null)}
                >
                  Close
                </Button>
                <Link
                  href={`/inventory/units/${encodeURIComponent(detailEntry.unit.serialNumber)}`}
                  className={cn(
                    buttonVariants({ size: "sm" }),
                    "h-9 gap-1.5 px-4 text-xs"
                  )}
                >
                  Full Timeline
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : null}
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
    </div>
  );
}
