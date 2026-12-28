"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-palette";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { cn } from "@/lib/utils";
import { adjustBulkStockAction } from "@/modules/inventory/inventory.actions";

export function AdjustBulkView({
  items,
  locations,
  balances,
}: {
  items: Array<{ id: string; name: string }>;
  locations: Array<{ id: string; code: string; name: string }>;
  balances: Array<{ itemId: string; locationId: string; quantity: number }>;
}) {
  const [pending, startTransition] = useTransition();
  const { canManageInventory } = useStaffRole();
  const defaultLoc =
    locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
    locations[0]?.id ??
    "";

  const [adjItemId, setAdjItemId] = useState(items[0]?.id ?? "");
  const [adjLocationId, setAdjLocationId] = useState(defaultLoc);
  const [adjDelta, setAdjDelta] = useState("-1");
  const [adjNote, setAdjNote] = useState("");
  useUnsavedChangesWarning(adjNote.trim().length > 0);

  const currentQty = balances
    .filter((b) => b.itemId === adjItemId && b.locationId === adjLocationId)
    .reduce((sum, b) => sum + b.quantity, 0);
  const parsedDelta = Number(adjDelta);
  const isValidInteger =
    adjDelta.trim() !== "" &&
    Number.isFinite(parsedDelta) &&
    Number.isInteger(parsedDelta);
  const deltaNum = isValidInteger ? parsedDelta : 0;
  const resultingQty = currentQty + deltaNum;
  const isZeroDelta = isValidInteger && deltaNum === 0;
  const goesNegative = isValidInteger && resultingQty < 0;
  const reasonMissing = adjNote.trim().length === 0;
  const canSubmit =
    canManageInventory &&
    Boolean(adjItemId) &&
    Boolean(adjLocationId) &&
    isValidInteger &&
    !isZeroDelta &&
    !goesNegative &&
    !reasonMissing &&
    !pending;

  function submitAdjust() {
    if (!canSubmit) {
      if (!isValidInteger || isZeroDelta) {
        toast.error("Enter a non-zero whole number adjustment");
      } else if (goesNegative) {
        toast.error("Resulting balance cannot be negative");
      } else if (reasonMissing) {
        toast.error("Enter a reason for this adjustment");
      }
      return;
    }
    if (
      deltaNum < 0 &&
      !window.confirm(
        `Remove ${Math.abs(deltaNum)} unit(s)? Balance will go from ${currentQty} to ${resultingQty}.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await adjustBulkStockAction({
        itemId: adjItemId,
        locationId: adjLocationId,
        quantityDelta: deltaNum,
        note: adjNote.trim(),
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
    <div className="space-y-4">
      <PageHeader title="Adjust Quantity" backHref="/inventory" />
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200/85 bg-white p-5 lg:col-span-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitAdjust();
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="adjust-item" className="text-xs">
                Item *
              </Label>
              <StyledSelect
                value={adjItemId}
                onValueChange={setAdjItemId}
                options={items.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="adjust-location" className="text-xs">
                  Location *
                </Label>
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
                <Label htmlFor="adjust-delta" className="text-xs">
                  Add or Remove (+/-) *
                </Label>
                <Input
                  id="adjust-delta"
                  type="number"
                  step={1}
                  required
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  className={cn(
                    "h-9 font-mono text-xs",
                    (goesNegative || isZeroDelta) &&
                      "border-rose-300 bg-rose-50/40 focus-visible:ring-rose-200",
                  )}
                />
                {goesNegative ? (
                  <p className="text-[11px] font-medium text-rose-600">
                    Cannot reduce below 0 (available: {currentQty}).
                  </p>
                ) : isZeroDelta ? (
                  <p className="text-[11px] font-medium text-amber-700">
                    Adjustment must be non-zero.
                  </p>
                ) : null}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="adjust-reason" className="text-xs">
                Reason *
              </Label>
              <Input
                id="adjust-reason"
                required
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="e.g. Damaged or count wrong"
                className="h-9 text-xs"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t pt-3">
              <Link
                href="/inventory"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "h-9 text-xs",
                )}
              >
                Cancel
              </Link>
              <Button
                type="submit"
                size="sm"
                className="h-9 text-xs"
                disabled={!canSubmit}
              >
                Apply Adjustment
              </Button>
            </div>
          </form>
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-200/85 bg-white p-5 text-xs lg:col-span-2">
          <h3 className="text-xs font-semibold text-slate-900">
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
            <span
              className={cn(
                "text-sm font-semibold tabular-nums",
                goesNegative && "text-rose-600",
              )}
            >
              {resultingQty}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
