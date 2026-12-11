"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { ProfitLossPill } from "@/components/shared/page-palette";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { computeProfitLoss, formatCurrency } from "@/lib/utils";
import { updateCatalogPricesAction } from "@/modules/catalog/catalog.actions";

export interface PriceEditableProduct {
  id: string;
  name: string;
  subtitle?: string | null;
  unitPrice: string | null;
  saleCost: string | null;
  isDeployed?: boolean;
  badgeText?: string | null;
}

export function normalizePriceDraft(raw: string | null | undefined): {
  valid: boolean;
  normalized: string | null;
} {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return { valid: true, normalized: null };
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return { valid: false, normalized: null };
  }
  return { valid: true, normalized: Number(trimmed).toFixed(2) };
}

function EditProductPricesForm({
  products,
  onClose,
  onSaved,
}: {
  products: PriceEditableProduct[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState<
    Record<string, { price: string; cost: string }>
  >(() => {
    const initial: Record<string, { price: string; cost: string }> = {};
    for (const product of products) {
      initial[product.id] = {
        price: product.unitPrice ?? "",
        cost: product.saleCost ?? "",
      };
    }
    return initial;
  });
  const [reason, setReason] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const changedItems: Array<{
      id: string;
      unitPrice?: string | null;
      saleCost?: string | null;
    }> = [];

    for (const product of products) {
      const row = drafts[product.id] ?? { price: "", cost: "" };
      const parsedPrice = normalizePriceDraft(row.price);
      if (!parsedPrice.valid) {
        toast.error(`Invalid Price for "${product.name}"`);
        return;
      }
      const parsedCost = normalizePriceDraft(row.cost);
      if (!parsedCost.valid) {
        toast.error(`Invalid Cost for "${product.name}"`);
        return;
      }

      const currentPrice = normalizePriceDraft(product.unitPrice).normalized;
      const currentCost = normalizePriceDraft(product.saleCost).normalized;
      const priceChanged = currentPrice !== parsedPrice.normalized;
      const costChanged = currentCost !== parsedCost.normalized;

      if (priceChanged || costChanged) {
        changedItems.push({
          id: product.id,
          ...(priceChanged ? { unitPrice: parsedPrice.normalized } : {}),
          ...(costChanged ? { saleCost: parsedCost.normalized } : {}),
        });
      }
    }

    if (changedItems.length === 0) {
      toast.info("No Price or Cost values changed");
      return;
    }

    startTransition(async () => {
      const res = await updateCatalogPricesAction({
        items: changedItems,
        reason: reason.trim() || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Updated ${res.data.updatedCount} ${
          res.data.updatedCount === 1 ? "product" : "products"
        }`
      );
      onSaved();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="max-h-[45vh] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-border">
        {products.map((product) => {
          const draft = drafts[product.id] ?? { price: "", cost: "" };
          const priceCheck = normalizePriceDraft(draft.price);
          const costCheck = normalizePriceDraft(draft.cost);
          const pl =
            priceCheck.valid && costCheck.valid
              ? computeProfitLoss(priceCheck.normalized, costCheck.normalized)
              : null;

          return (
            <div
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-slate-900">
                    {product.name}
                  </span>
                  {product.badgeText ? (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {product.badgeText}
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500">
                  {product.subtitle ? `${product.subtitle} · ` : ""}
                  Price: <span className="tabular-nums text-slate-700">{product.unitPrice ? formatCurrency(product.unitPrice) : "—"}</span>
                  {" · "}
                  Cost: <span className="tabular-nums text-slate-700">{product.saleCost ? formatCurrency(product.saleCost) : "—"}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="space-y-0.5">
                  <span className="block text-[10px] font-medium text-slate-500">
                    Price (Get In)
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      $
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label={`Price (get in) for ${product.name}`}
                      value={draft.price}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [product.id]: {
                            ...(prev[product.id] ?? { price: "", cost: "" }),
                            price: e.target.value,
                          },
                        }))
                      }
                      placeholder="0.00"
                      className="h-8 w-24 pl-5 pr-2 text-right font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="block text-[10px] font-medium text-slate-500">
                    Cost (Sale)
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                      $
                    </span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      aria-label={`Cost (sale) for ${product.name}`}
                      value={draft.cost}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [product.id]: {
                            ...(prev[product.id] ?? { price: "", cost: "" }),
                            cost: e.target.value,
                          },
                        }))
                      }
                      placeholder="0.00"
                      className="h-8 w-24 pl-5 pr-2 text-right font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="min-w-[68px] space-y-0.5 text-right">
                  <span className="block text-[10px] font-medium text-slate-500">
                    Profit / Loss
                  </span>
                  <ProfitLossPill diff={pl} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <Label className="text-xs">Reason / Note (optional)</Label>
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Updated get-in price & sale cost"
          className="h-9 text-xs"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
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
          type="submit"
          size="sm"
          className="h-9 px-4 text-xs"
          disabled={pending}
        >
          Save Prices & Costs
        </Button>
      </div>
    </form>
  );
}

/** Shared modal for editing per-product Price (get in) and Cost (sale) for selected items. */
export function EditProductPricesDialog({
  open,
  products,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  products: PriceEditableProduct[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">
            Edit Price & Cost ({products.length})
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-slate-500">
          <strong>Price</strong> is the product get-in value and <strong>Cost</strong> is the sale value (shown in tables once deployed). Changes record in Manage → Log.
        </p>
        {open ? (
          <EditProductPricesForm
            key={products.map((p) => p.id).join(",")}
            products={products}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
