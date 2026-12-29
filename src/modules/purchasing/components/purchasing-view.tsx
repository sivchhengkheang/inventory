"use client";

import { Fragment, useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  ChevronRight,
  Clock,
  DollarSign,
  Download,
  Mail,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { BarcodeScannerDialog } from "@/components/shared/barcode-scanner-dialog";
import { CatalogCombobox } from "@/components/shared/catalog-combobox";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardActions,
  MobileCardList,
  MobileCardMeta,
  MobileGroupHeader,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  OverviewStrip,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { TablePagination } from "@/components/shared/table-pagination";
import { YearGroupHeaderRow } from "@/components/shared/year-group";
import { useGlobalYear } from "@/components/layout/global-year-provider";
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { filterByYear, groupByYear } from "@/lib/year-group";
import {
  cancelPurchaseOrderAction,
  createPurchaseOrderAction,
  deleteSupplierAction,
  receivePurchaseOrderItemAction,
} from "@/modules/purchasing/purchasing.actions";
import {
  SupplierDialog,
  type SupplierRow,
} from "@/modules/purchasing/components/supplier-dialog";
import { ConfirmDeleteDialog } from "@/modules/settings/components/stock-list-shared";

function getTodayInputDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Phnom_Penh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

type CatalogRow = {
  id: string;
  name: string;
  trackingMode: string;
  uom: string;
  unitCost: string | null;
};
type LocationRow = { id: string; code: string; name: string };
type OrderLineRow = {
  id: string;
  itemId: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: string;
  item: {
    id: string;
    name: string;
    uom: string;
    trackingMode: string;
  };
};
type OrderSupplierSummary = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  rmaTerms: string | null;
  notes: string | null;
};

type PurchaseOrderRow = {
  id: string;
  poNumber: string;
  status: string;
  orderDate: Date | string;
  expectedDate: Date | string | null;
  notes: string | null;
  supplier: OrderSupplierSummary | null;
  createdBy: { name: string };
  items: OrderLineRow[];
};

const ORDER_STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "ORDERED", label: "Ordered" },
  { value: "PARTIAL", label: "Partial" },
  { value: "RECEIVED", label: "Received" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export function PurchasingView({
  orders,
  catalogItems,
  locations,
  suppliers,
  existingSerials = [],
  initialSkuId,
  initialTab = "orders",
}: {
  orders: PurchaseOrderRow[];
  catalogItems: CatalogRow[];
  locations: LocationRow[];
  suppliers: SupplierRow[];
  existingSerials?: string[];
  initialSkuId?: string;
  initialTab?: "orders" | "suppliers";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { canManageInventory } = useStaffRole();
  const [activeTab, setActiveTab] = useState<"orders" | "suppliers">(initialTab);
  const [createOpen, setCreateOpen] = useState(Boolean(initialSkuId));
  const [supplierOverrides, setSupplierOverrides] = useState<
    Record<string, SupplierRow>
  >({});
  const [removedSupplierIds, setRemovedSupplierIds] = useState<
    Record<string, true>
  >({});
  const [supplierDialogState, setSupplierDialogState] = useState<{
    open: boolean;
    supplier: SupplierRow | null;
    initialName?: string;
    selectAfterCreate?: boolean;
  }>({ open: false, supplier: null });
  const [detailSupplier, setDetailSupplier] = useState<SupplierRow | null>(
    null,
  );
  const [deletingSupplier, setDeletingSupplier] = useState<SupplierRow | null>(
    null,
  );
  const [supplierQuery, setSupplierQuery] = useState("");
  const [supplierFilterId, setSupplierFilterId] = useState("");

  const localSuppliers = useMemo(() => {
    const byId = new Map<string, SupplierRow>();
    for (const s of suppliers) {
      if (!removedSupplierIds[s.id]) byId.set(s.id, s);
    }
    for (const [id, s] of Object.entries(supplierOverrides)) {
      if (!removedSupplierIds[id]) byId.set(id, s);
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [suppliers, supplierOverrides, removedSupplierIds]);

  function handleTabChange(next: string) {
    const nextTab = next === "suppliers" ? "suppliers" : "orders";
    setActiveTab(nextTab);
    const params = new URLSearchParams(window.location.search);
    if (nextTab === "suppliers") {
      params.set("tab", "suppliers");
    } else {
      params.delete("tab");
    }
    const qs = params.toString();
    router.replace(qs ? `/purchasing?${qs}` : "/purchasing", { scroll: false });
  }

  const [supplierId, setSupplierId] = useState("");
  const [orderDate, setOrderDate] = useState(getTodayInputDate);
  const [todayIso] = useState(getTodayInputDate);
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const { selectedYear: yearFilter } = useGlobalYear();
  const [collapsedYears, setCollapsedYears] = useState<Record<string, boolean>>(
    {},
  );
  const [sortField, setSortField] = useState<"order" | "received" | "total" | "status">("order");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const preselectedItem = initialSkuId
    ? catalogItems.find((i) => i.id === initialSkuId)
    : undefined;
  const [lines, setLines] = useState<
    Array<{ itemId: string; orderedQty: string; unitCost: string }>
  >(
    preselectedItem
      ? [
          {
            itemId: preselectedItem.id,
            orderedQty: "1",
            unitCost: preselectedItem.unitCost ?? "0",
          },
        ]
      : [{ itemId: "", orderedQty: "1", unitCost: "0" }]
  );

  // Receive modal state
  const [receiveTarget, setReceiveTarget] = useState<{
    poId: string;
    poNumber: string;
    supplierName: string | null;
    line: OrderLineRow;
  } | null>(null);
  const defaultLoc =
    locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
    locations[0]?.id ??
    "";
  const [receiveLocationId, setReceiveLocationId] = useState(defaultLoc);
  const [receiveQty, setReceiveQty] = useState("1");
  const [receiveSerials, setReceiveSerials] = useState("");
  const [receiveNote, setReceiveNote] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState<PurchaseOrderRow | null>(null);

  const existingSerialSet = useMemo(
    () => new Set(existingSerials.map((s) => s.trim().toUpperCase())),
    [existingSerials],
  );

  useUnsavedChangesWarning(
    createOpen &&
      (notes.trim().length > 0 || lines.some((l) => Boolean(l.itemId))),
  );

  function handleAddLine() {
    setLines((prev) => [
      ...prev,
      { itemId: "", orderedQty: "1", unitCost: "0" },
    ]);
  }

  function openOrdersForSupplier(id: string) {
    setSupplierFilterId(id);
    setStatusFilter("ALL");
    setPage(1);
    handleTabChange("orders");
  }

  function startNewOrderForSupplier(id: string) {
    setSupplierId(id);
    setDetailSupplier(null);
    setCreateOpen(true);
  }

  function handleSupplierSaved(saved: SupplierRow, mode: "created" | "updated") {
    setSupplierOverrides((prev) => ({ ...prev, [saved.id]: saved }));
    setRemovedSupplierIds((prev) => {
      if (!prev[saved.id]) return prev;
      const next = { ...prev };
      delete next[saved.id];
      return next;
    });
    if (mode === "created" && supplierDialogState.selectAfterCreate) {
      setSupplierId(saved.id);
    }
    if (detailSupplier?.id === saved.id) {
      setDetailSupplier(saved);
    }
    if (detailOrder?.supplier?.id === saved.id) {
      setDetailOrder((prev) =>
        prev
          ? {
              ...prev,
              supplier: {
                id: saved.id,
                name: saved.name,
                contactName: saved.contactName,
                phone: saved.phone,
                email: saved.email,
                rmaTerms: saved.rmaTerms,
                notes: saved.notes,
              },
            }
          : null,
      );
    }
    router.refresh();
  }

  function handleConfirmDeleteSupplier() {
    if (!deletingSupplier) return;
    const target = deletingSupplier;
    startTransition(async () => {
      const res = await deleteSupplierAction({ id: target.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setRemovedSupplierIds((prev) => ({ ...prev, [target.id]: true }));
      if (supplierId === target.id) setSupplierId("");
      toast.success(`Removed supplier "${res.data.name}"`);
      setDeletingSupplier(null);
      router.refresh();
    });
  }

  function handleCreatePo(e: FormEvent) {
    e.preventDefault();
    if (lines.some((l) => !l.itemId)) {
      toast.error("Select an item for every order line");
      return;
    }
    if (lines.some((l) => (Number(l.orderedQty) || 0) < 1)) {
      toast.error("Quantity must be at least 1 for every item");
      return;
    }
    startTransition(async () => {
      const res = await createPurchaseOrderAction({
        supplierId: supplierId || null,
        orderDate: orderDate || null,
        expectedDate: expectedDate || null,
        notes,
        items: lines.map((l) => ({
          itemId: l.itemId,
          orderedQty: Number(l.orderedQty),
          unitCost: Number(l.unitCost || 0),
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Created ${res.data.poNumber}`);
      setCreateOpen(false);
      setSupplierId("");
      setOrderDate(getTodayInputDate());
      setExpectedDate("");
      setNotes("");
      setLines([{ itemId: "", orderedQty: "1", unitCost: "0" }]);
    });
  }

  function openReceiveModal(
    poId: string,
    poNum: string,
    line: OrderLineRow,
    supplierName: string | null = null
  ) {
    const remaining = line.orderedQty - line.receivedQty;
    setReceiveTarget({ poId, poNumber: poNum, supplierName, line });
    setReceiveQty(String(Math.max(1, remaining)));
    setReceiveSerials("");
    setReceiveNote("");
  }

  function handleReceive(e: FormEvent) {
    e.preventDefault();
    if (!receiveTarget) return;
    const isSerialized = receiveTarget.line.item.trackingMode === "SERIALIZED";
    const parsedSerials = receiveSerials
      .split(/[\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await receivePurchaseOrderItemAction({
        poId: receiveTarget.poId,
        poItemId: receiveTarget.line.id,
        locationId: receiveLocationId,
        receivedQty: isSerialized ? undefined : Number(receiveQty),
        serialNumbers: isSerialized ? parsedSerials : undefined,
        note: receiveNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Received ${res.data.received} into stock (${res.data.poNumber} · ${res.data.status})`
      );
      setReceiveTarget(null);
      setScannerOpen(false);
    });
  }

  const yearScopedOrders = useMemo(
    () => filterByYear(orders, yearFilter, (po) => po.orderDate),
    [orders, yearFilter],
  );

  const openOrders = yearScopedOrders.filter(
    (o) => o.status !== "RECEIVED" && o.status !== "CANCELLED",
  ).length;
  const totalValue = yearScopedOrders
    .filter((o) => o.status !== "CANCELLED")
    .reduce(
      (sum, po) =>
        sum +
        po.items.reduce((s, l) => s + l.orderedQty * Number(l.unitCost), 0),
      0,
    );

  const activeSuppliersCount = useMemo(
    () => localSuppliers.filter((s) => s._count.purchaseOrders > 0).length,
    [localSuppliers],
  );
  const missingContactCount = useMemo(
    () =>
      localSuppliers.filter((s) => !s.phone?.trim() && !s.email?.trim()).length,
    [localSuppliers],
  );

  const draftOrderTotal = lines.reduce(
    (sum, l) => sum + (Number(l.orderedQty) || 0) * (Number(l.unitCost) || 0),
    0
  );

  const filteredSupplierName = useMemo(
    () => localSuppliers.find((s) => s.id === supplierFilterId)?.name ?? null,
    [localSuppliers, supplierFilterId],
  );

  const q = query.trim().toLowerCase();
  const filteredOrders = useMemo(() => {
    return yearScopedOrders.filter((po) => {
      if (supplierFilterId && po.supplier?.id !== supplierFilterId) {
        return false;
      }
      if (statusFilter !== "ALL" && po.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        (po.supplier?.name ?? "").toLowerCase().includes(q) ||
        po.createdBy.name.toLowerCase().includes(q) ||
        (po.notes ?? "").toLowerCase().includes(q) ||
        po.items.some((l) => l.item.name.toLowerCase().includes(q))
      );
    });
  }, [yearScopedOrders, supplierFilterId, statusFilter, q]);

  function toggleSort(field: "order" | "received" | "total" | "status") {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection(field === "order" ? "desc" : "asc");
    }
    setPage(1);
  }

  function toggleYearCollapse(key: string) {
    setCollapsedYears((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const sortedOrders = useMemo(() => {
    const dir = sortDirection === "asc" ? 1 : -1;
    const statusRank: Record<string, number> = {
      ORDERED: 0,
      PARTIAL: 1,
      RECEIVED: 2,
    };
    return [...filteredOrders].sort((a, b) => {
      if (sortField === "order") {
        const dateCmp =
          new Date(a.orderDate).getTime() - new Date(b.orderDate).getTime();
        if (dateCmp !== 0) return dateCmp * dir;
        return a.poNumber.localeCompare(b.poNumber) * dir;
      }
      if (sortField === "received") {
        const aRec = a.items.reduce((s, l) => s + l.receivedQty, 0);
        const bRec = b.items.reduce((s, l) => s + l.receivedQty, 0);
        if (aRec !== bRec) return (aRec - bRec) * dir;
        const aOrd = a.items.reduce((s, l) => s + l.orderedQty, 0);
        const bOrd = b.items.reduce((s, l) => s + l.orderedQty, 0);
        return (aOrd - bOrd) * dir;
      }
      if (sortField === "total") {
        const aTot = a.items.reduce((s, l) => s + l.orderedQty * Number(l.unitCost), 0);
        const bTot = b.items.reduce((s, l) => s + l.orderedQty * Number(l.unitCost), 0);
        return (aTot - bTot) * dir;
      }
      return ((statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9)) * dir;
    });
  }, [filteredOrders, sortField, sortDirection]);

  const selectedSupplier = useMemo(
    () => localSuppliers.find((s) => s.id === supplierId) ?? null,
    [localSuppliers, supplierId],
  );

  const sq = supplierQuery.trim().toLowerCase();
  const filteredSuppliers = useMemo(() => {
    if (!sq) return localSuppliers;
    return localSuppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(sq) ||
        (s.contactName ?? "").toLowerCase().includes(sq) ||
        (s.phone ?? "").toLowerCase().includes(sq) ||
        (s.email ?? "").toLowerCase().includes(sq) ||
        (s.rmaTerms ?? "").toLowerCase().includes(sq) ||
        (s.notes ?? "").toLowerCase().includes(sq),
    );
  }, [localSuppliers, sq]);

  const totalPages = Math.max(1, Math.ceil(sortedOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedOrders = sortedOrders.slice(startIdx, startIdx + pageSize);
  const groupedOrders = useMemo(
    () => groupByYear(pagedOrders, (po) => po.orderDate),
    [pagedOrders],
  );

  return (
    <div className="space-y-2.5 md:space-y-4">
      <PageHeader
        title="Purchasing"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={activeTab === "suppliers" ? "default" : "outline"}
              size="sm"
              aria-label="Add Supplier"
              className="h-8.5 rounded-lg px-2.5 text-xs font-medium shadow-xs sm:px-3"
              disabled={!canManageInventory}
              title={
                !canManageInventory
                  ? "Admin or Warehouse role required"
                  : undefined
              }
              onClick={() =>
                setSupplierDialogState({
                  open: true,
                  supplier: null,
                  selectAfterCreate: activeTab === "orders" && createOpen,
                })
              }
            >
              <Building2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Supplier</span>
            </Button>
            <Button
              type="button"
              variant={activeTab === "orders" ? "default" : "outline"}
              size="sm"
              className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
              disabled={!canManageInventory}
              title={
                !canManageInventory
                  ? "Admin or Warehouse role required"
                  : undefined
              }
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              New Order
            </Button>
          </div>
        }
      />

      <ResponsiveFilterTabs
        value={activeTab}
        onValueChange={handleTabChange}
        mobilePrefix="View"
        ariaLabel="Purchasing section"
        options={[
          { value: "orders", label: `Orders (${orders.length})` },
          { value: "suppliers", label: `Suppliers (${localSuppliers.length})` },
        ]}
      />

      <OverviewStrip
        columns={3}
        items={
          activeTab === "suppliers"
            ? [
                {
                  label: "Suppliers",
                  value: localSuppliers.length,
                  icon: <Building2 className="h-3.5 w-3.5" />,
                  tone: "slate",
                },
                {
                  label: "With Orders",
                  value: activeSuppliersCount,
                  icon: <ShoppingCart className="h-3.5 w-3.5" />,
                  tone: "emerald",
                },
                {
                  label: "Missing Contact",
                  value: missingContactCount,
                  icon: <AlertCircle className="h-3.5 w-3.5" />,
                  tone: missingContactCount > 0 ? "amber" : "sky",
                },
              ]
            : [
                {
                  label: "Orders",
                  value: yearScopedOrders.length,
                  icon: <ShoppingCart className="h-3.5 w-3.5" />,
                  tone: "slate",
                },
                {
                  label: "Waiting Delivery",
                  value: openOrders,
                  icon: <Clock className="h-3.5 w-3.5" />,
                  tone: "sky",
                },
                {
                  label: "Total Cost",
                  value: formatCurrency(totalValue),
                  icon: <DollarSign className="h-3.5 w-3.5" />,
                  tone: "emerald",
                },
              ]
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">New Order</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreatePo} className="space-y-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Supplier</Label>
                {supplierId ? (
                  <button
                    type="button"
                    onClick={() => setSupplierId("")}
                    className="text-[11px] font-medium text-slate-400 hover:text-slate-700"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <CatalogCombobox
                value={supplierId}
                onValueChange={setSupplierId}
                options={localSuppliers.map((s) => ({
                  value: s.id,
                  label: s.name,
                  sublabel:
                    [s.contactName, s.phone].filter(Boolean).join(" · ") ||
                    undefined,
                }))}
                fieldLabel="Supplier"
                placeholder="Select supplier (optional)"
                searchPlaceholder="Search supplier or type to add..."
                disabled={!canManageInventory}
                onOpenCreateModal={
                  canManageInventory
                    ? (prefill) =>
                        setSupplierDialogState({
                          open: true,
                          supplier: null,
                          initialName: prefill,
                          selectAfterCreate: true,
                        })
                    : undefined
                }
              />
              {selectedSupplier ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-[11px] text-slate-600">
                  <div className="min-w-0 space-y-0.5">
                    {selectedSupplier.contactName ||
                    selectedSupplier.phone ||
                    selectedSupplier.email ? (
                      <p className="truncate">
                        {[
                          selectedSupplier.contactName,
                          selectedSupplier.phone,
                          selectedSupplier.email,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : (
                      <p className="text-slate-400">
                        No contact details saved yet.
                      </p>
                    )}
                    {selectedSupplier.rmaTerms ? (
                      <p className="truncate text-[10.5px] text-slate-500">
                        Warranty / RMA: {selectedSupplier.rmaTerms}
                      </p>
                    ) : null}
                  </div>
                  {canManageInventory ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSupplierDialogState({
                          open: true,
                          supplier: selectedSupplier,
                        })
                      }
                      className="shrink-0 font-medium text-sky-700 hover:underline"
                    >
                      Edit details
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Purchase Date</Label>
                <Input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">ETA (optional)</Label>
                <Input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border/70 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Items
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px]"
                  onClick={handleAddLine}
                >
                  <Plus className="h-3 w-3" />
                  Add Line
                </Button>
              </div>
              <div className="hidden grid-cols-12 items-center gap-2 px-0.5 text-[10.5px] font-medium text-slate-500 sm:grid">
                <span className="col-span-5">Item</span>
                <span className="col-span-2">Qty</span>
                <span className="col-span-2">Unit Price ($)</span>
                <span className="col-span-2 text-right">Subtotal</span>
                <span className="col-span-1" />
              </div>
              {lines.map((line, index) => {
                const lineSubtotal =
                  (Number(line.orderedQty) || 0) * (Number(line.unitCost) || 0);
                return (
                <div
                  key={index}
                  className="grid grid-cols-2 items-center gap-2 rounded-lg border border-slate-200/70 bg-white p-2.5 sm:grid-cols-12 sm:border-0 sm:bg-transparent sm:p-0"
                >
                  <div className="col-span-2 sm:col-span-5">
                    <span className="mb-1 block text-[10.5px] font-medium text-slate-500 sm:hidden">
                      Item
                    </span>
                    <Select
                      value={line.itemId}
                      onValueChange={(v) => {
                        if (!v) return;
                        const found = catalogItems.find((i) => i.id === v);
                        setLines((prev) =>
                          prev.map((row, idx) =>
                            idx === index
                              ? {
                                  ...row,
                                  itemId: v,
                                  orderedQty:
                                    Number(row.orderedQty) > 0
                                      ? row.orderedQty
                                      : "1",
                                  unitCost: found?.unitCost ?? "0",
                                }
                              : row
                          )
                        );
                      }}
                    >
                      <SelectTrigger className="h-8 w-full text-xs">
                        <SelectValue>
                          {(() => {
                            const found = catalogItems.find(
                              (i) => i.id === line.itemId
                            );
                            return found ? (
                              <span className="truncate">{found.name}</span>
                            ) : (
                              <span className="text-slate-400">Select item...</span>
                            );
                          })()}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {catalogItems.map((i) => (
                          <SelectItem key={i.id} value={i.id}>
                            {i.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <span className="mb-1 block text-[10.5px] font-medium text-slate-500 sm:hidden">
                      Qty
                    </span>
                    <Input
                      type="number"
                      min={0}
                      value={line.orderedQty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, idx) =>
                            idx === index
                              ? { ...row, orderedQty: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder="Qty"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <span className="mb-1 block text-[10.5px] font-medium text-slate-500 sm:hidden">
                      Unit Price ($)
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={line.unitCost}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((row, idx) =>
                            idx === index
                              ? { ...row, unitCost: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder="0.00"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                  <div className="col-span-1 font-mono text-[11px] font-medium tabular-nums text-slate-700 sm:col-span-2 sm:text-right">
                    <span className="mr-1 font-sans text-slate-400 sm:hidden">
                      Subtotal:
                    </span>
                    {formatCurrency(lineSubtotal)}
                  </div>
                  <div className="col-span-1 text-right">
                    {lines.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) =>
                            prev.filter((_, idx) => idx !== index)
                          )
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
                );
              })}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Office restock note..."
                className="h-9 text-xs"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Order Total</span>
              <span className="tabular-nums font-semibold text-emerald-700">
                {formatCurrency(draftOrderTotal)}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={
                  pending ||
                  !orderDate ||
                  lines.length === 0 ||
                  lines.some(
                    (l) => !l.itemId || (Number(l.orderedQty) || 0) < 1,
                  )
                }
              >
                Create Order
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(receiveTarget)}
        onOpenChange={(v) => {
          if (!v) {
            setScannerOpen(false);
            setReceiveTarget(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <span>Receive Items</span>
              {receiveTarget ? (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                  {receiveTarget.poNumber}
                </span>
              ) : null}
            </DialogTitle>
          </DialogHeader>
          {receiveTarget ? (() => {
            const { line, supplierName } = receiveTarget;
            const remaining = Math.max(0, line.orderedQty - line.receivedQty);
            const pct =
              line.orderedQty > 0
                ? Math.min(100, Math.round((line.receivedQty / line.orderedQty) * 100))
                : 0;
            const isSerialized = line.item.trackingMode === "SERIALIZED";
            const rawSerials = receiveSerials
              .split(/[\n,\s]+/)
              .map((s) => s.trim())
              .filter(Boolean);
            const seenSerialUpper = new Set<string>();
            const uniqueSerials: string[] = [];
            for (const sn of rawSerials) {
              const upper = sn.toUpperCase();
              if (!seenSerialUpper.has(upper)) {
                seenSerialUpper.add(upper);
                uniqueSerials.push(sn);
              }
            }
            const hasDuplicateInput = rawSerials.length !== uniqueSerials.length;
            const existingConflicts = isSerialized
              ? uniqueSerials.filter((sn) =>
                  existingSerialSet.has(sn.toUpperCase()),
                )
              : [];
            const parsedBulkQty = Number(receiveQty) || 0;
            const activeCount = isSerialized ? uniqueSerials.length : parsedBulkQty;
            const exceedsRemaining = activeCount > remaining;
            const canSubmit =
              !pending &&
              Boolean(receiveLocationId) &&
              activeCount >= 1 &&
              !exceedsRemaining &&
              existingConflicts.length === 0;

            const removeSerialFromInput = (targetSerial: string) => {
              const targetUpper = targetSerial.toUpperCase();
              const next = uniqueSerials.filter(
                (s) => s.toUpperCase() !== targetUpper,
              );
              setReceiveSerials(next.join("\n"));
            };

            return (
              <form onSubmit={handleReceive} className="space-y-3.5">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {line.item.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {isSerialized ? "Serialized tracking" : "Bulk quantity"} ·{" "}
                        {supplierName ?? "Direct Purchase"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-sky-700 ring-1 ring-inset ring-sky-200/80">
                      {remaining} left
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500">
                      <span>
                        {line.receivedQty} of {line.orderedQty} {line.item.uom} received
                      </span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Stock Location</Label>
                  <Select
                    value={receiveLocationId}
                    onValueChange={(v) => v && setReceiveLocationId(v)}
                  >
                    <SelectTrigger className="h-9 w-full rounded-lg border-slate-200 bg-white text-xs">
                      <SelectValue>
                        {locations.find((l) => l.id === receiveLocationId)?.name ??
                          "Select location"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {isSerialized ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs">Scan Serial Numbers</Label>
                      <div className="flex items-center gap-1.5">
                        {uniqueSerials.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setReceiveSerials("")}
                            className="text-[11px] font-medium text-slate-400 hover:text-rose-600"
                          >
                            Clear
                          </button>
                        ) : null}
                        <span
                          className={
                            exceedsRemaining || existingConflicts.length > 0
                              ? "rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-700"
                              : uniqueSerials.length > 0
                                ? "rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700"
                                : "rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-500"
                          }
                        >
                          {uniqueSerials.length} / {remaining}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="h-7 gap-1 rounded-lg border-sky-200 bg-sky-50/70 px-2.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100"
                          onClick={() => setScannerOpen(true)}
                        >
                          <ScanBarcode className="h-3.5 w-3.5" />
                          Scan Barcode
                        </Button>
                      </div>
                    </div>
                    <Textarea
                      rows={4}
                      required
                      value={receiveSerials}
                      onChange={(e) => setReceiveSerials(e.target.value)}
                      placeholder="Use Scan Barcode above, or paste serials (one per line)..."
                      className="min-h-24 w-full resize-y font-mono text-xs"
                    />
                    {uniqueSerials.length > 0 ? (
                      <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-slate-200/75 bg-slate-50/60 p-2">
                        {uniqueSerials.map((sn) => {
                          const isConflict = existingSerialSet.has(
                            sn.toUpperCase(),
                          );
                          return (
                            <span
                              key={sn}
                              className={
                                isConflict
                                  ? "inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-medium text-rose-700"
                                  : "inline-flex items-center gap-1 rounded-md border border-slate-200/90 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700"
                              }
                            >
                              <span>{sn}</span>
                              <button
                                type="button"
                                aria-label={`Remove ${sn}`}
                                onClick={() => removeSerialFromInput(sn)}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    ) : null}
                    {existingConflicts.length > 0 ? (
                      <p className="text-[11px] font-medium text-rose-600">
                        Already in stock: {existingConflicts.join(", ")} — remove before receiving.
                      </p>
                    ) : exceedsRemaining ? (
                      <p className="text-[11px] text-rose-600">
                        Too many serials — only {remaining} left to receive on this order.
                      </p>
                    ) : hasDuplicateInput ? (
                      <p className="text-[11px] text-amber-600">
                        Duplicate serials detected in list — duplicates will be skipped.
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        Scan with camera/image, USB scanner, or paste separated by new line, space, or comma.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs">Quantity Received</Label>
                      <button
                        type="button"
                        onClick={() => setReceiveQty(String(remaining))}
                        className="text-[11px] font-medium text-sky-700 hover:underline"
                      >
                        Fill remaining ({remaining})
                      </button>
                    </div>
                    <Input
                      type="number"
                      min={1}
                      max={remaining}
                      required
                      value={receiveQty}
                      onChange={(e) => setReceiveQty(e.target.value)}
                      className="h-9 w-full font-mono text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs">Note (optional)</Label>
                  <Input
                    value={receiveNote}
                    onChange={(e) => setReceiveNote(e.target.value)}
                    placeholder="Delivery slip # or note..."
                    className="h-9 w-full text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 px-4 text-xs"
                    onClick={() => setReceiveTarget(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="h-9 px-4 text-xs font-medium"
                    disabled={!canSubmit}
                  >
                    <PackageCheck className="h-4 w-4" />
                    {activeCount > 0 && !exceedsRemaining
                      ? `Receive ${activeCount} ${activeCount === 1 ? "Item" : "Items"}`
                      : "Confirm Receipt"}
                  </Button>
                </div>
              </form>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      {activeTab === "suppliers" ? (
        <TableSection
          commandBar={
            <>
              <span className="text-xs font-semibold text-slate-700">
                Suppliers ({filteredSuppliers.length})
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/api/export?type=suppliers"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-slate-500" />
                  Export CSV
                </a>
                <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={supplierQuery}
                  onChange={(e) => setSupplierQuery(e.target.value)}
                  placeholder="Search name, contact, phone..."
                  className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                />
                {supplierQuery ? (
                  <button
                    type="button"
                    onClick={() => setSupplierQuery("")}
                    aria-label="Clear supplier search"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
                </div>
              </div>
            </>
          }
        >
          {filteredSuppliers.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={Building2}
                title={
                  sq
                    ? "No suppliers match your search"
                    : "No suppliers added yet"
                }
                action={
                  localSuppliers.length === 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!canManageInventory}
                      onClick={() =>
                        setSupplierDialogState({ open: true, supplier: null })
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Supplier
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              <MobileCardList>
                {filteredSuppliers.map((sup) => {
                  const linkCount =
                    sup._count.purchaseOrders +
                    sup._count.catalogItems +
                    sup._count.components;
                  return (
                    <MobileRecordCard
                      key={`m-sup-${sup.id}`}
                      onClick={() => setDetailSupplier(sup)}
                      showChevron
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-slate-900">
                            {sup.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {sup.contactName ?? "No contact person"}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                          {sup._count.purchaseOrders} PO
                        </span>
                      </div>
                      <MobileCardMeta>
                        {sup.phone ? (
                          <span className="font-mono text-slate-700">
                            {sup.phone}
                          </span>
                        ) : null}
                        {sup.email ? (
                          <span className="truncate">{sup.email}</span>
                        ) : null}
                      </MobileCardMeta>
                      <MobileCardActions>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canManageInventory}
                          onClick={() => startNewOrderForSupplier(sup.id)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Order
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canManageInventory}
                          onClick={() =>
                            setSupplierDialogState({ open: true, supplier: sup })
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          disabled={!canManageInventory || linkCount > 0}
                          aria-label={`Delete ${sup.name}`}
                          onClick={() => setDeletingSupplier(sup)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </MobileCardActions>
                    </MobileRecordCard>
                  );
                })}
              </MobileCardList>
              <div className="hidden md:block">
              <Table className={gridTableClassName}>
              <TableHeader>
                <TableRow className="h-8.5 bg-transparent">
                  <TableHead className="w-[19%]">Supplier</TableHead>
                  <TableHead className="w-[19%]">Contact</TableHead>
                  <TableHead className="w-[18%]">Warranty / RMA</TableHead>
                  <TableHead className="w-[8%] text-right">Orders</TableHead>
                  <TableHead className="w-[14%]">Notes</TableHead>
                  <TableHead className="w-[22%] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSuppliers.map((sup) => {
                  const linkCount =
                    sup._count.purchaseOrders +
                    sup._count.catalogItems +
                    sup._count.components;
                  return (
                    <TableRow
                      key={sup.id}
                      onClick={() => setDetailSupplier(sup)}
                      className="cursor-pointer align-top text-xs transition-colors hover:bg-slate-50/75"
                    >
                      <TableCell className="py-3">
                        <div className="font-semibold text-slate-900">
                          {sup.name}
                        </div>
                        {sup.contactName ? (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {sup.contactName}
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            No contact person
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-3">
                        {sup.phone || sup.email ? (
                          <div className="space-y-1">
                            {sup.phone ? (
                              <a
                                href={`tel:${sup.phone.replace(/\s+/g, "")}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-700 hover:text-sky-700 hover:underline"
                              >
                                <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                                <span>{sup.phone}</span>
                              </a>
                            ) : null}
                            {sup.email ? (
                              <a
                                href={`mailto:${sup.email}`}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 truncate text-[11px] text-slate-600 hover:text-sky-700 hover:underline"
                              >
                                <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                                <span className="truncate">{sup.email}</span>
                              </a>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3">
                        {sup.rmaTerms ? (
                          <p
                            title={sup.rmaTerms}
                            className="line-clamp-2 text-[11px] text-slate-700"
                          >
                            {sup.rmaTerms}
                          </p>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3 text-right font-mono tabular-nums text-slate-700">
                        {sup._count.purchaseOrders > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openOrdersForSupplier(sup.id);
                            }}
                            title={`View orders from ${sup.name}`}
                            className="font-semibold text-sky-700 hover:underline"
                          >
                            {sup._count.purchaseOrders}
                          </button>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3">
                        {sup.notes ? (
                          <p
                            title={sup.notes}
                            className="line-clamp-2 text-[11px] text-slate-500"
                          >
                            {sup.notes}
                          </p>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3 text-right">
                        <div
                          className="inline-flex items-center justify-end gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="h-7 px-2 text-[11px]"
                            disabled={!canManageInventory}
                            title={
                              !canManageInventory
                                ? "Admin or Warehouse role required"
                                : `New order from ${sup.name}`
                            }
                            onClick={() => startNewOrderForSupplier(sup.id)}
                          >
                            <Plus className="h-3 w-3" />
                            Order
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="h-7 px-2 text-[11px]"
                            disabled={!canManageInventory}
                            title={
                              !canManageInventory
                                ? "Admin or Warehouse role required"
                                : `Edit ${sup.name}`
                            }
                            onClick={() =>
                              setSupplierDialogState({
                                open: true,
                                supplier: sup,
                              })
                            }
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="h-7 w-7 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            disabled={!canManageInventory || linkCount > 0}
                            title={
                              !canManageInventory
                                ? "Admin or Warehouse role required"
                                : linkCount > 0
                                  ? "Cannot delete supplier linked to orders or items"
                                  : `Delete ${sup.name}`
                            }
                            aria-label={`Delete ${sup.name}`}
                            onClick={() => setDeletingSupplier(sup)}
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
              </div>
            </>
          )}
        </TableSection>
      ) : (
      <TableSection
        commandBar={
          <>
            <ResponsiveFilterTabs
              value={statusFilter}
              onValueChange={(next) => {
                setStatusFilter(next);
                setPage(1);
              }}
              mobilePrefix="Status"
              ariaLabel="Filter purchase orders"
              options={ORDER_STATUS_FILTERS}
            />

            <div className="flex flex-wrap items-center gap-2">
              {filteredSupplierName ? (
                <button
                  type="button"
                  onClick={() => {
                    setSupplierFilterId("");
                    setPage(1);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
                >
                  <span>Supplier: {filteredSupplierName}</span>
                  <X className="h-3 w-3" />
                </button>
              ) : null}
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search order #, item, staff..."
                  className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setPage(1);
                    }}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          </>
        }
      >
        {sortedOrders.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={ShoppingCart}
              title={
                q ||
                statusFilter !== "ALL" ||
                yearFilter !== "ALL" ||
                supplierFilterId
                  ? "No orders match your filter"
                  : "No orders yet"
              }
              action={
                orders.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!canManageInventory}
                    title={
                      !canManageInventory
                        ? "Admin or Warehouse role required"
                        : undefined
                    }
                    onClick={() => setCreateOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Order
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <MobileCardList>
              {groupedOrders.map((group) => {
                const isCollapsed = Boolean(collapsedYears[group.key]);
                const gCost = group.items
                  .filter((po) => po.status !== "CANCELLED")
                  .reduce(
                    (sum, po) =>
                      sum +
                      po.items.reduce(
                        (s, l) => s + l.orderedQty * Number(l.unitCost),
                        0,
                      ),
                    0,
                  );
                const gWaiting = group.items.filter(
                  (po) => po.status !== "RECEIVED" && po.status !== "CANCELLED",
                ).length;

                return (
                  <Fragment key={`m-${group.key}`}>
                    <MobileGroupHeader
                      label={group.label}
                      count={group.items.length}
                      unitLabel="orders"
                      collapsed={isCollapsed}
                      onToggle={() => toggleYearCollapse(group.key)}
                      summary={
                        <>
                          {gWaiting > 0 ? (
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700">
                              {gWaiting} waiting
                            </span>
                          ) : null}
                          <span className="font-semibold text-emerald-700">
                            {formatCurrency(gCost)}
                          </span>
                        </>
                      }
                    />
                    {isCollapsed
                      ? null
                      : group.items.map((po) => {
                          const poTotal = po.items.reduce(
                            (s, l) => s + l.orderedQty * Number(l.unitCost),
                            0,
                          );
                          const totalOrdered = po.items.reduce(
                            (s, l) => s + l.orderedQty,
                            0,
                          );
                          const totalReceived = po.items.reduce(
                            (s, l) => s + l.receivedQty,
                            0,
                          );
                          return (
                            <MobileRecordCard
                              key={`m-po-${po.id}`}
                              onClick={() => setDetailOrder(po)}
                              showChevron
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-semibold text-slate-900">
                                    {po.poNumber}
                                  </p>
                                  <p className="truncate text-[12.5px] font-medium text-slate-700">
                                    {po.supplier?.name ?? "No supplier"}
                                  </p>
                                </div>
                                <StatusBadge value={po.status} className="shrink-0" />
                              </div>
                              <p className="truncate text-[11.5px] text-slate-500">
                                {po.items.map((l) => l.item.name).join(", ")}
                              </p>
                              <MobileCardMeta>
                                <span className="tabular-nums">
                                  {formatDate(po.orderDate)}
                                </span>
                                <span className="font-mono tabular-nums text-slate-700">
                                  {totalReceived}/{totalOrdered} rcvd
                                </span>
                                <span className="ml-auto font-semibold tabular-nums text-slate-900">
                                  {formatCurrency(poTotal)}
                                </span>
                              </MobileCardMeta>
                            </MobileRecordCard>
                          );
                        })}
                  </Fragment>
                );
              })}
            </MobileCardList>

            <div className="hidden md:block">
            <Table className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <SortableTableHead
                      label="Order"
                      active={sortField === "order"}
                      direction={sortDirection}
                      onSort={() => toggleSort("order")}
                      className="h-8.5 w-[15%] py-1.5"
                    />
                    <TableHead className="w-[23%]">
                      Items
                    </TableHead>
                    <SortableTableHead
                      label="Received"
                      active={sortField === "received"}
                      direction={sortDirection}
                      onSort={() => toggleSort("received")}
                      className="h-8.5 w-[13%] py-1.5"
                    />
                    <SortableTableHead
                      label="Total"
                      active={sortField === "total"}
                      direction={sortDirection}
                      onSort={() => toggleSort("total")}
                      className="h-8.5 w-[11%] py-1.5"
                    />
                    <TableHead className="w-[15%]">
                      Supplier
                    </TableHead>
                    <SortableTableHead
                      label="Status"
                      active={sortField === "status"}
                      direction={sortDirection}
                      onSort={() => toggleSort("status")}
                      className="h-8.5 w-[12%] py-1.5"
                    />
                    <TableHead className="w-[11%] text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupedOrders.map((group) => {
                    const isCollapsed = Boolean(collapsedYears[group.key]);
                    const gCost = group.items
                      .filter((po) => po.status !== "CANCELLED")
                      .reduce(
                        (sum, po) =>
                          sum +
                          po.items.reduce(
                            (s, l) => s + l.orderedQty * Number(l.unitCost),
                            0,
                          ),
                        0,
                      );
                    const gWaiting = group.items.filter(
                      (po) =>
                        po.status !== "RECEIVED" && po.status !== "CANCELLED",
                    ).length;

                    return (
                      <Fragment key={group.key}>
                        <YearGroupHeaderRow
                          colSpan={7}
                          yearLabel={group.label}
                          count={group.items.length}
                          unitLabel="orders"
                          collapsed={isCollapsed}
                          onToggle={() => toggleYearCollapse(group.key)}
                          summary={
                            <>
                              {gWaiting > 0 ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700">
                                  {gWaiting} waiting
                                </span>
                              ) : null}
                              <span className="font-semibold text-emerald-700">
                                {formatCurrency(gCost)}
                              </span>
                            </>
                          }
                        />
                        {isCollapsed
                          ? null
                          : group.items.map((po) => {
                              const poTotal = po.items.reduce(
                                (s, l) => s + l.orderedQty * Number(l.unitCost),
                                0,
                              );
                              const hasNotes = Boolean(po.notes?.trim());
                              return (
                                <TableRow
                                  key={po.id}
                                  onClick={() => setDetailOrder(po)}
                                  className="group/row cursor-pointer align-top text-xs transition-colors hover:bg-slate-50/75"
                                >
                                  <TableCell className="py-3">
                                    <CodePill>{po.poNumber}</CodePill>
                                    <div className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                                      {formatDate(po.orderDate)}
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-3">
                                    <div className="space-y-1.5">
                                      {po.items.map((line) => (
                                        <div
                                          key={line.id}
                                          className="min-w-0 leading-5"
                                        >
                                          <span className="block truncate font-medium text-slate-800">
                                            {line.item.name}
                                          </span>
                                          {Number(line.unitCost) > 0 ? (
                                            <span className="text-[11px] tabular-nums text-slate-400">
                                              {formatCurrency(line.unitCost)} /{" "}
                                              {line.item.uom}
                                            </span>
                                          ) : null}
                                        </div>
                                      ))}
                                    </div>
                                    {hasNotes ? (
                                      <p
                                        title={po.notes ?? undefined}
                                        className="mt-1 truncate text-[11px] text-slate-400"
                                      >
                                        {po.notes}
                                      </p>
                                    ) : null}
                                  </TableCell>
                                  <TableCell className="py-3">
                                    <div className="space-y-1.5">
                                      {po.items.map((line) => {
                                        const done =
                                          line.receivedQty >= line.orderedQty;
                                        const partial =
                                          line.receivedQty > 0 &&
                                          line.receivedQty < line.orderedQty;
                                        return (
                                          <div
                                            key={line.id}
                                            className="leading-5 tabular-nums"
                                          >
                                            <span
                                              className={
                                                done
                                                  ? "font-medium text-emerald-700"
                                                  : partial
                                                    ? "font-medium text-amber-700"
                                                    : "font-medium text-slate-700"
                                              }
                                            >
                                              {line.receivedQty}/
                                              {line.orderedQty}
                                            </span>{" "}
                                            <span className="text-[11px] text-slate-400">
                                              {line.item.uom}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-3 font-semibold tabular-nums text-slate-900">
                                    {formatCurrency(poTotal)}
                                  </TableCell>
                                  <TableCell className="py-3">
                                    <div className="truncate font-medium text-slate-800">
                                      {po.supplier?.name ?? "Direct Purchase"}
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] text-slate-400">
                                      {po.createdBy.name}
                                      {po.expectedDate
                                        ? ` · ETA ${formatDate(po.expectedDate)}`
                                        : ""}
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-3">
                                    <StatusBadge value={po.status} />
                                  </TableCell>
                                  <TableCell className="py-3 text-right">
                                    <div className="flex flex-col items-end gap-1.5">
                                      {po.items.map((line) => {
                                        const remaining =
                                          line.orderedQty - line.receivedQty;
                                        return po.status === "CANCELLED" ? (
                                          <span
                                            key={line.id}
                                            className="text-[11px] leading-5 font-medium text-slate-400"
                                          >
                                            Cancelled
                                          </span>
                                        ) : remaining > 0 ? (
                                          <button
                                            key={line.id}
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openReceiveModal(
                                                po.id,
                                                po.poNumber,
                                                line,
                                                po.supplier?.name ?? null,
                                              );
                                            }}
                                            className={rowActionClassName}
                                          >
                                            <span>Receive ({remaining})</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                          </button>
                                        ) : (
                                          <span
                                            key={line.id}
                                            className="text-[11px] leading-5 font-medium text-emerald-600"
                                          >
                                            Complete
                                          </span>
                                        );
                                      })}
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

            <TablePagination
              start={startIdx + 1}
              end={Math.min(startIdx + pagedOrders.length, sortedOrders.length)}
              total={sortedOrders.length}
              unitLabel={sortedOrders.length === 1 ? "order" : "orders"}
              page={safePage}
              totalPages={totalPages}
              pageSize={pageSize}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              onPageChange={setPage}
            />
          </>
        )}
      </TableSection>
      )}

      <Dialog
        open={Boolean(detailOrder)}
        onOpenChange={(open) => {
          if (!open) setDetailOrder(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2 pr-8 text-sm font-semibold">
              <span className="font-mono">{detailOrder?.poNumber ?? "Purchase Order"}</span>
              {detailOrder ? (
                <StatusBadge value={detailOrder.status} />
              ) : null}
            </DialogTitle>
          </DialogHeader>
          {detailOrder ? (() => {
            const totalOrdered = detailOrder.items.reduce(
              (s, l) => s + l.orderedQty,
              0,
            );
            const totalReceived = detailOrder.items.reduce(
              (s, l) => s + l.receivedQty,
              0,
            );
            const totalRemaining = Math.max(0, totalOrdered - totalReceived);
            const overallPct =
              totalOrdered > 0
                ? Math.min(100, Math.round((totalReceived / totalOrdered) * 100))
                : 0;
            const orderTotal = detailOrder.items.reduce(
              (s, l) => s + l.orderedQty * Number(l.unitCost),
              0,
            );
            const nextPendingLine =
              detailOrder.status !== "CANCELLED"
                ? detailOrder.items.find((l) => l.receivedQty < l.orderedQty)
                : undefined;
            const expectedIso = detailOrder.expectedDate
              ? new Intl.DateTimeFormat("en-CA", {
                  timeZone: "Asia/Phnom_Penh",
                  year: "numeric",
                  month: "2-digit",
                  day: "2-digit",
                }).format(new Date(detailOrder.expectedDate))
              : null;
            const isOverdue = Boolean(
              expectedIso &&
                detailOrder.status !== "RECEIVED" &&
                detailOrder.status !== "CANCELLED" &&
                expectedIso < todayIso,
            );

            return (
              <div className="space-y-3.5 text-xs">
                {/* Progress summary card */}
                {detailOrder.status !== "CANCELLED" ? (
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-slate-700">
                        Receiving Progress
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {totalReceived} of {totalOrdered} received ·{" "}
                        {totalRemaining > 0 ? (
                          <span className="text-sky-700">{totalRemaining} left</span>
                        ) : (
                          <span className="text-emerald-700">Complete</span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={
                          overallPct >= 100
                            ? "h-full rounded-full bg-emerald-500 transition-all"
                            : "h-full rounded-full bg-sky-500 transition-all"
                        }
                        style={{ width: `${overallPct}%` }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10.5px] tabular-nums text-slate-400">
                      <span>
                        {detailOrder.items.length}{" "}
                        {detailOrder.items.length === 1 ? "line item" : "line items"}
                      </span>
                      <span>{overallPct}%</span>
                    </div>
                  </div>
                ) : null}

                {/* Metadata grid */}
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 sm:grid-cols-3">
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Supplier
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-slate-800">
                        {detailOrder.supplier?.name ?? "Direct Purchase"}
                      </span>
                      {detailOrder.supplier && canManageInventory ? (
                        <button
                          type="button"
                          onClick={() => {
                            const match = localSuppliers.find(
                              (s) => s.id === detailOrder.supplier?.id,
                            );
                            if (match) {
                              setSupplierDialogState({
                                open: true,
                                supplier: match,
                              });
                            }
                          }}
                          className="text-[10.5px] font-medium text-sky-700 hover:underline"
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                    {detailOrder.supplier?.contactName ? (
                      <span className="block text-[11px] text-slate-500">
                        {detailOrder.supplier.contactName}
                      </span>
                    ) : null}
                    {detailOrder.supplier?.phone ? (
                      <a
                        href={`tel:${detailOrder.supplier.phone.replace(/\s+/g, "")}`}
                        className="block font-mono text-[11px] text-slate-500 hover:text-sky-700 hover:underline"
                      >
                        {detailOrder.supplier.phone}
                      </a>
                    ) : null}
                    {detailOrder.supplier?.email ? (
                      <a
                        href={`mailto:${detailOrder.supplier.email}`}
                        className="block truncate text-[11px] text-slate-500 hover:text-sky-700 hover:underline"
                      >
                        {detailOrder.supplier.email}
                      </a>
                    ) : null}
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Order Date
                    </span>
                    <span className="tabular-nums font-medium text-slate-800">
                      {formatDate(detailOrder.orderDate)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      ETA
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="tabular-nums font-medium text-slate-800">
                        {detailOrder.expectedDate
                          ? formatDate(detailOrder.expectedDate)
                          : "—"}
                      </span>
                      {isOverdue ? (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200">
                          Overdue
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Created By
                    </span>
                    <span className="font-medium text-slate-800">
                      {detailOrder.createdBy.name}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Remaining
                    </span>
                    <span className="font-semibold tabular-nums text-slate-800">
                      {detailOrder.status === "CANCELLED"
                        ? "—"
                        : `${totalRemaining} / ${totalOrdered}`}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Order Total
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-700">
                      {formatCurrency(orderTotal)}
                    </span>
                  </div>
                </div>

                {detailOrder.supplier?.rmaTerms ? (
                  <div className="space-y-1">
                    <span className="block text-[10.5px] font-medium text-slate-500">
                      Supplier Warranty / RMA Terms
                    </span>
                    <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-700">
                      {detailOrder.supplier.rmaTerms}
                    </p>
                  </div>
                ) : null}

                {detailOrder.notes ? (
                  <div className="space-y-1">
                    <span className="block text-[10.5px] font-medium text-slate-500">
                      Notes
                    </span>
                    <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-700">
                      {detailOrder.notes}
                    </p>
                  </div>
                ) : null}

                <div className="overflow-hidden rounded-xl border border-slate-200/80">
                  <MobileCardList>
                    {detailOrder.items.map((line) => {
                      const remaining = Math.max(0, line.orderedQty - line.receivedQty);
                      const isLineSerialized = line.item.trackingMode === "SERIALIZED";
                      const isReceivable =
                        detailOrder.status !== "CANCELLED" &&
                        remaining > 0 &&
                        canManageInventory;
                      const openLineReceive = () => {
                        const po = detailOrder;
                        setDetailOrder(null);
                        openReceiveModal(
                          po.id,
                          po.poNumber,
                          line,
                          po.supplier?.name ?? null,
                        );
                      };
                      return (
                        <MobileRecordCard
                          key={`m-line-${line.id}`}
                          onClick={isReceivable ? openLineReceive : undefined}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium text-slate-900">
                                {line.item.name}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {isLineSerialized ? "Serialized" : "Bulk"} · {line.item.uom}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-800">
                              {line.receivedQty}/{line.orderedQty}
                            </span>
                          </div>
                          <MobileCardMeta>
                            <span className="font-mono tabular-nums">
                              {formatCurrency(line.unitCost)}/ea
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-slate-900">
                              {formatCurrency(line.orderedQty * Number(line.unitCost))}
                            </span>
                            {detailOrder.status === "CANCELLED" ? (
                              <span className="ml-auto text-slate-400">Cancelled</span>
                            ) : remaining > 0 ? (
                              <span className="ml-auto font-medium text-sky-700">
                                Tap to receive ({remaining})
                              </span>
                            ) : (
                              <span className="ml-auto font-medium text-emerald-600">
                                Complete
                              </span>
                            )}
                          </MobileCardMeta>
                        </MobileRecordCard>
                      );
                    })}
                  </MobileCardList>
                  <div className="hidden md:block">
                  <Table compact>
                    <TableHeader>
                      <TableRow className="h-8 bg-slate-50/90">
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Unit Cost</TableHead>
                        <TableHead className="text-right">Subtotal</TableHead>
                        <TableHead className="w-[120px] text-right">Received</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detailOrder.items.map((line) => {
                        const remaining = Math.max(0, line.orderedQty - line.receivedQty);
                        const linePct =
                          line.orderedQty > 0
                            ? Math.min(
                                100,
                                Math.round((line.receivedQty / line.orderedQty) * 100),
                              )
                            : 0;
                        const isLineSerialized =
                          line.item.trackingMode === "SERIALIZED";
                        const isReceivable =
                          detailOrder.status !== "CANCELLED" &&
                          remaining > 0 &&
                          canManageInventory;
                        const openLineReceive = () => {
                          const po = detailOrder;
                          setDetailOrder(null);
                          openReceiveModal(
                            po.id,
                            po.poNumber,
                            line,
                            po.supplier?.name ?? null,
                          );
                        };
                        return (
                          <TableRow
                            key={line.id}
                            onClick={isReceivable ? openLineReceive : undefined}
                            className={cn(
                              "align-middle text-xs",
                              isReceivable &&
                                "cursor-pointer transition-colors hover:bg-slate-50/80",
                            )}
                          >
                            <TableCell className="py-2.5">
                              <div className="font-medium text-slate-900">
                                {line.item.name}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                                <span>
                                  {isLineSerialized ? "Serialized" : "Bulk"} ·{" "}
                                  {line.item.uom}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatCurrency(line.unitCost)}
                            </TableCell>
                            <TableCell className="py-2.5 text-right font-mono tabular-nums text-slate-800">
                              {formatCurrency(
                                line.orderedQty * Number(line.unitCost),
                              )}
                            </TableCell>
                            <TableCell className="py-2.5 text-right">
                              <div className="ml-auto w-24 space-y-1">
                                <div className="font-mono text-[11px] tabular-nums text-slate-700">
                                  {line.receivedQty}/{line.orderedQty}
                                </div>
                                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200/80">
                                  <div
                                    className={
                                      linePct >= 100
                                        ? "h-full rounded-full bg-emerald-500"
                                        : "h-full rounded-full bg-sky-500"
                                    }
                                    style={{ width: `${linePct}%` }}
                                  />
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-2.5 text-right">
                              {detailOrder.status === "CANCELLED" ? (
                                <span className="text-[11px] font-medium text-slate-400">
                                  Cancelled
                                </span>
                              ) : remaining > 0 ? (
                                <button
                                  type="button"
                                  disabled={!canManageInventory}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openLineReceive();
                                  }}
                                  className={rowActionClassName}
                                >
                                  <span>Receive ({remaining})</span>
                                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                </button>
                              ) : (
                                <span className="text-[11px] font-medium text-emerald-600">
                                  Complete
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {detailOrder.status !== "CANCELLED" &&
                  detailOrder.items.every((l) => l.receivedQty === 0) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pending || !canManageInventory}
                      title={
                        !canManageInventory
                          ? "Admin or Warehouse role required"
                          : undefined
                      }
                      className="h-8 border-rose-200 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                      onClick={() => {
                        const target = detailOrder;
                        const reason = window.prompt(
                          `Cancel purchase order ${target.poNumber}? Optional reason:`,
                          "",
                        );
                        if (reason === null) return;
                        startTransition(async () => {
                          const res = await cancelPurchaseOrderAction({
                            poId: target.id,
                            reason: reason.trim() || undefined,
                          });
                          if (!res.ok) {
                            toast.error(res.error);
                            return;
                          }
                          toast.success(`Cancelled ${res.data.poNumber}`);
                          setDetailOrder(null);
                          router.refresh();
                        });
                      }}
                    >
                      Cancel PO
                    </Button>
                  ) : (
                    <span />
                  )}
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setDetailOrder(null)}
                    >
                      Close
                    </Button>
                    {nextPendingLine && canManageInventory ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 gap-1.5 px-3.5 text-xs font-medium"
                        onClick={() => {
                          const po = detailOrder;
                          setDetailOrder(null);
                          openReceiveModal(
                            po.id,
                            po.poNumber,
                            nextPendingLine,
                            po.supplier?.name ?? null,
                          );
                        }}
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Receive ({nextPendingLine.orderedQty - nextPendingLine.receivedQty})
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(detailSupplier)}
        onOpenChange={(open) => {
          if (!open) setDetailSupplier(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-8 text-sm font-semibold">
              <Building2 className="h-4 w-4 text-slate-500" />
              <span>{detailSupplier?.name ?? "Supplier"}</span>
            </DialogTitle>
          </DialogHeader>
          {detailSupplier ? (() => {
            const supOrders = orders.filter(
              (po) => po.supplier?.id === detailSupplier.id,
            );
            const supSpend = supOrders
              .filter((po) => po.status !== "CANCELLED")
              .reduce(
                (sum, po) =>
                  sum +
                  po.items.reduce(
                    (s, l) => s + l.orderedQty * Number(l.unitCost),
                    0,
                  ),
                0,
              );
            return (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-3">
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Contact Person
                    </span>
                    <span className="font-medium text-slate-800">
                      {detailSupplier.contactName || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Phone
                    </span>
                    {detailSupplier.phone ? (
                      <a
                        href={`tel:${detailSupplier.phone.replace(/\s+/g, "")}`}
                        className="font-mono font-medium text-sky-700 hover:underline"
                      >
                        {detailSupplier.phone}
                      </a>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Email
                    </span>
                    {detailSupplier.email ? (
                      <a
                        href={`mailto:${detailSupplier.email}`}
                        className="block truncate font-medium text-sky-700 hover:underline"
                      >
                        {detailSupplier.email}
                      </a>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Total Orders
                    </span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {detailSupplier._count.purchaseOrders}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Active Spend
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-700">
                      {formatCurrency(supSpend)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10.5px] text-slate-400">
                      Linked Items / Units
                    </span>
                    <span className="tabular-nums text-slate-800">
                      {detailSupplier._count.catalogItems}{" "}
                      {detailSupplier._count.catalogItems === 1
                        ? "item"
                        : "items"}{" "}
                      · {detailSupplier._count.components}{" "}
                      {detailSupplier._count.components === 1
                        ? "unit"
                        : "units"}
                    </span>
                  </div>
                </div>

                {detailSupplier.rmaTerms ? (
                  <div className="space-y-1">
                    <span className="block text-[10.5px] font-medium text-slate-500">
                      Warranty / RMA Terms
                    </span>
                    <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-700">
                      {detailSupplier.rmaTerms}
                    </p>
                  </div>
                ) : null}

                {detailSupplier.notes ? (
                  <div className="space-y-1">
                    <span className="block text-[10.5px] font-medium text-slate-500">
                      Notes / Address
                    </span>
                    <p className="whitespace-pre-wrap rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-slate-700">
                      {detailSupplier.notes}
                    </p>
                  </div>
                ) : null}

                {supOrders.length > 0 ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10.5px] font-medium text-slate-500">
                        Recent Orders ({supOrders.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = detailSupplier.id;
                          setDetailSupplier(null);
                          openOrdersForSupplier(targetId);
                        }}
                        className="text-[11px] font-medium text-sky-700 hover:underline"
                      >
                        View all in Orders
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200/80">
                      {supOrders.slice(0, 4).map((po) => {
                        const total = po.items.reduce(
                          (s, l) => s + l.orderedQty * Number(l.unitCost),
                          0,
                        );
                        return (
                          <button
                            key={po.id}
                            type="button"
                            onClick={() => {
                              setDetailSupplier(null);
                              setDetailOrder(po);
                            }}
                            className="flex w-full items-center justify-between gap-2 bg-white px-3 py-2 text-left transition-colors hover:bg-slate-50"
                          >
                            <div className="flex items-center gap-2">
                              <CodePill>{po.poNumber}</CodePill>
                              <span className="text-[11px] tabular-nums text-slate-400">
                                {formatDate(po.orderDate)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <StatusBadge value={po.status} />
                              <span className="font-mono font-semibold tabular-nums text-slate-800">
                                {formatCurrency(total)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!canManageInventory}
                      onClick={() => startNewOrderForSupplier(detailSupplier.id)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New Order
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!canManageInventory}
                      onClick={() =>
                        setSupplierDialogState({
                          open: true,
                          supplier: detailSupplier,
                        })
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setDetailSupplier(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      <SupplierDialog
        key={
          supplierDialogState.open
            ? (supplierDialogState.supplier?.id ??
              `new-${supplierDialogState.initialName ?? ""}`)
            : "closed"
        }
        open={supplierDialogState.open}
        supplier={supplierDialogState.supplier}
        initialName={supplierDialogState.initialName}
        onOpenChange={(open) =>
          setSupplierDialogState((prev) => ({
            ...prev,
            open,
            supplier: open ? prev.supplier : null,
            initialName: open ? prev.initialName : undefined,
          }))
        }
        onSaved={handleSupplierSaved}
      />

      <ConfirmDeleteDialog
        open={Boolean(deletingSupplier)}
        title="Delete Supplier"
        targetName={deletingSupplier?.name ?? ""}
        warning="This supplier has no linked purchase orders, catalog items, or units."
        confirmLabel="Delete Supplier"
        pending={pending}
        onClose={() => setDeletingSupplier(null)}
        onConfirm={handleConfirmDeleteSupplier}
      />

      {receiveTarget && receiveTarget.line.item.trackingMode === "SERIALIZED" ? (() => {
        const remaining = Math.max(
          0,
          receiveTarget.line.orderedQty - receiveTarget.line.receivedQty,
        );
        const currentSerials = Array.from(
          new Set(
            receiveSerials
              .split(/[\n,\s]+/)
              .map((s) => s.trim())
              .filter(Boolean),
          ),
        );
        const currentLocation = locations.find(
          (l) => l.id === receiveLocationId,
        );

        return (
          <BarcodeScannerDialog
            open={scannerOpen}
            onOpenChange={setScannerOpen}
            itemName={receiveTarget.line.item.name}
            locationName={currentLocation?.name}
            existingSerials={existingSerialSet}
            queuedSerials={currentSerials}
            onQueueSerial={(serial) => {
              setReceiveSerials((prev) => {
                const list = prev
                  .split(/[\n,\s]+/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (
                  list.some((s) => s.toUpperCase() === serial.toUpperCase())
                ) {
                  return prev;
                }
                if (list.length >= remaining) {
                  toast.warning(
                    `Reached remaining quantity (${remaining}) on ${receiveTarget.poNumber}`,
                  );
                  return prev;
                }
                return [...list, serial].join("\n");
              });
            }}
            onRemoveSerial={(serial) => {
              setReceiveSerials((prev) => {
                const list = prev
                  .split(/[\n,\s]+/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                return list
                  .filter((s) => s.toUpperCase() !== serial.toUpperCase())
                  .join("\n");
              });
            }}
            onClearAll={() => setReceiveSerials("")}
            onFinalAddAll={() => {
              setScannerOpen(false);
            }}
          />
        );
      })() : null}
    </div>
  );
}
