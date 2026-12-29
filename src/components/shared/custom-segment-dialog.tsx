"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StyledSelect } from "@/components/shared/styled-select";
import { cn } from "@/lib/utils";
import type {
  DeploymentSegmentRecord,
  DeploymentSegmentTypeValue,
  SegmentSlotMatchTypeValue,
} from "@/modules/deployments/custom-segments";
import { upsertDeploymentSegmentAction } from "@/modules/settings/settings.actions";

export interface SegmentCatalogItemOption {
  id: string;
  name: string;
  category: string;
  categoryLabel: string | null;
  trackingMode: string;
}

export interface SegmentCategoryOption {
  code: string;
  label: string;
}

interface SlotDraft {
  label: string;
  matchType: SegmentSlotMatchTypeValue;
  matchValue: string;
  quantityPerSet: string;
}

function buildInitialSlots(
  editing: DeploymentSegmentRecord | null | undefined,
  catalogItems: SegmentCatalogItemOption[],
  categories: SegmentCategoryOption[],
): SlotDraft[] {
  if (editing && editing.slots.length > 0) {
    return editing.slots.map((s) => ({
      label: s.label,
      matchType: s.matchType,
      matchValue: s.matchValue,
      quantityPerSet: String(s.quantityPerSet),
    }));
  }
  const firstItem = catalogItems[0];
  if (firstItem) {
    return [
      {
        label: firstItem.name,
        matchType: "ITEM",
        matchValue: firstItem.id,
        quantityPerSet: "1",
      },
    ];
  }
  const firstCat = categories[0];
  return [
    {
      label: firstCat?.label ?? "Equipment",
      matchType: "CATEGORY",
      matchValue: firstCat?.code ?? "",
      quantityPerSet: "1",
    },
  ];
}

function CustomSegmentDialogInner({
  editing,
  categories,
  catalogItems,
  onClose,
  onSaved,
}: {
  editing?: DeploymentSegmentRecord | null;
  categories: SegmentCategoryOption[];
  catalogItems: SegmentCatalogItemOption[];
  onClose: () => void;
  onSaved: (segment: DeploymentSegmentRecord) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(editing?.name ?? "");
  const [deliveryTitle, setDeliveryTitle] = useState(
    editing?.deliveryTitle ?? "",
  );
  const [segmentType, setSegmentType] = useState<DeploymentSegmentTypeValue>(
    editing?.segmentType ?? "ITEM",
  );
  const [defaultSetPrice, setDefaultSetPrice] = useState(
    editing?.defaultSetPrice ?? "",
  );
  const [active, setActive] = useState(editing?.active ?? true);
  const [slots, setSlots] = useState<SlotDraft[]>(() =>
    buildInitialSlots(editing, catalogItems, categories),
  );

  const itemSelectOptions = catalogItems.map((item) => ({
    value: item.id,
    label: item.name,
  }));
  const categorySelectOptions = categories.map((cat) => ({
    value: cat.code,
    label: cat.label,
  }));

  function handleSlotChange(idx: number, patch: Partial<SlotDraft>) {
    setSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== idx) return slot;
        const next: SlotDraft = { ...slot, ...patch };
        if (patch.matchType && patch.matchType !== slot.matchType) {
          if (patch.matchType === "ITEM") {
            const first = catalogItems[0];
            next.matchValue = first?.id ?? "";
            if (!patch.label) next.label = first?.name ?? slot.label;
          } else {
            const first = categories[0];
            next.matchValue = first?.code ?? "";
            if (!patch.label) next.label = first?.label ?? slot.label;
          }
        } else if (patch.matchValue && !patch.label) {
          const matchedLabel =
            next.matchType === "ITEM"
              ? catalogItems.find((i) => i.id === patch.matchValue)?.name
              : categories.find((c) => c.code === patch.matchValue)?.label;
          if (matchedLabel && (!slot.label || idx === 0)) {
            next.label = matchedLabel;
          }
        }
        return next;
      }),
    );
  }

  function handleAddSlot() {
    const firstItem = catalogItems[0];
    setSlots((prev) => [
      ...prev,
      {
        label: firstItem?.name ?? "Component",
        matchType: firstItem ? "ITEM" : "CATEGORY",
        matchValue: firstItem?.id ?? categories[0]?.code ?? "",
        quantityPerSet: "1",
      },
    ]);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const visibleSlots = segmentType === "ITEM" ? slots.slice(0, 1) : slots;
    if (visibleSlots.some((s) => !s.matchValue.trim())) {
      toast.error("Select a product or category for every slot");
      return;
    }

    startTransition(async () => {
      const res = await upsertDeploymentSegmentAction({
        ...(editing ? { id: editing.id } : {}),
        name: name.trim(),
        deliveryTitle: deliveryTitle.trim() || name.trim(),
        segmentType,
        defaultSetPrice:
          segmentType === "SET" && defaultSetPrice.trim()
            ? defaultSetPrice.trim()
            : null,
        active,
        slots: visibleSlots.map((s) => ({
          label: s.label.trim() || name.trim(),
          matchType: s.matchType,
          matchValue: s.matchValue,
          quantityPerSet:
            segmentType === "SET"
              ? Math.max(1, Math.floor(Number(s.quantityPerSet) || 1))
              : 1,
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        editing
          ? `Updated segment "${res.data.name}"`
          : `Added segment "${res.data.name}"`,
      );
      onSaved(res.data);
      onClose();
    });
  }

  const activeSlots = segmentType === "ITEM" ? slots.slice(0, 1) : slots;

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Segment Name *</Label>
          <Input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Smart TV, Solar Kit, UPS..."
            className="h-9 text-xs"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Delivery Note Title</Label>
          <Input
            value={deliveryTitle}
            onChange={(e) => setDeliveryTitle(e.target.value)}
            placeholder={name.trim() || "Same as Segment Name"}
            className="h-9 text-xs"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">Segment Type</Label>
          <div className="flex rounded-lg border border-border bg-slate-50 p-0.5">
            {(
              [
                { value: "ITEM", label: "Single Item / Category" },
                { value: "SET", label: "Bundled Set" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSegmentType(opt.value)}
                className={cn(
                  "flex-1 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                  segmentType === opt.value
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {segmentType === "SET" ? (
          <div className="space-y-1">
            <Label className="text-xs">
              Default Set Price $ (Optional)
            </Label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={defaultSetPrice}
              onChange={(e) => setDefaultSetPrice(e.target.value)}
              placeholder="Auto-sum from items if blank"
              className="h-9 font-mono text-xs"
            />
          </div>
        ) : (
          <div className="flex items-end pb-1 text-[11px] text-slate-500">
            Picks 1+ units from stock using the product&apos;s Sale Price.
          </div>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-slate-800">
            {segmentType === "SET"
              ? "Set Components (Per 1 Set)"
              : "Matching Product / Category"}
          </Label>
          {segmentType === "SET" ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={handleAddSlot}
              className="h-7 text-[11px]"
            >
              <Plus className="h-3 w-3" />
              Add Component
            </Button>
          ) : null}
        </div>

        <div className="space-y-2">
          {activeSlots.map((slot, idx) => {
            const valueOptions =
              slot.matchType === "ITEM"
                ? itemSelectOptions
                : categorySelectOptions;
            return (
              <div
                key={idx}
                className={cn(
                  "grid gap-2 rounded-lg border border-slate-200 bg-white p-2.5",
                  segmentType === "SET"
                    ? "sm:grid-cols-[1fr_115px_1.3fr_64px_auto]"
                    : "sm:grid-cols-[125px_1fr]",
                )}
              >
                {segmentType === "SET" ? (
                  <div className="space-y-1">
                    <span className="text-[10.5px] font-medium text-slate-500">
                      Label
                    </span>
                    <Input
                      required
                      value={slot.label}
                      onChange={(e) =>
                        handleSlotChange(idx, { label: e.target.value })
                      }
                      placeholder="e.g. Router"
                      className="h-8 text-xs"
                    />
                  </div>
                ) : null}

                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-slate-500">
                    Match By
                  </span>
                  <StyledSelect
                    value={slot.matchType}
                    onValueChange={(val) =>
                      handleSlotChange(idx, {
                        matchType: val as SegmentSlotMatchTypeValue,
                      })
                    }
                    options={[
                      { value: "ITEM", label: "Product Item" },
                      { value: "CATEGORY", label: "Category" },
                    ]}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <span className="text-[10.5px] font-medium text-slate-500">
                    {slot.matchType === "ITEM" ? "Product" : "Category"}
                  </span>
                  <StyledSelect
                    value={slot.matchValue}
                    onValueChange={(val) =>
                      handleSlotChange(idx, { matchValue: val })
                    }
                    options={valueOptions}
                    placeholder="Select..."
                    className="h-8 text-xs"
                  />
                </div>

                {segmentType === "SET" ? (
                  <div className="space-y-1">
                    <span className="text-[10.5px] font-medium text-slate-500">
                      Qty/Set
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={slot.quantityPerSet}
                      onChange={(e) =>
                        handleSlotChange(idx, {
                          quantityPerSet: e.target.value,
                        })
                      }
                      className="h-8 text-right font-mono text-xs"
                    />
                  </div>
                ) : null}

                {segmentType === "SET" ? (
                  <div className="flex items-end justify-end">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      disabled={activeSlots.length <= 1}
                      onClick={() =>
                        setSlots((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      aria-label="Remove component"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {editing ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-slate-700 md:min-h-0 md:gap-2">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="h-5 w-5 rounded border-slate-300 md:h-4 md:w-4"
          />
          Show in New Deployment Step 2
        </label>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={pending}
          className="h-9 px-4 text-xs"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={pending}
          className="h-9 px-4 text-xs"
        >
          {pending ? "Saving..." : editing ? "Save Segment" : "Create Segment"}
        </Button>
      </div>
    </form>
  );
}

/** Shared modal for creating or editing custom deployment segments. */
export function CustomSegmentDialog({
  open,
  onOpenChange,
  editing,
  categories,
  catalogItems,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: DeploymentSegmentRecord | null;
  categories: SegmentCategoryOption[];
  catalogItems: SegmentCatalogItemOption[];
  onSaved: (segment: DeploymentSegmentRecord) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            {editing
              ? `Edit Segment · ${editing.name}`
              : "New Deployment Segment"}
          </DialogTitle>
        </DialogHeader>
        {open ? (
          <CustomSegmentDialogInner
            key={editing?.id ?? "new-segment"}
            editing={editing}
            categories={categories}
            catalogItems={catalogItems}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
