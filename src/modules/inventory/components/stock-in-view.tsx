"use client";

import {
  useMemo,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Hash,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  CatalogCombobox,
  type ComboboxOption,
} from "@/components/shared/catalog-combobox";
import { PageHeader, SurfaceSection } from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency } from "@/lib/utils";
import {
  createInlineCatalogItemAction,
  createInlineLocationAction,
  createLookupOptionAction,
  stockInAction,
  updateItemSerialPrefixAction,
} from "@/modules/inventory/inventory.actions";

interface CatalogOption {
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
}

interface LookupRecord {
  id: string;
  code: string;
  label: string;
}

export function StockInView({
  balances,
  items: initialItems,
  locations: initialLocations,
  existingSerials: initialExistingSerials = [],
  lookups: initialLookups,
  initialCategory,
}: {
  balances: Array<{ itemId: string; locationId: string; quantity: number }>;
  items: CatalogOption[];
  locations: Array<{ id: string; code: string; name: string }>;
  existingSerials?: string[];
  lookups: {
    categories: LookupRecord[];
    brands: LookupRecord[];
    units: LookupRecord[];
  };
  initialCategory?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const firstFieldRef = useRef<HTMLButtonElement | null>(null);

  // Stateful catalog lists (updated immediately when user creates inline options)
  const [items, setItems] = useState<CatalogOption[]>(initialItems);
  const [locations, setLocations] = useState(initialLocations);
  const [categories, setCategories] = useState<LookupRecord[]>(
    initialLookups.categories
  );
  const [brands, setBrands] = useState<LookupRecord[]>(initialLookups.brands);
  const [units, setUnits] = useState<LookupRecord[]>(initialLookups.units);
  const [knownSerials, setKnownSerials] = useState<string[]>(
    initialExistingSerials
  );

  const defaultLoc =
    initialLocations.find((l) => l.code === "HQ-STOCK")?.id ??
    initialLocations[0]?.id ??
    "";

  const matchedItem = initialCategory
    ? initialItems.find((i) => i.category === initialCategory)
    : initialItems[0];

  // Primary streamlined form fields matching Inventory table columns
  const [itemId, setItemId] = useState(matchedItem?.id ?? "");
  const [categoryCode, setCategoryCode] = useState(
    matchedItem?.categoryLabel || matchedItem?.category || initialCategory || "MINI_PC"
  );
  const [brand, setBrand] = useState(matchedItem?.brand ?? "KOOMPI");
  const [model, setModel] = useState(matchedItem?.model ?? "");
  const [unitPrice, setUnitPrice] = useState(matchedItem?.unitPrice ?? "");
  const [uom, setUom] = useState(matchedItem?.uom ?? "pcs");
  const [quantity, setQuantity] = useState("1");
  const [locationId, setLocationId] = useState(defaultLoc);
  const [note, setNote] = useState("");
  const [cpu, setCpu] = useState(matchedItem?.cpu ?? "");
  const [ram, setRam] = useState(matchedItem?.ram ?? "");
  const [storage, setStorage] = useState(matchedItem?.storage ?? "");
  const [os, setOs] = useState(matchedItem?.os ?? "");
  const [specs, setSpecs] = useState(matchedItem?.specs ?? "");
  const [unitCost, setUnitCost] = useState(matchedItem?.unitCost ?? "");
  const [showExtraDetails, setShowExtraDetails] = useState(false);

  // Fast Prefix + 3-char Serial entry inside Section 2
  const [serialList, setSerialList] = useState<string[]>([]);
  const [serialPrefix, setSerialPrefix] = useState(matchedItem?.serialPrefix ?? "");
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState(matchedItem?.serialPrefix ?? "");
  const [serialDraft, setSerialDraft] = useState("");
  const serialInputRef = useRef<HTMLInputElement | null>(null);

  const existingSerialSet = useMemo(
    () => new Set(knownSerials.map((s) => s.trim())),
    [knownSerials]
  );

  const selectedItem = items.find((i) => i.id === itemId);
  const isSerialized = selectedItem?.trackingMode === "SERIALIZED";
  const selectedLocation = locations.find((l) => l.id === locationId);

  const currentLocationStock = balances
    .filter((b) => b.itemId === selectedItem?.id && b.locationId === locationId)
    .reduce((sum, b) => sum + b.quantity, 0);

  const incomingCount = isSerialized
    ? serialList.length
    : Math.max(0, Number(quantity) || 0);

  const conflictingSerials = serialList.filter((sn) => existingSerialSet.has(sn));

  // Sync defaults cleanly when switching Item
  function handleSelectItem(nextItemId: string) {
    setItemId(nextItemId);
    setSerialList([]);
    setSerialDraft("");
    const found = items.find((i) => i.id === nextItemId);
    if (found) {
      setCategoryCode(found.categoryLabel || found.category);
      if (found.brand) setBrand(found.brand);
      setModel(found.model ?? "");
      setUnitPrice(found.unitPrice ?? "");
      setUnitCost(found.unitCost ?? "");
      setUom(found.uom || "pcs");
      setCpu(found.cpu ?? "");
      setRam(found.ram ?? "");
      setStorage(found.storage ?? "");
      setOs(found.os ?? "");
      setSpecs(found.specs ?? "");
      const savedPrefix = found.serialPrefix ?? "";
      setSerialPrefix(savedPrefix);
      setPrefixDraft(savedPrefix);
      setShowPrefixEditor(false);
    }
  }

  // Inline Catalog Creators (Persisted to DB + Auto-selected)
  async function handleCreateCategory(label: string): Promise<ComboboxOption | null> {
    const res = await createLookupOptionAction({
      kind: "CATEGORY",
      label,
    });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setCategories((prev) =>
      [...prev, created].sort((a, b) => a.label.localeCompare(b.label))
    );
    toast.success(`Category "${created.label}" added`);
    return { value: created.code, label: created.label };
  }

  async function handleCreateBrand(label: string): Promise<ComboboxOption | null> {
    const res = await createLookupOptionAction({
      kind: "BRAND",
      label,
    });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setBrands((prev) =>
      [...prev, created].sort((a, b) => a.label.localeCompare(b.label))
    );
    toast.success(`Brand "${created.label}" added`);
    return { value: created.label, label: created.label };
  }

  async function handleCreateUnit(label: string): Promise<ComboboxOption | null> {
    const res = await createLookupOptionAction({
      kind: "UNIT",
      label,
    });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setUnits((prev) =>
      [...prev, created].sort((a, b) => a.label.localeCompare(b.label))
    );
    toast.success(`Unit "${created.label}" added`);
    return { value: created.code, label: created.label };
  }

  async function handleCreateLocation(name: string): Promise<ComboboxOption | null> {
    const res = await createInlineLocationAction({ name });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setLocations((prev) => [...prev, created]);
    toast.success(`Location "${created.name}" added`);
    return { value: created.id, label: created.name, sublabel: created.code };
  }

  async function handleCreateItem(name: string): Promise<ComboboxOption | null> {
    const activeCatOption = categories.find(
      (c) => c.code === categoryCode || c.label === categoryCode
    );
    const tracking =
      categoryCode === "MINI_PC" || categoryCode === "MONITOR"
        ? "SERIALIZED"
        : "BULK";

    const res = await createInlineCatalogItemAction({
      name,
      categoryCode: activeCatOption?.code ?? categoryCode,
      categoryLabel: activeCatOption?.label ?? categoryCode,
      brand: brand || null,
      model: model || null,
      uom: uom || "pcs",
      trackingMode: tracking,
    });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setItems((prev) =>
      [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
    );
    toast.success(`Item "${created.name}" created (${created.sku})`);
    return {
      value: created.id,
      label: created.name,
      sublabel: `${created.sku} · ${created.trackingMode === "SERIALIZED" ? "Serialized" : "Bulk"}`,
    };
  }

  // Serial entry helpers (Prefix + auto-add 3 chars)
  function resolveSerialToken(rawToken: string): string {
    const clean = rawToken.trim();
    if (!clean) return "";
    const activePrefix = serialPrefix.trim();
    if (!activePrefix) return clean;
    if (clean.toUpperCase().startsWith(activePrefix.toUpperCase())) {
      return clean;
    }
    return `${activePrefix}${clean}`;
  }

  function addSerialTokens(rawText: string) {
    const tokens = rawText
      .split(/[\r\n,;\s]+/)
      .map((t) => resolveSerialToken(t))
      .filter(Boolean);

    if (tokens.length === 0) return;

    const existingInQueue = new Set(serialList);
    const additions: string[] = [];
    let skippedDupes = 0;

    for (const token of tokens) {
      if (existingInQueue.has(token)) {
        skippedDupes++;
        continue;
      }
      existingInQueue.add(token);
      additions.push(token);
    }

    if (additions.length > 0) {
      setSerialList((prev) => [...prev, ...additions]);
    }
    if (skippedDupes > 0) {
      toast.warning(`Skipped ${skippedDupes} duplicate serial(s) already in list`);
    }
    setSerialDraft("");
  }

  function handleSerialInputChange(rawValue: string) {
    if (/[\r\n,;\s]/.test(rawValue)) {
      addSerialTokens(rawValue);
      return;
    }

    const activePrefix = serialPrefix.trim();
    const trimmed = rawValue.trim();
    if (
      activePrefix &&
      trimmed.length === 3 &&
      !activePrefix.toUpperCase().startsWith(trimmed.toUpperCase())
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
    if (/[\r\n,;\s]/.test(pasted) || (serialPrefix.trim() && pasted.trim().length === 3)) {
      e.preventDefault();
      addSerialTokens(pasted);
    }
  }

  function handleSaveDefaultPrefix() {
    if (!selectedItem) return;
    const cleanPrefix = prefixDraft.trim();
    startTransition(async () => {
      const res = await updateItemSerialPrefixAction({
        itemId: selectedItem.id,
        serialPrefix: cleanPrefix || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const saved = res.data.serialPrefix ?? "";
      setSerialPrefix(saved);
      setPrefixDraft(saved);
      setItems((prev) =>
        prev.map((item) =>
          item.id === selectedItem.id ? { ...item, serialPrefix: saved || null } : item
        )
      );
      setShowPrefixEditor(false);
      toast.success(
        saved
          ? `Default S/N prefix "${saved}" saved for ${selectedItem.name}`
          : `Cleared default S/N prefix for ${selectedItem.name}`
      );
      requestAnimationFrame(() => serialInputRef.current?.focus());
    });
  }

  function submitStockIn(addAnother: boolean) {
    if (!selectedItem) {
      toast.error("Please select or add an item first");
      return;
    }
    if (isSerialized && conflictingSerials.length > 0) {
      toast.error(
        `Remove existing serial(s) before saving: ${conflictingSerials
          .slice(0, 3)
          .join(", ")}`
      );
      return;
    }

    startTransition(async () => {
      const res = await stockInAction({
        itemId: selectedItem.id,
        locationId,
        unitCost: unitCost || null,
        unitPrice: unitPrice || null,
        note,
        quantity: isSerialized ? undefined : Number(quantity),
        serialNumbers: isSerialized ? serialList : undefined,
        brand: brand || null,
        model: model || null,
        cpu: selectedItem.category === "MINI_PC" ? cpu || null : null,
        ram: selectedItem.category === "MINI_PC" ? ram || null : null,
        storage:
          selectedItem.category === "MINI_PC" ? storage || null : null,
        os: selectedItem.category === "MINI_PC" ? os || null : null,
        specs: selectedItem.category !== "MINI_PC" ? specs || null : null,
        remark: note || null,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        `Added +${res.data.count} ${uom || "pcs"} of ${selectedItem.name} to ${selectedLocation?.name ?? "stock"}`
      );

      if (isSerialized && serialList.length > 0) {
        setKnownSerials((prev) => [...prev, ...serialList]);
      }

      if (addAnother) {
        setSerialList([]);
        setSerialDraft("");
        setQuantity("1");
        setNote("");
        requestAnimationFrame(() => {
          firstFieldRef.current?.focus();
        });
      } else {
        router.push("/inventory");
      }
    });
  }

  const itemOptions: ComboboxOption[] = useMemo(
    () =>
      items.map((item) => ({
        value: item.id,
        label: item.name,
        sublabel:
          item.trackingMode === "SERIALIZED" ? "With S/N" : "Bulk qty",
      })),
    [items]
  );

  const categoryOptions: ComboboxOption[] = useMemo(() => {
    const map = new Map<string, ComboboxOption>();
    for (const c of categories) {
      map.set(c.code, { value: c.code, label: c.label });
    }
    if (categoryCode && !map.has(categoryCode)) {
      map.set(categoryCode, { value: categoryCode, label: categoryCode });
    }
    return Array.from(map.values());
  }, [categories, categoryCode]);

  const brandOptions: ComboboxOption[] = useMemo(() => {
    const map = new Map<string, ComboboxOption>();
    for (const b of brands) {
      map.set(b.label, { value: b.label, label: b.label });
    }
    if (brand && !map.has(brand)) {
      map.set(brand, { value: brand, label: brand });
    }
    return Array.from(map.values());
  }, [brands, brand]);

  const unitOptions: ComboboxOption[] = useMemo(() => {
    const map = new Map<string, ComboboxOption>();
    for (const u of units) {
      map.set(u.code, { value: u.code, label: u.label });
    }
    if (uom && !map.has(uom)) {
      map.set(uom, { value: uom, label: uom });
    }
    return Array.from(map.values());
  }, [units, uom]);

  const locationOptions: ComboboxOption[] = useMemo(
    () =>
      locations.map((loc) => ({
        value: loc.id,
        label: loc.name,
        sublabel: loc.code,
      })),
    [locations]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock In"
        subtitle="Add new items to HQ stock fast"
        backHref="/inventory"
        actions={
          <Link
            href="/settings/stock-lists"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-8.5 gap-1.5 text-xs text-slate-600"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Manage Lists
          </Link>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
          className="clay-surface space-y-5 rounded-2xl border border-white/80 p-5 lg:col-span-3"
        >
          {/* Section 1: Item, Model & Table Specs */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                1. Item & Specs
              </h3>
              {selectedItem ? (
                <StatusBadge
                  value={selectedItem.trackingMode}
                  label={isSerialized ? "With S/N" : "Bulk Qty"}
                />
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs font-medium">Item</Label>
                <CatalogCombobox
                  triggerRef={firstFieldRef}
                  autoFocus
                  value={itemId}
                  onValueChange={handleSelectItem}
                  options={itemOptions}
                  fieldLabel="Item"
                  placeholder="Select or add item..."
                  onCreateNew={handleCreateItem}
                  testId="stock-in-item-combobox"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Category</Label>
                <CatalogCombobox
                  value={categoryCode}
                  onValueChange={setCategoryCode}
                  options={categoryOptions}
                  fieldLabel="Category"
                  placeholder="Select category..."
                  onCreateNew={handleCreateCategory}
                  testId="stock-in-category-combobox"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Brand</Label>
                <CatalogCombobox
                  value={brand}
                  onValueChange={setBrand}
                  options={brandOptions}
                  fieldLabel="Brand"
                  placeholder="Brand..."
                  onCreateNew={handleCreateBrand}
                  testId="stock-in-brand-combobox"
                />
              </div>
            </div>

            {(selectedItem?.category ?? categoryCode) === "MINI_PC" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Model</Label>
                    <Input
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="e.g. KOOMPI Mini v2"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Price (Get In $)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={unitPrice}
                      onChange={(e) => setUnitPrice(e.target.value)}
                      placeholder="0.00"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">CPU</Label>
                    <Input
                      value={cpu}
                      onChange={(e) => setCpu(e.target.value)}
                      placeholder="N150"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">RAM</Label>
                    <Input
                      value={ram}
                      onChange={(e) => setRam(e.target.value)}
                      placeholder="16GB"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-medium">Storage</Label>
                    <Input
                      value={storage}
                      onChange={(e) => setStorage(e.target.value)}
                      placeholder="256GB"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Model</Label>
                  <Input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g. KOOMPI Monitor 24in"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium">Price (Get In $)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="0.00"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-medium">
                    {(selectedItem?.category ?? categoryCode) === "MONITOR"
                      ? "Display Specs"
                      : "Specs"}
                  </Label>
                  <Input
                    value={specs}
                    onChange={(e) => setSpecs(e.target.value)}
                    placeholder={
                      (selectedItem?.category ?? categoryCode) === "MONITOR"
                        ? "e.g. 22-inch FHD IPS 75Hz"
                        : "e.g. Full-size USB / 800x300mm"
                    }
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Count, Serials & Location */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {isSerialized
                ? "2. Unit, Location & Serial Numbers"
                : "2. Quantity, Unit & Location"}
            </h3>

            <div
              className={cn(
                "grid gap-3",
                isSerialized ? "sm:grid-cols-2" : "sm:grid-cols-3"
              )}
            >
              {!isSerialized ? (
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Qty</Label>
                  <Input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="1"
                    className="h-9 font-mono text-xs"
                  />
                </div>
              ) : null}

              <div className="space-y-1">
                <Label className="text-xs font-medium">Unit</Label>
                <CatalogCombobox
                  value={uom}
                  onValueChange={setUom}
                  options={unitOptions}
                  fieldLabel="Unit"
                  placeholder="pcs"
                  onCreateNew={handleCreateUnit}
                  testId="stock-in-unit-combobox"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Location</Label>
                <CatalogCombobox
                  value={locationId}
                  onValueChange={setLocationId}
                  options={locationOptions}
                  fieldLabel="Location"
                  placeholder="Select location..."
                  onCreateNew={handleCreateLocation}
                  testId="stock-in-location-combobox"
                />
              </div>
            </div>

            {isSerialized ? (
              <div className="space-y-2.5 rounded-xl border border-border/80 bg-slate-50/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="quick-serial-input"
                        className="text-xs font-semibold text-slate-900"
                      >
                        Quick S/N Entry
                      </Label>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                          serialList.length > 0
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200/70 text-slate-600"
                        )}
                      >
                        {serialList.length} S/N added
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {serialPrefix.trim()
                        ? `Type just the last 3 characters (e.g. 098) — adds ${serialPrefix.trim()}098 automatically.`
                        : "Set a default prefix to type just the last 3 characters, or enter full S/Ns."}
                    </p>
                  </div>

                  <Button
                    type="button"
                    size="xs"
                    variant={showPrefixEditor || serialPrefix.trim() ? "secondary" : "outline"}
                    onClick={() => {
                      setPrefixDraft(serialPrefix);
                      setShowPrefixEditor((v) => !v);
                    }}
                    disabled={!selectedItem}
                  >
                    <Hash className="h-3 w-3" />
                    {serialPrefix.trim()
                      ? `Default: ${serialPrefix.trim()}`
                      : "Set Default Prefix"}
                  </Button>
                </div>

                {showPrefixEditor ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2">
                    <Label
                      htmlFor="default-prefix-input"
                      className="shrink-0 text-xs font-medium text-sky-900"
                    >
                      Default Prefix
                    </Label>
                    <Input
                      id="default-prefix-input"
                      autoFocus
                      value={prefixDraft}
                      onChange={(e) => setPrefixDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveDefaultPrefix();
                        }
                      }}
                      placeholder="e.g. KMPMINI26000"
                      className="h-8 w-52 bg-white font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="xs"
                      disabled={pending}
                      onClick={handleSaveDefaultPrefix}
                    >
                      <Check className="h-3 w-3" />
                      Save Default
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => setShowPrefixEditor(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : null}

                <div className="flex items-center gap-2">
                  <div className="flex flex-1 items-center overflow-hidden rounded-xl border border-input bg-white focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
                    {serialPrefix.trim() ? (
                      <span className="shrink-0 border-r border-slate-200 bg-slate-100/90 px-2.5 py-2 font-mono text-xs font-semibold text-slate-700 select-none">
                        {serialPrefix.trim()}
                      </span>
                    ) : null}
                    <Input
                      id="quick-serial-input"
                      ref={serialInputRef}
                      value={serialDraft}
                      onChange={(e) => handleSerialInputChange(e.target.value)}
                      onKeyDown={handleSerialKeyDown}
                      onPaste={handleSerialPaste}
                      placeholder={
                        serialPrefix.trim()
                          ? "Last 3 chars (e.g. 098, 051, 037)..."
                          : "Type or scan S/N (press Enter)..."
                      }
                      className="h-9 border-0 bg-transparent font-mono text-xs shadow-none focus-visible:ring-0"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 px-3.5 text-xs"
                    disabled={!serialDraft.trim()}
                    onClick={() => addSerialTokens(serialDraft)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>

                {serialList.length > 0 ? (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        Added:{" "}
                        <strong className="font-mono text-slate-900">
                          {serialList.length}
                        </strong>
                        {conflictingSerials.length > 0 ? (
                          <span className="ml-2 font-medium text-rose-600">
                            · {conflictingSerials.length} already in stock
                          </span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSerialList([])}
                        className="text-rose-600 hover:underline"
                      >
                        Clear all
                      </button>
                    </div>

                    <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                      {serialList.map((sn) => {
                        const exists = existingSerialSet.has(sn);
                        return (
                          <span
                            key={sn}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[11px] font-medium",
                              exists
                                ? "border-rose-200 bg-rose-50 text-rose-700"
                                : "border-slate-200 bg-white text-slate-800"
                            )}
                          >
                            {sn}
                            {exists ? (
                              <span className="font-sans text-[10px] font-semibold">
                                (exists)
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={() =>
                                setSerialList((prev) => prev.filter((item) => item !== sn))
                              }
                              className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                              aria-label={`Remove ${sn}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div>
              <button
                type="button"
                onClick={() => setShowExtraDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800"
              >
                {showExtraDetails ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                Details (OS & Remark)
              </button>

              {showExtraDetails ? (
                <div className="mt-2 grid gap-3 rounded-xl border border-border/80 bg-slate-50/60 p-3 sm:grid-cols-2">
                  {(selectedItem?.category ?? categoryCode) === "MINI_PC" ? (
                    <div className="space-y-1">
                      <Label className="text-xs font-medium">OS</Label>
                      <Input
                        value={os}
                        onChange={(e) => setOs(e.target.value)}
                        placeholder="KOOMPI OS"
                        className="h-9 bg-white text-xs"
                      />
                    </div>
                  ) : null}
                  <div
                    className={cn(
                      "space-y-1",
                      (selectedItem?.category ?? categoryCode) !== "MINI_PC" &&
                        "sm:col-span-2"
                    )}
                  >
                    <Label className="text-xs font-medium">Remark</Label>
                    <Input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Saved in View > Details (optional)..."
                      className="h-9 bg-white text-xs"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 text-xs"
              onClick={() => router.push("/inventory")}
            >
              Cancel
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                disabled={
                  pending ||
                  !selectedItem ||
                  conflictingSerials.length > 0 ||
                  incomingCount < 1
                }
                onClick={() => submitStockIn(true)}
              >
                Save & Add Another
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 text-xs"
                disabled={
                  pending ||
                  !selectedItem ||
                  conflictingSerials.length > 0 ||
                  incomingCount < 1
                }
                onClick={() => submitStockIn(false)}
              >
                Save & Close ({incomingCount} {uom || "pcs"})
              </Button>
            </div>
          </div>
        </form>

        {/* Live Stock Summary Card */}
        <SurfaceSection
          title="Stock Summary"
          className="lg:sticky lg:top-5 lg:col-span-2"
        >
          {selectedItem ? (
            <div className="space-y-3 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Item / Model</span>
                  <span className="truncate text-right font-semibold text-slate-900">
                    {selectedItem.name}
                    {model ? ` · ${model}` : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Category</span>
                  <span className="font-medium">
                    {categoryOptions.find((c) => c.value === categoryCode)
                      ?.label ?? categoryCode}
                  </span>
                </div>
                {(selectedItem.category === "MINI_PC"
                  ? [cpu, ram, storage].some(Boolean)
                  : Boolean(specs)) ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-muted-foreground">
                      {selectedItem.category === "MONITOR"
                        ? "Display Specs"
                        : "Specs"}
                    </span>
                    <span className="truncate text-right font-mono text-slate-700">
                      {selectedItem.category === "MINI_PC"
                        ? [cpu, ram, storage].filter(Boolean).join(" / ")
                        : specs}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Price</span>
                  <span className="font-mono font-medium">
                    {unitPrice ? formatCurrency(unitPrice) : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge value="IN_STOCK" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Location</span>
                  <span className="font-medium">
                    {selectedLocation?.name ?? "—"}
                  </span>
                </div>
                {note ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-muted-foreground">Remark</span>
                    <span className="truncate text-slate-600">{note}</span>
                  </div>
                ) : null}
              </div>

              {isSerialized && serialList.length > 0 ? (
                <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                  <span className="text-[11px] font-medium text-muted-foreground">
                    Serials Ready ({serialList.length})
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {serialList.slice(0, 4).map((sn) => (
                      <span
                        key={sn}
                        className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-700"
                      >
                        {sn}
                      </span>
                    ))}
                    {serialList.length > 4 ? (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500">
                        +{serialList.length - 4} more
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">In Stock Now</span>
                  <span className="font-mono tabular-nums">
                    {currentLocationStock} {uom || selectedItem.uom}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Adding</span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    +{incomingCount} {uom || selectedItem.uom}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-slate-200/80 pt-2">
                  <span className="font-medium text-slate-700">New Total</span>
                  <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                    {currentLocationStock + incomingCount}{" "}
                    {uom || selectedItem.uom}
                  </span>
                </div>
                {unitPrice && incomingCount > 0 ? (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Batch Value</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      {formatCurrency(Number(unitPrice) * incomingCount)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Pick an item to preview stock details before saving.
            </p>
          )}
        </SurfaceSection>
      </div>
    </div>
  );
}
