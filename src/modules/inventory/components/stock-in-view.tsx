"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Hash,
  Plus,
  RotateCcw,
  ScanBarcode,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { BarcodeScannerDialog } from "@/components/shared/barcode-scanner-dialog";
import {
  CatalogCombobox,
  type ComboboxOption,
} from "@/components/shared/catalog-combobox";
import { PageHeader } from "@/components/shared/page-palette";
import { SpecificationsEditor } from "@/components/shared/specifications-editor";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildItemSpecsValue,
  extractSpecMetaFields,
} from "@/lib/spec-lines";
import { cn } from "@/lib/utils";
import {
  createInlineCatalogItemAction,
  createInlineLocationAction,
  createLookupOptionAction,
  stockInAction,
  updateItemSerialPrefixAction,
} from "@/modules/inventory/inventory.actions";
import {
  buildStockInDraftHash,
  hasStockInDraftContent,
  parseStockInDraft,
  STOCK_IN_DRAFT_STORAGE_KEY,
  type StockInDraftData,
} from "@/modules/inventory/stock-in-draft";

// Toggle to true to show the "Save & Add Another" button again
const SHOW_SAVE_AND_ADD_ANOTHER = false;

interface CatalogOption {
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
  supplierId?: string | null;
}

interface SupplierOption {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
}

interface LookupRecord {
  id: string;
  code: string;
  label: string;
}

export function StockInView({
  items: initialItems,
  locations: initialLocations,
  suppliers = [],
  existingSerials: initialExistingSerials = [],
  lookups: initialLookups,
  initialCategory,
}: {
  balances?: Array<{ itemId: string; locationId: string; quantity: number }>;
  items: CatalogOption[];
  locations: Array<{ id: string; code: string; name: string }>;
  suppliers?: SupplierOption[];
  existingSerials?: string[];
  lookups: {
    categories: LookupRecord[];
    brands: LookupRecord[];
    units?: LookupRecord[];
  };
  initialCategory?: string;
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const firstFieldRef = useRef<HTMLButtonElement | null>(null);

  // Stateful catalog lists (updated immediately when user creates inline options)
  const [items, setItems] = useState<CatalogOption[]>(initialItems);
  const [locations, setLocations] = useState(initialLocations);
  const [categories, setCategories] = useState<LookupRecord[]>(
    initialLookups.categories
  );
  const [brands, setBrands] = useState<LookupRecord[]>(initialLookups.brands);
  const [knownSerials, setKnownSerials] = useState<string[]>(
    initialExistingSerials
  );

  const defaultLoc =
    initialLocations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")
      ?.id ??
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
  const [saleCost, setSaleCost] = useState(matchedItem?.saleCost ?? "");
  const [quantity, setQuantity] = useState("1");
  const [locationId, setLocationId] = useState(defaultLoc);
  const [supplierId, setSupplierId] = useState(matchedItem?.supplierId ?? "");
  const [note, setNote] = useState("");
  const [specs, setSpecs] = useState(() =>
    matchedItem ? buildItemSpecsValue(matchedItem) : "",
  );
  const [unitCost, setUnitCost] = useState(matchedItem?.unitCost ?? "");
  const [showExtraDetails, setShowExtraDetails] = useState(false);

  // Fast Prefix + 3-char Serial entry inside Section 2
  const [serialList, setSerialList] = useState<string[]>([]);
  const [serialPrefix, setSerialPrefix] = useState(matchedItem?.serialPrefix ?? "");
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixDraft, setPrefixDraft] = useState(matchedItem?.serialPrefix ?? "");
  const [serialDraft, setSerialDraft] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const serialInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-saved browser draft state (mirrors /deployments/new)
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const draftHydratedRef = useRef(false);
  const lastSavedHashRef = useRef("");
  const skipNextAutoSaveRef = useRef(false);
  const submittedRef = useRef(false);

  function buildDraftSnapshot(): StockInDraftData {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      itemId,
      categoryCode,
      brand,
      model,
      unitPrice,
      saleCost,
      unitCost,
      quantity,
      locationId,
      supplierId,
      note,
      specs,
      showExtraDetails,
      serialPrefix,
      serialList,
    };
  }

  function clearStoredDraft() {
    try {
      window.localStorage.removeItem(STOCK_IN_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setDraftSavedAt(null);
    skipNextAutoSaveRef.current = true;
  }

  // Hydrate saved draft once on initial mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active || draftHydratedRef.current) return;
      try {
        const raw = window.localStorage.getItem(STOCK_IN_DRAFT_STORAGE_KEY);
        const draft = parseStockInDraft(raw);
        if (draft) {
          const matchedDraftItem = draft.itemId
            ? items.find((i) => i.id === draft.itemId)
            : undefined;
          const matchesExplicitCategory =
            !initialCategory ||
            matchedDraftItem?.category === initialCategory ||
            draft.categoryCode === initialCategory;

          if (matchesExplicitCategory) {
            const nextItem = matchedDraftItem ?? matchedItem;
            const nextLocationId =
              draft.locationId &&
              locations.some((l) => l.id === draft.locationId)
                ? draft.locationId
                : defaultLoc;

            if (nextItem) {
              setItemId(nextItem.id);
            }
            if (draft.categoryCode) setCategoryCode(draft.categoryCode);
            setBrand(draft.brand);
            setModel(draft.model);
            setUnitPrice(draft.unitPrice);
            setSaleCost(draft.saleCost);
            setUnitCost(draft.unitCost);
            setQuantity(draft.quantity || "1");
            setLocationId(nextLocationId);
            if (
              draft.supplierId &&
              suppliers.some((s) => s.id === draft.supplierId)
            ) {
              setSupplierId(draft.supplierId);
            } else {
              setSupplierId(nextItem?.supplierId ?? "");
            }
            setNote(draft.note);
            setSpecs(draft.specs);
            setShowExtraDetails(draft.showExtraDetails);
            setSerialPrefix(draft.serialPrefix);
            setPrefixDraft(draft.serialPrefix);
            setSerialList(draft.serialList);

            const resolvedDraft: StockInDraftData = {
              ...draft,
              itemId: nextItem?.id ?? "",
              locationId: nextLocationId,
              quantity: draft.quantity || "1",
            };
            lastSavedHashRef.current = buildStockInDraftHash(resolvedDraft);
            setDraftSavedAt(draft.updatedAt);

            const existingUpper = new Set(
              initialExistingSerials.map((s) => s.trim().toUpperCase()),
            );
            const conflictCount = draft.serialList.filter((sn) =>
              existingUpper.has(sn.trim().toUpperCase()),
            ).length;
            if (conflictCount > 0) {
              toast.warning(
                `Restored draft with ${conflictCount} serial(s) already in stock`,
              );
            }
            return;
          }
        }
        lastSavedHashRef.current = buildStockInDraftHash(buildDraftSnapshot());
      } catch {
        // Ignore storage read errors
      } finally {
        draftHydratedRef.current = true;
      }
    });
    return () => {
      active = false;
    };
    // Hydrate saved draft once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save any changes before final save so navigating away never loses work
  useEffect(() => {
    if (!draftHydratedRef.current || submittedRef.current) return;
    const payload = buildDraftSnapshot();
    const contentHash = buildStockInDraftHash(payload);
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      lastSavedHashRef.current = contentHash;
      return;
    }
    if (contentHash === lastSavedHashRef.current) return;
    lastSavedHashRef.current = contentHash;
    try {
      window.localStorage.setItem(
        STOCK_IN_DRAFT_STORAGE_KEY,
        JSON.stringify(payload),
      );
      queueMicrotask(() => {
        setDraftSavedAt(payload.updatedAt);
      });
    } catch {
      // Ignore storage quota errors
    }
  });

  function handleSaveDraftNow() {
    const payload = buildDraftSnapshot();
    const contentHash = buildStockInDraftHash(payload);
    try {
      window.localStorage.setItem(
        STOCK_IN_DRAFT_STORAGE_KEY,
        JSON.stringify(payload),
      );
      lastSavedHashRef.current = contentHash;
      setDraftSavedAt(payload.updatedAt);
      toast.success("Saved stock-in draft");
    } catch {
      toast.error("Could not save draft in browser storage");
    }
  }

  function handleClearDraft() {
    clearStoredDraft();
    setItemId(matchedItem?.id ?? "");
    setCategoryCode(
      matchedItem?.categoryLabel ||
        matchedItem?.category ||
        initialCategory ||
        "MINI_PC",
    );
    setBrand(matchedItem?.brand ?? "KOOMPI");
    setModel(matchedItem?.model ?? "");
    setUnitPrice(matchedItem?.unitPrice ?? "");
    setSaleCost(matchedItem?.saleCost ?? "");
    setUnitCost(matchedItem?.unitCost ?? "");
    setQuantity("1");
    setLocationId(defaultLoc);
    setSupplierId(matchedItem?.supplierId ?? "");
    setNote("");
    setSpecs(matchedItem ? buildItemSpecsValue(matchedItem) : "");
    setShowExtraDetails(false);
    setSerialPrefix(matchedItem?.serialPrefix ?? "");
    setPrefixDraft(matchedItem?.serialPrefix ?? "");
    setShowPrefixEditor(false);
    setSerialList([]);
    setSerialDraft("");
    toast.success("Cleared saved draft");
  }

  const existingSerialSet = useMemo(
    () => new Set(knownSerials.map((s) => s.trim())),
    [knownSerials]
  );

  const selectedItem = items.find((i) => i.id === itemId);
  const isSerialized = selectedItem?.trackingMode === "SERIALIZED";
  const selectedLocation = locations.find((l) => l.id === locationId);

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
      setSaleCost(found.saleCost ?? "");
      setUnitCost(found.unitCost ?? "");
      setSpecs(buildItemSpecsValue(found));
      setSupplierId(found.supplierId ?? "");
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

  async function handleCreateLocation(name: string): Promise<ComboboxOption | null> {
    const res = await createInlineLocationAction({ name });
    if (!res.ok) {
      toast.error(res.error);
      throw new Error(res.error);
    }
    const created = res.data;
    setLocations((prev) => [...prev, created]);
    toast.success(`Location "${created.name}" added`);
    return { value: created.id, label: created.name };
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
      specs: specs || null,
      uom: "pcs",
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
    toast.success(`Item "${created.name}" created`);
    return {
      value: created.id,
      label: created.name,
      sublabel: created.trackingMode === "SERIALIZED" ? "Serialized" : "Bulk",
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
      const metaSpecs =
        selectedItem.category === "MINI_PC"
          ? extractSpecMetaFields(specs)
          : { cpu: null, ram: null, storage: null, os: null };
      const res = await stockInAction({
        itemId: selectedItem.id,
        locationId,
        supplierId: supplierId || null,
        unitCost: unitCost || null,
        unitPrice: unitPrice || null,
        saleCost: saleCost || null,
        note,
        quantity: isSerialized ? undefined : Number(quantity),
        serialNumbers: isSerialized ? serialList : undefined,
        brand: brand || null,
        model: model || null,
        ...metaSpecs,
        specs: specs || null,
        remark: note || null,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        `Added +${res.data.count} of ${selectedItem.name} to ${selectedLocation?.name ?? "stock"}`
      );

      if (isSerialized && serialList.length > 0) {
        setKnownSerials((prev) => [...prev, ...serialList]);
      }

      const trimmedPrice = unitPrice.trim();
      const trimmedCost = saleCost.trim();
      if (trimmedPrice || trimmedCost) {
        const nextPrice = trimmedPrice ? Number(trimmedPrice).toFixed(2) : null;
        const nextCost = trimmedCost ? Number(trimmedCost).toFixed(2) : null;
        setItems((prev) =>
          prev.map((item) =>
            item.id === selectedItem.id
              ? {
                  ...item,
                  ...(nextPrice ? { unitPrice: nextPrice } : {}),
                  ...(nextCost ? { saleCost: nextCost } : {}),
                }
              : item
          )
        );
      }

      if (addAnother) {
        clearStoredDraft();
        setSerialList([]);
        setSerialDraft("");
        setQuantity("1");
        setNote("");
        requestAnimationFrame(() => {
          firstFieldRef.current?.focus();
        });
      } else {
        submittedRef.current = true;
        clearStoredDraft();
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

  const locationOptions: ComboboxOption[] = useMemo(
    () =>
      locations.map((loc) => ({
        value: loc.id,
        label: loc.name,
        sublabel: loc.code,
      })),
    [locations]
  );

  const showClearDraft =
    Boolean(draftSavedAt) ||
    hasStockInDraftContent({
      serialList,
      quantity,
      note,
      unitCost,
      showExtraDetails,
    });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-2.5 md:space-y-4">
      <PageHeader
        title="Stock In"
        backHref="/inventory"
        mobileBackOnly
        badge={
          draftSavedAt ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/15 sm:px-2 sm:text-[11px]">
              <BookmarkCheck className="h-3 w-3" />
              Saved
            </span>
          ) : null
        }
        actions={
          <div className="flex flex-nowrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 rounded-lg border-slate-200/90 bg-white px-2 text-[11.5px] text-slate-700 hover:bg-slate-50 sm:h-8.5 sm:gap-1.5 sm:px-2.5 sm:text-xs"
              onClick={handleSaveDraftNow}
              disabled={pending}
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span className="sm:hidden">Draft</span>
              <span className="hidden sm:inline">Save Draft</span>
            </Button>
            {showClearDraft ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Clear draft"
                className="h-8 gap-1 rounded-lg px-2 text-xs text-slate-500 hover:text-rose-600 sm:h-8.5"
                onClick={handleClearDraft}
                disabled={pending}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </Button>
            ) : null}
            <Link
              href="/product"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 gap-1 rounded-lg border-slate-200/90 bg-white px-2 text-[11.5px] font-medium text-slate-700 shadow-none hover:bg-slate-50 sm:h-8.5 sm:gap-1.5 sm:px-3 sm:text-xs",
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="sm:hidden">Lists</span>
              <span className="hidden sm:inline">Manage Lists</span>
            </Link>
          </div>
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
        }}
        className="mb-14 space-y-5 rounded-2xl bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] sm:p-5 md:mb-0 md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0"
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
                  onCreateNew={canManageInventory ? handleCreateItem : undefined}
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
                  onCreateNew={canManageInventory ? handleCreateCategory : undefined}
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
                  onCreateNew={canManageInventory ? handleCreateBrand : undefined}
                  testId="stock-in-brand-combobox"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="stock-in-model" className="text-xs font-medium">
                  Model
                </Label>
                <Input
                  id="stock-in-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Model / Variant"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="stock-in-buy-cost" className="text-xs font-medium">
                  Buy Cost ($)
                </Label>
                <Input
                  id="stock-in-buy-cost"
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
                <Label htmlFor="stock-in-sale-price" className="text-xs font-medium">
                  Sale Price ($)
                </Label>
                <Input
                  id="stock-in-sale-price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={saleCost}
                  onChange={(e) => setSaleCost(e.target.value)}
                  placeholder="0.00"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <SpecificationsEditor
              value={specs}
              onChange={setSpecs}
              label="Specifications"
            />
          </div>

          {/* Section 2: Count, Serials & Location */}
          <div className="space-y-3 border-t border-border/70 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              {isSerialized
                ? "2. Location & Serial Numbers"
                : "2. Quantity & Location"}
            </h3>

            <div
              className={cn(
                "grid gap-3",
                isSerialized ? "sm:grid-cols-2" : "sm:grid-cols-3",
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
                <Label className="text-xs font-medium">Location</Label>
                <CatalogCombobox
                  value={locationId}
                  onValueChange={setLocationId}
                  options={locationOptions}
                  fieldLabel="Location"
                  placeholder="Select location..."
                  onCreateNew={canManageInventory ? handleCreateLocation : undefined}
                  testId="stock-in-location-combobox"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-medium">
                    Supplier{" "}
                    <span className="font-normal text-slate-400">(optional)</span>
                  </Label>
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
                  options={suppliers.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sublabel:
                      [s.contactName, s.phone].filter(Boolean).join(" · ") ||
                      undefined,
                  }))}
                  fieldLabel="Supplier"
                  placeholder="Direct / no supplier"
                  searchPlaceholder="Search supplier..."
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
                        ? `Type last 3 chars (e.g. 098) → ${serialPrefix.trim()}098`
                        : "Type or paste S/Ns, or set a default prefix."}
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
                    disabled={!selectedItem || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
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
                      disabled={pending || !canManageInventory}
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
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Scan barcode or upload image"
                    title="Scan barcode or upload image"
                    className="h-9 shrink-0 gap-1.5 border-sky-200 bg-sky-50/70 px-3 text-xs font-medium text-sky-800 hover:bg-sky-100 hover:text-sky-900"
                    disabled={!selectedItem || !locationId || pending}
                    onClick={() => setScannerOpen(true)}
                  >
                    <ScanBarcode className="h-3.5 w-3.5" />
                    <span>Scan</span>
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
                Details (Remark)
              </button>

              {showExtraDetails ? (
                <div className="mt-2 rounded-xl border border-border/80 bg-slate-50/60 p-3">
                  <div className="space-y-1">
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

          {/* Footer Action Bar (sticky frosted bar above bottom tab bar on mobile) */}
          <div className="ios-glass-bar fixed inset-x-0 bottom-[calc(52px+env(safe-area-inset-bottom))] z-20 flex flex-row items-center gap-2 border-t border-black/[0.08] bg-white/85 px-3 py-2.5 backdrop-blur-2xl backdrop-saturate-[190%] md:static md:inset-auto md:bottom-auto md:justify-between md:border-t md:border-slate-200/80 md:bg-transparent md:px-0 md:py-0 md:pt-4 md:backdrop-blur-none">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-10 rounded-xl bg-slate-100/80 px-4 text-[13px] font-medium text-slate-700 hover:bg-slate-200/70 md:h-9 md:w-auto md:rounded-lg md:bg-transparent md:px-3 md:text-xs md:text-slate-600"
              onClick={() => router.push("/inventory")}
            >
              Cancel
            </Button>

            <div className="flex flex-1 flex-row items-center justify-end gap-2 md:flex-none">
              {SHOW_SAVE_AND_ADD_ANOTHER ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 flex-1 text-xs md:h-9 md:w-auto md:flex-none"
                  disabled={
                    pending ||
                    !canManageInventory ||
                    !selectedItem ||
                    conflictingSerials.length > 0 ||
                    incomingCount < 1
                  }
                  title={
                    !canManageInventory
                      ? "Admin or Warehouse role required"
                      : undefined
                  }
                  onClick={() => submitStockIn(true)}
                >
                  Save & Add Another
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-10 flex-1 rounded-xl text-[13px] font-semibold md:h-9 md:w-auto md:flex-none md:rounded-lg md:text-xs"
                disabled={
                  pending ||
                  !canManageInventory ||
                  !selectedItem ||
                  conflictingSerials.length > 0 ||
                  incomingCount < 1
                }
                title={
                  !canManageInventory
                    ? "Admin or Warehouse role required"
                    : undefined
                }
                onClick={() => submitStockIn(false)}
              >
                Save & Close ({incomingCount})
              </Button>
            </div>
          </div>
        </form>

        <BarcodeScannerDialog
          open={scannerOpen}
          onOpenChange={setScannerOpen}
          itemName={selectedItem?.name ?? "Item"}
          locationName={selectedLocation?.name}
          existingSerials={existingSerialSet}
          queuedSerials={serialList}
          onQueueSerial={(serial) => {
            setSerialList((prev) =>
              prev.some((s) => s.toUpperCase() === serial.toUpperCase())
                ? prev
                : [...prev, serial],
            );
          }}
          onRemoveSerial={(serial) => {
            setSerialList((prev) => prev.filter((item) => item !== serial));
          }}
          onClearAll={() => setSerialList([])}
          onFinalAddAll={() => {
            setScannerOpen(false);
            submitStockIn(false);
          }}
          submitting={pending}
        />
    </div>
  );
}
