"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  Clock,
  DollarSign,
  PackageCheck,
  Plus,
  ShoppingCart,
  Trash2,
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
    locations.find((l) => l.code === "HQ-STOCK")?.id ?? locations[0]?.id ?? "";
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
        `Received ${res.data.received} into HQ stock (${res.data.poNumber} · ${res.data.status})`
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

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: orders.length,
      ORDERED: 0,
      PARTIAL: 0,
      RECEIVED: 0,
    };
    for (const po of orders) {
      counts[po.status] = (counts[po.status] ?? 0) + 1;
    }
    return counts;
  }, [orders]);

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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchasing"
        subtitle="Track expected stock orders arriving at the office"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-9 px-4 text-[13px]"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New Order
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">All Orders</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {orders.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Purchase orders recorded
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <ShoppingCart className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Waiting Delivery
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
              {openOrders}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Ordered or partial receipt
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Clock className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Cost</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {formatCurrency(totalValue)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              All recorded orders
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <DollarSign className="h-4 w-4" />
          </span>
        </div>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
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
              <span className="font-mono font-semibold text-emerald-700">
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
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Order #, item, staff..."
                className="h-9 w-64 text-[13px] sm:w-72"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {ORDER_STATUS_FILTERS.map((opt) => {
                  const active = statusFilter === opt.value;
                  const count = statusCounts[opt.value] ?? 0;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      className={filterPillClassName(active)}
                    >
                      <span>{opt.label}</span>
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
                {filteredOrders.length}
              </strong>{" "}
              {filteredOrders.length === 1 ? "order" : "orders"}
            </span>
          </div>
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
          <Table>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Order #</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date / ETA</TableHead>
                <TableHead>Items</TableHead>
                <TableHead className="text-right">Cost</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredOrders.map((po, idx) => {
                const poTotal = po.items.reduce(
                  (s, l) => s + l.orderedQty * Number(l.unitCost),
                  0
                );
                return (
                  <TableRow key={po.id} className="align-top text-xs">
                    <TableCell className="py-3 text-center font-mono text-slate-400">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="py-3">
                      <CodePill>{po.poNumber}</CodePill>
                      <div className="mt-1 text-[11px] text-slate-400">
                        by {po.createdBy.name}
                      </div>
                    </TableCell>
                    <TableCell className="py-3">
                      <StatusBadge value={po.status} />
                    </TableCell>
                    <TableCell className="py-3 font-mono text-muted-foreground">
                      <div>{formatDate(po.orderDate)}</div>
                      {po.expectedDate ? (
                        <div className="text-[11px]">
                          ETA {formatDate(po.expectedDate)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-2">
                      <div className="space-y-1.5">
                        {po.items.map((line) => {
                          const remaining = line.orderedQty - line.receivedQty;
                          return (
                            <div
                              key={line.id}
                              className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-2.5 py-1.5"
                            >
                              <div>
                                <span className="font-medium text-slate-800">
                                  {line.item.name}
                                </span>{" "}
                                <span className="font-mono text-[11px] text-slate-600">
                                  ({line.receivedQty}/{line.orderedQty}{" "}
                                  {line.item.uom})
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
                                  Receive ({remaining})
                                </button>
                              ) : (
                                <span className="text-[11px] font-medium text-emerald-700">
                                  Complete
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </TableCell>
                    <TableCell className="py-3 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(poTotal)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>
    </div>
  );
}
