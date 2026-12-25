"use client";

import {
  useMemo,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { Hash, PackagePlus, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  CatalogCombobox,
  type ComboboxOption,
} from "@/components/shared/catalog-combobox";
import { Badge } from "@/components/ui/badge";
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
import { buildItemSpecsValue, extractSpecMetaFields } from "@/lib/spec-lines";
import { cn } from "@/lib/utils";
import {
  createInlineCatalogItemAction,
  stockInAction,
} from "@/modules/inventory/inventory.actions";

export interface QuickStockItemOption {
  id: string;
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
}

export interface QuickStockPreset {
  itemId?: string;
  category?: string;
  hint?: string;
  trackingMode?: "SERIALIZED" | "BULK";
  title?: string;
}

interface QuickStockInDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: QuickStockItemOption[];
  locations: Array<{ id: string; code: string; name: string }>;
  categories: Array<{ code: string; label: string }>;
  existingSerials?: string[];
  preset?: QuickStockPreset | null;
  onStockAdded?: (info: {
    itemId: string;
    itemName: string;
    count: number;
    serialNumbers: string[];
  }) => void;
}

function findMatchingItem(
  items: QuickStockItemOption[],
  preset?: QuickStockPreset | null
): QuickStockItemOption | undefined {
  if (!preset) return items[0];
  if (preset.itemId) {
    const byId = items.find((i) => i.id === preset.itemId);
    if (byId) return byId;
  }
  const hint = preset.hint?.trim().toLowerCase();
  const cat = preset.category?.trim().toUpperCase();

  if (hint) {
    const byHint = items.find((i) => {
      const hay = `${i.name} ${i.model ?? ""} ${i.categoryLabel ?? ""}`.toLowerCase();
      if (!hay.includes(hint)) return false;
      if (preset.trackingMode && i.trackingMode !== preset.trackingMode) {
        return false;
      }
      return true;
    });
    if (byHint) return byHint;
  }

  if (cat) {
    const byCat = items.find((i) => {
      const matchesCat =
        i.category.toUpperCase() === cat ||
        (i.categoryLabel ?? "").toUpperCase() === cat;
      if (!matchesCat) return false;
      if (preset.trackingMode && i.trackingMode !== preset.trackingMode) {
        return false;
      }
      return true;
    });
    if (byCat) return byCat;
  }

  return items[0];
}

function QuickStockInBody({
  items: initialItems,
  locations,
  categories,
  existingSerials,
  preset,
  onClose,
  onStockAdded,
}: {
  items: QuickStockItemOption[];
  locations: Array<{ id: string; code: string; name: string }>;
  categories: Array<{ code: string; label: string }>;
  existingSerials: string[];
  preset?: QuickStockPreset | null;
  onClose: () => void;
  onStockAdded?: QuickStockInDialogProps["onStockAdded"];
}) {
  const [pending, startTransition] = useTransition();
  const [items, setItems] = useState<QuickStockItemOption[]>(initialItems);
  const [knownSerials, setKnownSerials] = useState<string[]>(existingSerials);

  const defaultLoc = useMemo(
    () =>
      locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
      locations[0]?.id ??
      "",
    [locations]
  );

  const initialMatched = useMemo(
    () => findMatchingItem(initialItems, preset),
    [initialItems, preset]
  );

  const [itemId, setItemId] = useState(() => initialMatched?.id ?? "");
  const [locationId, setLocationId] = useState(() => defaultLoc);
  const [quantity, setQuantity] = useState("1");
  const [serialList, setSerialList] = useState<string[]>([]);
  const [serialDraft, setSerialDraft] = useState("");
  const [note, setNote] = useState("");
  const [unitPrice, setUnitPrice] = useState(
    () => initialMatched?.unitPrice ?? ""
  );
  const [saleCost, setSaleCost] = useState(
    () => initialMatched?.saleCost ?? ""
  );

  const [createItemMode, setCreateItemMode] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemModel, setNewItemModel] = useState("");
  const [newItemCategory, setNewItemCategory] = useState(
    () =>
      preset?.category ?? categories[0]?.code ?? initialMatched?.category ?? "OTHER"
  );
  const [newItemTracking, setNewItemTracking] = useState<"SERIALIZED" | "BULK">(
    () =>
      preset?.trackingMode ??
      (preset?.category === "MINI_PC" || preset?.category === "MONITOR"
        ? "SERIALIZED"
        : initialMatched?.trackingMode === "BULK"
          ? "BULK"
          : "SERIALIZED")
  );

  const serialInputRef = useRef<HTMLInputElement | null>(null);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === itemId),
    [items, itemId]
  );
  const isSerialized = selectedItem?.trackingMode === "SERIALIZED";
  const existingSerialSet = useMemo(
    () => new Set(knownSerials.map((s) => s.trim())),
    [knownSerials]
  );
  const conflictingSerials = serialList.filter((sn) =>
    existingSerialSet.has(sn)
  );
  const serialPrefix = selectedItem?.serialPrefix?.trim() ?? "";

  const itemOptions: ComboboxOption[] = useMemo(
    () =>
      items.map((item) => ({
        value: item.id,
        label: item.model ? `${item.name} (${item.model})` : item.name,
        sublabel: `${(item.categoryLabel || item.category).replaceAll("_", " ")} · ${item.trackingMode === "SERIALIZED" ? "With S/N" : "Bulk"}`,
      })),
    [items]
  );

  function handleSelectItem(nextId: string) {
    setItemId(nextId);
    setSerialList([]);
    setSerialDraft("");
    const found = items.find((i) => i.id === nextId);
    if (found) {
      setUnitPrice(found.unitPrice ?? "");
      setSaleCost(found.saleCost ?? "");
    }
  }

  function resolveSerialToken(rawToken: string): string {
    const clean = rawToken.trim();
    if (!clean) return "";
    if (!serialPrefix) return clean;
    if (clean.toUpperCase().startsWith(serialPrefix.toUpperCase())) {
      return clean;
    }
    return `${serialPrefix}${clean}`;
  }

  function addSerialTokens(rawText: string) {
    const tokens = rawText
      .split(/[\r\n,;\s]+/)
      .map((t) => resolveSerialToken(t))
      .filter(Boolean);
    if (tokens.length === 0) return;

    const existingInQueue = new Set(serialList);
    const additions: string[] = [];
    let dupes = 0;

    for (const token of tokens) {
      if (existingInQueue.has(token)) {
        dupes += 1;
        continue;
      }
      existingInQueue.add(token);
      additions.push(token);
    }

    if (additions.length > 0) {
      setSerialList((prev) => [...prev, ...additions]);
    }
    if (dupes > 0) {
      toast.warning(`Skipped ${dupes} duplicate serial(s)`);
    }
    setSerialDraft("");
  }

  function handleSerialInputChange(rawValue: string) {
    if (/[\r\n,;\s]/.test(rawValue)) {
      addSerialTokens(rawValue);
      return;
    }
    const trimmed = rawValue.trim();
    if (
      serialPrefix &&
      trimmed.length === 3 &&
      !serialPrefix.toUpperCase().startsWith(trimmed.toUpperCase())
    ) {
      addSerialTokens(trimmed);
      return;
    }
    setSerialDraft(rawValue);
  }

  function handleSerialKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === "," || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (serialDraft.trim()) {
        addSerialTokens(serialDraft);
      }
    }
  }

  function handleSerialPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    if (!pasted) return;
    if (
      /[\r\n,;\s]/.test(pasted) ||
      (serialPrefix && pasted.trim().length === 3)
    ) {
      e.preventDefault();
      addSerialTokens(pasted);
    }
  }

  function handleCreateProduct() {
    if (newItemName.trim().length < 2) {
      toast.error("Enter an item name");
      return;
    }
    const matchedCat = categories.find((c) => c.code === newItemCategory);
    startTransition(async () => {
      const res = await createInlineCatalogItemAction({
        name: newItemName.trim(),
        categoryCode: newItemCategory,
        categoryLabel: matchedCat?.label ?? newItemCategory,
        model: newItemModel.trim() || null,
        uom: "pcs",
        trackingMode: newItemTracking,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const created: QuickStockItemOption = {
        ...res.data,
        minStockLevel: 0,
      };
      setItems((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      setItemId(created.id);
      setSerialList([]);
      setSerialDraft("");
      setUnitPrice("");
      setSaleCost("");
      setCreateItemMode(false);
      toast.success(`Created "${created.name}". Now add quantity or serials.`);
      requestAnimationFrame(() => serialInputRef.current?.focus());
    });
  }

  function handleSubmit() {
    if (!selectedItem) {
      toast.error("Select an item first");
      return;
    }
    if (!locationId) {
      toast.error("Select a stock location");
      return;
    }

    let finalSerials = serialList;
    if (isSerialized && serialDraft.trim()) {
      const resolved = resolveSerialToken(serialDraft);
      if (resolved && !finalSerials.includes(resolved)) {
        finalSerials = [...finalSerials, resolved];
        setSerialList(finalSerials);
        setSerialDraft("");
      }
    }

    if (isSerialized) {
      if (finalSerials.length === 0) {
        toast.error("Enter at least 1 serial number");
        return;
      }
      const conflicts = finalSerials.filter((sn) => existingSerialSet.has(sn));
      if (conflicts.length > 0) {
        toast.error(
          `Serial already in stock: ${conflicts.slice(0, 3).join(", ")}`
        );
        return;
      }
    } else {
      const parsedQty = Math.floor(Number(quantity) || 0);
      if (parsedQty < 1) {
        toast.error("Enter quantity of at least 1");
        return;
      }
    }

    startTransition(async () => {
      const metaSpecs =
        selectedItem.category === "MINI_PC"
          ? extractSpecMetaFields(buildItemSpecsValue(selectedItem))
          : { cpu: null, ram: null, storage: null, os: null };

      const res = await stockInAction({
        itemId: selectedItem.id,
        locationId,
        unitCost: selectedItem.unitCost || null,
        unitPrice: unitPrice.trim() || null,
        saleCost: saleCost.trim() || null,
        note: note.trim() || undefined,
        quantity: isSerialized ? undefined : Math.floor(Number(quantity) || 1),
        serialNumbers: isSerialized ? finalSerials : undefined,
        brand: selectedItem.brand || null,
        model: selectedItem.model || null,
        ...metaSpecs,
        specs: buildItemSpecsValue(selectedItem) || null,
        remark: note.trim() || null,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      if (isSerialized && finalSerials.length > 0) {
        setKnownSerials((prev) => [...prev, ...finalSerials]);
      }

      const locName =
        locations.find((l) => l.id === locationId)?.name ?? "stock";
      toast.success(
        `Added +${res.data.count} ${selectedItem.name} to ${locName}`
      );
      onStockAdded?.({
        itemId: selectedItem.id,
        itemName: selectedItem.name,
        count: res.data.count,
        serialNumbers: isSerialized ? finalSerials : [],
      });
      onClose();
    });
  }

  return (
    <div className="space-y-3.5 text-xs">
      {createItemMode ? (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-slate-900">
              Create Missing Product
            </p>
            <button
              type="button"
              onClick={() => setCreateItemMode(false)}
              className="text-[11px] text-slate-500 hover:text-slate-800"
            >
              Back to list
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Item Name *</Label>
              <Input
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="e.g. KOOMPI Content Server / Projector"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <Select
                value={newItemCategory}
                onValueChange={(v) => v && setNewItemCategory(v)}
              >
                <SelectTrigger className="h-8 bg-white text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Model / Size</Label>
              <Input
                value={newItemModel}
                onChange={(e) => setNewItemModel(e.target.value)}
                placeholder="e.g. 24-inch / Pro"
                className="h-8 bg-white text-xs"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs">Tracking</Label>
              <div className="flex gap-1.5">
                {(
                  [
                    { value: "SERIALIZED", label: "Serialized (S/N)" },
                    { value: "BULK", label: "Bulk Quantity" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setNewItemTracking(mode.value)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                      newItemTracking === mode.value
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-600"
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="xs"
              onClick={handleCreateProduct}
              disabled={pending}
              className="h-7 px-3"
            >
              Create &amp; Select
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">Product Item *</Label>
              <button
                type="button"
                onClick={() => setCreateItemMode(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 hover:underline"
              >
                <Plus className="h-3 w-3" />
                New Product
              </button>
            </div>
            <CatalogCombobox
              value={itemId}
              onValueChange={handleSelectItem}
              options={itemOptions}
              fieldLabel="Product"
              placeholder="Select item to stock in..."
              searchPlaceholder="Search item or model..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Stock Location *</Label>
              <Select
                value={locationId}
                onValueChange={(v) => v && setLocationId(v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue>
                    {locations.find((l) => l.id === locationId)?.name ??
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

            {!isSerialized ? (
              <div className="space-y-1">
                <Label className="text-xs">Quantity *</Label>
                <Input
                  type="number"
                  min={1}
                  max={10000}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">Added S/Ns</Label>
                <div className="flex h-8 items-center rounded-lg border bg-slate-50 px-3 font-mono text-xs font-semibold text-slate-800">
                  {serialList.length} unit
                  {serialList.length === 1 ? "" : "s"} queued
                </div>
              </div>
            )}
          </div>

          {isSerialized ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">
                  Serial Numbers *{" "}
                  <span className="font-normal text-muted-foreground">
                    (Enter, Space, or Paste list)
                  </span>
                </Label>
                {serialPrefix ? (
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                    <Hash className="h-2.5 w-2.5" />
                    Prefix: {serialPrefix}
                  </span>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Input
                  ref={serialInputRef}
                  value={serialDraft}
                  onChange={(e) => handleSerialInputChange(e.target.value)}
                  onKeyDown={handleSerialKeyDown}
                  onPaste={handleSerialPaste}
                  placeholder={
                    serialPrefix
                      ? `Type last 3 chars or full S/N (${serialPrefix}...)`
                      : "Type or paste S/N..."
                  }
                  className="h-8 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 px-2.5 text-xs"
                  onClick={() => addSerialTokens(serialDraft)}
                  disabled={!serialDraft.trim()}
                >
                  Add
                </Button>
              </div>

              {conflictingSerials.length > 0 ? (
                <p className="text-[11px] font-medium text-rose-600">
                  Already in stock: {conflictingSerials.join(", ")}
                </p>
              ) : null}

              {serialList.length > 0 ? (
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-lg border bg-slate-50/70 p-2">
                  {serialList.map((sn) => {
                    const isConflict = existingSerialSet.has(sn);
                    return (
                      <Badge
                        key={sn}
                        variant="secondary"
                        className={cn(
                          "gap-1 border pr-1 font-mono text-[11px]",
                          isConflict
                            ? "border-rose-300 bg-rose-50 text-rose-700"
                            : "border-slate-200 bg-white text-slate-800"
                        )}
                      >
                        {sn}
                        <button
                          type="button"
                          onClick={() =>
                            setSerialList((prev) =>
                              prev.filter((s) => s !== sn)
                            )
                          }
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Buy Price ($)</Label>
              <Input
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="Optional"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Sale Price ($)</Label>
              <Input
                value={saleCost}
                onChange={(e) => setSaleCost(e.target.value)}
                placeholder="Optional"
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Note</Label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional"
                className="h-8 text-xs"
              />
            </div>
          </div>
        </>
      )}

      <div className="flex items-center justify-between gap-2 border-t pt-2.5">
        <p className="text-[11px] text-muted-foreground">
          Your selected deployment items stay untouched.
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          {!createItemMode ? (
            <Button
              type="button"
              size="sm"
              className="h-8 px-3 text-xs"
              onClick={handleSubmit}
              disabled={
                pending || !selectedItem || conflictingSerials.length > 0
              }
            >
              {pending ? "Saving..." : "Save to Stock"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function QuickStockInDialog({
  open,
  onOpenChange,
  items,
  locations,
  categories,
  existingSerials = [],
  preset,
  onStockAdded,
}: QuickStockInDialogProps) {
  const formKey = `${open ? "open" : "closed"}:${preset?.category ?? ""}:${preset?.hint ?? ""}:${preset?.trackingMode ?? ""}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm">
            <PackagePlus className="h-4 w-4 text-sky-600" />
            <span>{preset?.title ?? "Quick Stock In"}</span>
          </DialogTitle>
        </DialogHeader>
        {open ? (
          <QuickStockInBody
            key={formKey}
            items={items}
            locations={locations}
            categories={categories}
            existingSerials={existingSerials}
            preset={preset}
            onClose={() => onOpenChange(false)}
            onStockAdded={onStockAdded}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
