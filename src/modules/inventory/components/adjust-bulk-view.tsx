"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-palette";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adjustBulkStockAction } from "@/modules/inventory/inventory.actions";

export function AdjustBulkView({
  items,
  locations,
  balances,
}: {
  items: Array<{ id: string; sku: string; name: string }>;
  locations: Array<{ id: string; code: string; name: string }>;
  balances: Array<{ itemId: string; locationId: string; quantity: number }>;
}) {
  const [pending, startTransition] = useTransition();
  const defaultLoc =
    locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
    locations[0]?.id ??
    "";

  const [adjItemId, setAdjItemId] = useState(items[0]?.id ?? "");
  const [adjLocationId, setAdjLocationId] = useState(defaultLoc);
  const [adjDelta, setAdjDelta] = useState("-1");
  const [adjNote, setAdjNote] = useState("");

  const currentQty = balances
    .filter((b) => b.itemId === adjItemId && b.locationId === adjLocationId)
    .reduce((sum, b) => sum + b.quantity, 0);
  const deltaNum = Number(adjDelta) || 0;

  function submitAdjust() {
    startTransition(async () => {
      const res = await adjustBulkStockAction({
        itemId: adjItemId,
        locationId: adjLocationId,
        quantityDelta: Number(adjDelta),
        note: adjNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Stock adjusted");
      setAdjNote("");
    });
  }

  return (
    <div className="space-y-5">
    <PageHeader
      title="Adjust Quantity"
      subtitle="Correct bulk stock counts with a reason"
      backHref="/inventory"
    />
    <div className="grid items-start gap-5 lg:grid-cols-5">
      <div className="clay-surface rounded-2xl border border-white/80 p-5 lg:col-span-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitAdjust();
          }}
          className="space-y-3"
        >
          <div className="space-y-1">
            <Label className="text-xs">Item</Label>
            <StyledSelect
              value={adjItemId}
              onValueChange={setAdjItemId}
              options={items.map((item) => ({
                value: item.id,
                label: `${item.sku} — ${item.name}`,
              }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Location</Label>
              <StyledSelect
                value={adjLocationId}
                onValueChange={setAdjLocationId}
                options={locations.map((loc) => ({
                  value: loc.id,
                  label: loc.name,
                }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Add or Remove (+/-)</Label>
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
            <Label className="text-xs">Why?</Label>
            <Input
              required
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              placeholder="e.g. Damaged or count wrong"
              className="h-9 text-sm"
            />
          </div>
          <div className="flex justify-end border-t pt-3">
            <Button
              type="submit"
              size="sm"
              className="h-9 text-xs"
              disabled={pending || !adjItemId}
            >
              Apply Adjustment
            </Button>
          </div>
        </form>
      </div>

      <div className="clay-surface space-y-2.5 rounded-2xl border border-white/80 p-5 text-xs lg:col-span-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Adjustment Preview
        </h3>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Current Balance</span>
          <span className="tabular-nums">{currentQty}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Delta</span>
          <span className="font-mono font-medium tabular-nums">
            {deltaNum > 0 ? `+${deltaNum}` : deltaNum}
          </span>
        </div>
        <div className="flex items-center justify-between border-t pt-2.5">
          <span className="text-muted-foreground">Resulting Balance</span>
          <span className="text-sm font-semibold tabular-nums">
            {currentQty + deltaNum}
          </span>
        </div>
      </div>
    </div>
    </div>
  );
}
