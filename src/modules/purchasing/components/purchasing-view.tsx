"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  ChevronRight,
  Clock,
  DollarSign,
  PackageCheck,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterTabClassName,
  filterTabTrackClassName,
  gridTableClassName,
  OverviewStrip,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  createPurchaseOrderAction,
  receivePurchaseOrderItemAction,
} from "@/modules/purchasing/purchasing.actions";

type CatalogRow = {
  id: string;
  sku: string;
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
    sku: string;
    name: string;
    uom: string;
    trackingMode: string;
  };
};
type PurchaseOrderRow = {
  id: string;
  poNumber: string;
  status: string;
  orderDate: Date | string;
  expectedDate: Date | string | null;
  notes: string | null;
  createdBy: { name: string };
  items: OrderLineRow[];
};

const ORDER_STATUS_FILTERS = [
  { value: "ALL", label: "All" },
  { value: "ORDERED", label: "Ordered" },
  { value: "PARTIAL", label: "Partial" },
  { value: "RECEIVED", label: "Received" },
] as const;

export function PurchasingView({
  orders,
  catalogItems,
  locations,
  initialSkuId,
}: {
  orders: PurchaseOrderRow[];
  catalogItems: CatalogRow[];
  locations: LocationRow[];
  initialSkuId?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [createOpen, setCreateOpen] = useState(Boolean(initialSkuId));
  const [poNumber, setPoNumber] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const starterItem =
    catalogItems.find((i) => i.id === initialSkuId) ?? catalogItems[0];
  const [lines, setLines] = useState<
    Array<{ itemId: string; orderedQty: string; unitCost: string }>
  >(
    starterItem
      ? [
          {
            itemId: starterItem.id,
            orderedQty: "10",
            unitCost: starterItem.unitCost ?? "0",
          },
        ]
      : []
  );

  // Receive modal state
  const [receiveTarget, setReceiveTarget] = useState<{
    poId: string;
    poNumber: string;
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

  function handleAddLine() {
    const first = catalogItems[0];
    if (!first) return;
    setLines((prev) => [
      ...prev,
      { itemId: first.id, orderedQty: "5", unitCost: first.unitCost ?? "0" },
    ]);
  }

  function handleCreatePo(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createPurchaseOrderAction({
        poNumber: poNumber || undefined,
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
      setPoNumber("");
      setNotes("");
    });
  }

  function openReceiveModal(poId: string, poNum: string, line: OrderLineRow) {
    const remaining = line.orderedQty - line.receivedQty;
    setReceiveTarget({ poId, poNumber: poNum, line });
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
    });
  }

  const openOrders = orders.filter((o) => o.status !== "RECEIVED").length;
  const totalValue = orders.reduce(
    (sum, po) =>
      sum +
      po.items.reduce(
        (s, l) => s + l.orderedQty * Number(l.unitCost),
        0
      ),
    0
  );

  const draftOrderTotal = lines.reduce(
    (sum, l) => sum + (Number(l.orderedQty) || 0) * (Number(l.unitCost) || 0),
    0
  );

  const q = query.trim().toLowerCase();
  const filteredOrders = useMemo(() => {
    return orders.filter((po) => {
      if (statusFilter !== "ALL" && po.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.createdBy.name.toLowerCase().includes(q) ||
        (po.notes ?? "").toLowerCase().includes(q) ||
        po.items.some(
          (l) =>
            l.item.name.toLowerCase().includes(q) ||
            l.item.sku.toLowerCase().includes(q)
        )
      );
    });
  }, [orders, statusFilter, q]);

  const filteredTotalValue = filteredOrders.reduce(
    (sum, po) =>
      sum +
      po.items.reduce((s, l) => s + l.orderedQty * Number(l.unitCost), 0),
    0
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchasing"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            New Order
          </Button>
        }
      />

      <OverviewStrip
        columns={3}
        items={[
          {
            label: "Orders",
            value: orders.length,
            sublabel: "recorded",
            icon: <ShoppingCart className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Waiting Delivery",
            value: openOrders,
            sublabel: "open or partial",
            icon: <Clock className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Total Cost",
            value: formatCurrency(totalValue),
            icon: <DollarSign className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
        ]}
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-sm">New Order</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreatePo} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Order # (optional)</Label>
                <Input
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  placeholder="Auto (PO-2026-XXXX)"
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Arrival ETA</Label>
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
                  Order Line Items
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
              {lines.map((line, index) => (
                <div
                  key={index}
                  className="grid grid-cols-12 items-center gap-2"
                >
                  <div className="col-span-6">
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
                                  unitCost: found?.unitCost ?? row.unitCost,
                                }
                              : row
                          )
                        );
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue>
                          {(() => {
                            const found = catalogItems.find(
                              (i) => i.id === line.itemId
                            );
                            return found ? found.name : "Select item";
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
                  <div className="col-span-2">
                    <Input
                      type="number"
                      min={1}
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
                  <div className="col-span-3">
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
                      placeholder="Unit $"
                      className="h-8 font-mono text-xs"
                    />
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
              ))}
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

            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending || lines.length === 0}
            >
              Create Order
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(receiveTarget)}
        onOpenChange={(v) => {
          if (!v) setReceiveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Receive Against {receiveTarget?.poNumber}
            </DialogTitle>
          </DialogHeader>
          {receiveTarget ? (
            <form onSubmit={handleReceive} className="space-y-3">
              <p className="text-xs text-slate-600">
                Item: <strong>{receiveTarget.line.item.name}</strong> (
                {receiveTarget.line.receivedQty}/
                {receiveTarget.line.orderedQty} received)
              </p>
              <div className="space-y-1">
                <Label className="text-xs">Stock Location</Label>
                <Select
                  value={receiveLocationId}
                  onValueChange={(v) => v && setReceiveLocationId(v)}
                >
                  <SelectTrigger className="h-9 text-xs">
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
              {receiveTarget.line.item.trackingMode === "SERIALIZED" ? (
                <div className="space-y-1">
                  <Label className="text-xs">
                    Scan Serial Numbers (max{" "}
                    {receiveTarget.line.orderedQty -
                      receiveTarget.line.receivedQty}
                    )
                  </Label>
                  <Textarea
                    rows={4}
                    required
                    value={receiveSerials}
                    onChange={(e) => setReceiveSerials(e.target.value)}
                    placeholder="One serial per line..."
                    className="font-mono text-xs"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <Label className="text-xs">Quantity Received</Label>
                  <Input
                    type="number"
                    min={1}
                    max={
                      receiveTarget.line.orderedQty -
                      receiveTarget.line.receivedQty
                    }
                    required
                    value={receiveQty}
                    onChange={(e) => setReceiveQty(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label className="text-xs">Receiving Note (optional)</Label>
                <Input
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  placeholder="Delivery note / packing slip ref"
                  className="h-9 text-xs"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-9 w-full text-xs"
                disabled={pending}
              >
                <PackageCheck className="h-4 w-4" />
                Confirm Receipt into Stock
              </Button>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <TableSection
        commandBar={
          <>
            <div className={filterTabTrackClassName}>
              {ORDER_STATUS_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={filterTabClassName(statusFilter === opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search order #, item, staff..."
                className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </>
        }
        footer={
          filteredOrders.length > 0 ? (
            <>
              <span>
                Showing{" "}
                <strong className="font-medium text-slate-700">
                  {filteredOrders.length}
                </strong>{" "}
                {filteredOrders.length === 1 ? "order" : "orders"} ·{" "}
                <strong className="font-medium text-slate-700">
                  {formatCurrency(filteredTotalValue)}
                </strong>
              </span>
              <span>Latest orders</span>
            </>
          ) : undefined
        }
      >
        {filteredOrders.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={ShoppingCart}
              title={
                q || statusFilter !== "ALL"
                  ? "No orders match your filter"
                  : "No orders yet"
              }
              action={
                orders.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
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
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredOrders.map((po) => {
                const poTotal = po.items.reduce(
                  (s, l) => s + l.orderedQty * Number(l.unitCost),
                  0
                );
                return (
                  <div key={po.id} className="space-y-2.5 p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CodePill>{po.poNumber}</CodePill>
                        <div className="mt-0.5 text-[10.5px] text-slate-400">
                          {formatDate(po.orderDate)} · {po.createdBy.name}
                        </div>
                      </div>
                      <div className="text-right">
                        <StatusBadge value={po.status} />
                        <div className="mt-1 font-semibold tabular-nums text-slate-900">
                          {formatCurrency(poTotal)}
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {po.items.map((line) => {
                        const remaining = line.orderedQty - line.receivedQty;
                        return (
                          <div
                            key={line.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-medium text-slate-800">
                                {line.item.name}
                              </span>{" "}
                              <span className="text-[11px] tabular-nums text-slate-500">
                                ({line.receivedQty}/{line.orderedQty})
                              </span>
                            </div>
                            {remaining > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openReceiveModal(po.id, po.poNumber, line)
                                }
                                className={rowActionClassName}
                              >
                                <span>Receive</span>
                                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                              </button>
                            ) : (
                              <span className="shrink-0 text-[11px] font-medium text-emerald-600">
                                Complete
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block">
              <Table className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <TableHead className="w-[16%]">Order</TableHead>
                    <TableHead className="w-[12%]">Status</TableHead>
                    <TableHead className="w-[14%]">Date / ETA</TableHead>
                    <TableHead className="w-[44%]">Items</TableHead>
                    <TableHead className="w-[14%] text-right">Cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.map((po) => {
                    const poTotal = po.items.reduce(
                      (s, l) => s + l.orderedQty * Number(l.unitCost),
                      0
                    );
                    return (
                      <TableRow key={po.id} className="align-top text-xs">
                        <TableCell className="py-3.5">
                          <CodePill>{po.poNumber}</CodePill>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {po.createdBy.name}
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5">
                          <StatusBadge value={po.status} />
                        </TableCell>
                        <TableCell className="py-3.5 tabular-nums text-slate-600">
                          <div>{formatDate(po.orderDate)}</div>
                          {po.expectedDate ? (
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              ETA {formatDate(po.expectedDate)}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell className="py-2.5">
                          <div className="space-y-1.5">
                            {po.items.map((line) => {
                              const remaining =
                                line.orderedQty - line.receivedQty;
                              return (
                                <div
                                  key={line.id}
                                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5"
                                >
                                  <div>
                                    <span className="font-medium text-slate-800">
                                      {line.item.name}
                                    </span>{" "}
                                    <span className="text-[11px] tabular-nums text-slate-500">
                                      ({line.receivedQty}/{line.orderedQty}{" "}
                                      {line.item.uom})
                                    </span>
                                  </div>
                                  {remaining > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openReceiveModal(
                                          po.id,
                                          po.poNumber,
                                          line
                                        )
                                      }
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
                                </div>
                              );
                            })}
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5 text-right font-semibold tabular-nums text-slate-900">
                          {formatCurrency(poTotal)}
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
    </div>
  );
}
