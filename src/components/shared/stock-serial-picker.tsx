"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronsUpDown, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface StockSerialOption {
  id: string;
  serialNumber: string;
  status: string;
  locationName?: string | null;
  item: {
    id?: string;
    name: string;
    model?: string | null;
    category: string;
    categoryLabel?: string | null;
    unitPrice?: string | null;
    saleCost?: string | null;
    cpu?: string | null;
    ram?: string | null;
    storage?: string | null;
    specs?: string | null;
  };
}

export interface StockSerialGroup {
  key: string;
  label: string;
  subtitle: string | null;
  count: number;
}

export function getStockSerialVariantKey(opt: StockSerialOption): string {
  const id = opt.item.id?.trim();
  if (id) return id;
  return `${opt.item.name.trim().toLowerCase()}::${(opt.item.model ?? "").trim().toLowerCase()}`;
}

export function getStockSerialVariantDisplayLabel(
  opt: StockSerialOption,
  sharedNameAcrossGroups: boolean
): { label: string; subtitle: string | null } {
  const name = opt.item.name.trim();
  const model = opt.item.model?.trim() || null;
  if (sharedNameAcrossGroups && model) {
    return { label: model, subtitle: null };
  }
  return { label: name, subtitle: model };
}

/**
 * Groups in-stock serial options by distinct item/model variant so multi-model categories
 * (e.g. Monitor 24-inch / 23.8-inch / 21.5-inch) can be browsed cleanly on one side.
 */
export function buildStockSerialGroups(
  options: StockSerialOption[]
): StockSerialGroup[] {
  if (options.length === 0) return [];

  const buckets = new Map<
    string,
    { sample: StockSerialOption; count: number }
  >();
  const distinctNames = new Set<string>();

  for (const opt of options) {
    const key = getStockSerialVariantKey(opt);
    distinctNames.add(opt.item.name.trim().toLowerCase());
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      buckets.set(key, { sample: opt, count: 1 });
    }
  }

  const sharedNameAcrossGroups =
    buckets.size > 1 && distinctNames.size === 1;

  return Array.from(buckets.entries())
    .map(([key, entry]) => {
      const display = getStockSerialVariantDisplayLabel(
        entry.sample,
        sharedNameAcrossGroups
      );
      return {
        key,
        label: display.label,
        subtitle: display.subtitle,
        count: entry.count,
      };
    })
    .sort((a, b) =>
      `${a.label} ${a.subtitle ?? ""}`.localeCompare(
        `${b.label} ${b.subtitle ?? ""}`,
        undefined,
        { numeric: true, sensitivity: "base" }
      )
    );
}

interface StockSerialPickerProps {
  value: string[];
  onChange: (next: string[]) => void;
  options: StockSerialOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyStockText?: string;
  targetCount?: number;
  disabled?: boolean;
  testId?: string;
}

/**
 * Searchable multi-select dropdown strictly constrained to available in-stock serial numbers.
 * Automatically adds a left-side variant group filter when 2+ models exist in the same category.
 */
export function StockSerialPicker({
  value,
  onChange,
  options,
  placeholder = "Select S/N from stock...",
  searchPlaceholder = "Search S/N, item, or model...",
  emptyStockText = "No units in stock",
  targetCount,
  disabled,
  testId,
}: StockSerialPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeGroup, setActiveGroup] = useState<string>("ALL");
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const optionBySerial = useMemo(
    () => new Map(options.map((opt) => [opt.serialNumber, opt])),
    [options]
  );

  const selectedSet = useMemo(() => new Set(value), [value]);

  const unpickedOptions = useMemo(
    () => options.filter((opt) => !selectedSet.has(opt.serialNumber)),
    [options, selectedSet]
  );

  const allVariantGroups = useMemo(
    () => buildStockSerialGroups(options),
    [options]
  );
  const hasMultipleVariants = allVariantGroups.length >= 2;

  const groupCounts = useMemo(() => {
    const unpickedByGroup = new Map<string, number>();
    const pickedByGroup = new Map<string, number>();
    for (const opt of options) {
      const key = getStockSerialVariantKey(opt);
      if (selectedSet.has(opt.serialNumber)) {
        pickedByGroup.set(key, (pickedByGroup.get(key) ?? 0) + 1);
      } else {
        unpickedByGroup.set(key, (unpickedByGroup.get(key) ?? 0) + 1);
      }
    }
    return { unpickedByGroup, pickedByGroup };
  }, [options, selectedSet]);

  const groupLabelByKey = useMemo(
    () => new Map(allVariantGroups.map((g) => [g.key, g.label])),
    [allVariantGroups]
  );

  const resolvedActiveGroup = useMemo(() => {
    if (!hasMultipleVariants || activeGroup === "ALL") return "ALL";
    return allVariantGroups.some((g) => g.key === activeGroup)
      ? activeGroup
      : "ALL";
  }, [hasMultipleVariants, activeGroup, allVariantGroups]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unpickedOptions.filter((opt) => {
      if (
        resolvedActiveGroup !== "ALL" &&
        getStockSerialVariantKey(opt) !== resolvedActiveGroup
      ) {
        return false;
      }
      if (!q) return true;
      const sn = opt.serialNumber.toLowerCase();
      const name = opt.item.name.toLowerCase();
      const model = (opt.item.model ?? "").toLowerCase();
      const loc = (opt.locationName ?? "").toLowerCase();
      return (
        sn.includes(q) ||
        name.includes(q) ||
        model.includes(q) ||
        loc.includes(q)
      );
    });
  }, [unpickedOptions, resolvedActiveGroup, search]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setSearch("");
      setActiveIndex(0);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }

  function pickSerial(serialNumber: string) {
    if (selectedSet.has(serialNumber)) return;
    onChange([...value, serialNumber]);
    setSearch("");
    setActiveIndex(0);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  }

  function removeSerial(serialNumber: string) {
    onChange(value.filter((sn) => sn !== serialNumber));
  }

  function handleSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const highlighted = filtered[activeIndex] ?? filtered[0];
      if (highlighted) {
        pickSerial(highlighted.serialNumber);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const targetMatched =
    targetCount !== undefined && targetCount > 0 && value.length === targetCount;

  return (
    <div className="space-y-2" data-testid={testId}>
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger
          disabled={disabled || options.length === 0}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-white px-3 text-xs transition-colors outline-none",
            "hover:border-slate-300 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
            "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-muted-foreground"
          )}
        >
          <span className="truncate text-left">
            {options.length === 0
              ? emptyStockText
              : value.length > 0
                ? `${value.length} S/N picked (${unpickedOptions.length} left in stock)`
                : placeholder}
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            {targetCount !== undefined ? (
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                  targetMatched
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-slate-100 text-slate-600"
                )}
              >
                {value.length}/{targetCount}
              </span>
            ) : value.length > 0 ? (
              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
                {value.length}
              </span>
            ) : null}
            <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
          </span>
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Positioner
            align="start"
            sideOffset={4}
            className={cn(
              "z-50",
              hasMultipleVariants
                ? "w-[min(540px,92vw)] min-w-[300px]"
                : "w-[var(--anchor-width)] min-w-[300px]"
            )}
          >
            <Popover.Popup className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg outline-none">
              <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={searchPlaceholder}
                  className="h-6 w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="h-6 shrink-0 px-2 text-[11px] text-sky-700"
                  onClick={() => setOpen(false)}
                >
                  Done
                </Button>
              </div>

              <div
                className={cn(
                  hasMultipleVariants &&
                    "grid grid-cols-1 sm:grid-cols-[172px_1fr]"
                )}
              >
                {hasMultipleVariants ? (
                  <div className="max-h-36 overflow-y-auto border-b border-slate-100 bg-slate-50/75 p-1.5 sm:max-h-64 sm:border-r sm:border-b-0">
                    <p className="px-2 pb-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                      Groups
                    </p>
                    <div className="flex flex-wrap gap-1 sm:flex-col sm:flex-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveGroup("ALL");
                          setActiveIndex(0);
                          requestAnimationFrame(() =>
                            searchInputRef.current?.focus()
                          );
                        }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-medium transition-colors sm:w-full",
                          resolvedActiveGroup === "ALL"
                            ? "bg-slate-900 text-white"
                            : "text-slate-700 hover:bg-slate-200/70"
                        )}
                      >
                        <span className="truncate">All</span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 font-mono text-[10px]",
                            resolvedActiveGroup === "ALL"
                              ? "bg-white/20 text-white"
                              : "bg-white text-slate-600"
                          )}
                        >
                          {unpickedOptions.length}
                        </span>
                      </button>

                      {allVariantGroups.map((group) => {
                        const leftCount =
                          groupCounts.unpickedByGroup.get(group.key) ?? 0;
                        const pickedCount =
                          groupCounts.pickedByGroup.get(group.key) ?? 0;
                        const active = resolvedActiveGroup === group.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            onClick={() => {
                              setActiveGroup(group.key);
                              setActiveIndex(0);
                              requestAnimationFrame(() =>
                                searchInputRef.current?.focus()
                              );
                            }}
                            className={cn(
                              "flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors sm:w-full",
                              active
                                ? "bg-sky-600 font-semibold text-white"
                                : "font-medium text-slate-700 hover:bg-slate-200/70"
                            )}
                          >
                            <span className="min-w-0 truncate">
                              <span className="block truncate">{group.label}</span>
                              {group.subtitle ? (
                                <span
                                  className={cn(
                                    "block truncate text-[10px] font-normal",
                                    active ? "text-sky-100" : "text-slate-400"
                                  )}
                                >
                                  {group.subtitle}
                                </span>
                              ) : null}
                            </span>
                            <span className="flex shrink-0 items-center gap-1">
                              {pickedCount > 0 ? (
                                <span
                                  className={cn(
                                    "rounded px-1 py-0.5 font-mono text-[9.5px] font-semibold",
                                    active
                                      ? "bg-white/25 text-white"
                                      : "bg-sky-100 text-sky-700"
                                  )}
                                  title={`${pickedCount} picked`}
                                >
                                  ✓{pickedCount}
                                </span>
                              ) : null}
                              <span
                                className={cn(
                                  "rounded px-1.5 py-0.5 font-mono text-[10px]",
                                  active
                                    ? "bg-white/20 text-white"
                                    : "bg-white text-slate-600"
                                )}
                              >
                                {leftCount}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="max-h-60 overflow-y-auto p-1 sm:max-h-64">
                  {filtered.length === 0 ? (
                    <p className="px-2.5 py-4 text-center text-xs text-muted-foreground">
                      {unpickedOptions.length === 0
                        ? "All available stock serials have been selected."
                        : "No matching in-stock S/N found in this group."}
                    </p>
                  ) : (
                    filtered.map((opt, idx) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => pickSerial(opt.serialNumber)}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                          idx === activeIndex
                            ? "bg-sky-50 text-sky-950"
                            : "hover:bg-slate-50"
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono font-semibold text-slate-900">
                            {opt.serialNumber}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {opt.item.name}
                            {opt.item.model ? ` · ${opt.item.model}` : ""}
                            {opt.locationName ? ` · ${opt.locationName}` : ""}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium",
                            opt.status === "REFURBISHED"
                              ? "bg-sky-100/80 text-sky-700"
                              : "bg-emerald-50 text-emerald-700"
                          )}
                        >
                          {opt.status === "REFURBISHED" ? "Refurb" : "In Stock"}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {value.length > 0 ? (
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              Selected from stock ({value.length})
              {hasMultipleVariants ? (
                <span className="ml-1.5 text-slate-500">
                  ·{" "}
                  {allVariantGroups
                    .filter(
                      (g) => (groupCounts.pickedByGroup.get(g.key) ?? 0) > 0
                    )
                    .map(
                      (g) =>
                        `${g.label}: ${groupCounts.pickedByGroup.get(g.key)}`
                    )
                    .join(" · ")}
                </span>
              ) : null}
            </span>
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-slate-500 underline-offset-2 hover:text-rose-600 hover:underline"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {value.map((sn) => {
              const info = optionBySerial.get(sn);
              const variantLabel = info
                ? groupLabelByKey.get(getStockSerialVariantKey(info))
                : undefined;
              const title = info
                ? `${info.item.name}${info.item.model ? ` (${info.item.model})` : ""}`
                : sn;
              return (
                <Badge
                  key={sn}
                  variant="secondary"
                  title={title}
                  className="gap-1 border border-slate-200 bg-white pr-1 font-mono text-[11px] font-medium text-slate-800"
                >
                  <span>{sn}</span>
                  {hasMultipleVariants && variantLabel ? (
                    <span className="rounded bg-slate-100 px-1 py-0.2 font-sans text-[9.5px] font-medium text-slate-600">
                      {variantLabel}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Remove ${sn}`}
                    onClick={() => removeSerial(sn)}
                    className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface StockBulkOption {
  id: string;
  name: string;
  model?: string | null;
  category: string;
  categoryLabel?: string | null;
  uom: string;
  unitPrice?: string | null;
  saleCost?: string | null;
  specs?: string | null;
  storage?: string | null;
  hqQuantity: number;
}

interface StockBulkPickerProps {
  items: StockBulkOption[];
  selectedCounts: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  defaultQuantity?: number;
  testId?: string;
}

function getBulkGroupKey(item: StockBulkOption): string {
  return (item.categoryLabel?.trim() || item.category.replaceAll("_", " ")).trim();
}

/**
 * Searchable dropdown + quantity list strictly backed by bulk stock balances in HQ.
 * Groups items by category on the left when multiple categories are present.
 */
export function StockBulkPicker({
  items,
  selectedCounts,
  onChange,
  defaultQuantity = 1,
  testId,
}: StockBulkPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeGroup, setActiveGroup] = useState("ALL");
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedItems = useMemo(
    () => items.filter((item) => item.id in selectedCounts),
    [items, selectedCounts]
  );

  const categoryGroups = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = getBulkGroupKey(item);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [items]);

  const hasMultipleGroups = categoryGroups.length >= 2;
  const resolvedGroup = useMemo(() => {
    if (!hasMultipleGroups || activeGroup === "ALL") return "ALL";
    return categoryGroups.some((g) => g.key === activeGroup)
      ? activeGroup
      : "ALL";
  }, [hasMultipleGroups, activeGroup, categoryGroups]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (resolvedGroup !== "ALL" && getBulkGroupKey(item) !== resolvedGroup) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.model ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, resolvedGroup, search]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setSearch("");
      setActiveIndex(0);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }

  function addOrFocusItem(item: StockBulkOption) {
    if (item.hqQuantity <= 0) return;
    const current = Number(selectedCounts[item.id] ?? 0);
    if (current > 0) {
      setOpen(false);
      return;
    }
    const qty = Math.min(Math.max(1, defaultQuantity), item.hqQuantity);
    onChange({
      ...selectedCounts,
      [item.id]: String(qty),
    });
    setSearch("");
    setOpen(false);
  }

  function updateQuantity(item: StockBulkOption, rawValue: string) {
    if (rawValue === "") {
      onChange({ ...selectedCounts, [item.id]: "" });
      return;
    }
    const parsed = Math.floor(Number(rawValue));
    if (!Number.isFinite(parsed) || parsed < 1) {
      onChange({ ...selectedCounts, [item.id]: "1" });
      return;
    }
    const clamped = Math.min(parsed, item.hqQuantity);
    onChange({
      ...selectedCounts,
      [item.id]: String(clamped),
    });
  }

  function removeItem(itemId: string) {
    const next = { ...selectedCounts };
    delete next[itemId];
    onChange(next);
  }

  function handleSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const enabled = filtered.filter((i) => i.hqQuantity > 0);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (enabled.length > 0) {
        setActiveIndex((idx) => (idx + 1) % enabled.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (enabled.length > 0) {
        setActiveIndex((idx) => (idx - 1 + enabled.length) % enabled.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const highlighted = enabled[activeIndex] ?? enabled[0];
      if (highlighted) addOrFocusItem(highlighted);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const inStockBulkCount = items.filter((i) => i.hqQuantity > 0).length;

  return (
    <div className="space-y-2.5" data-testid={testId}>
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger
          disabled={inStockBulkCount === 0}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-white px-3 text-xs transition-colors outline-none",
            "hover:border-slate-300 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
            "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-muted-foreground"
          )}
        >
          <span className="truncate text-left">
            {inStockBulkCount === 0
              ? "No bulk accessories in stock"
              : selectedItems.length > 0
                ? `${selectedItems.length} accessory item(s) picked — click to add more`
                : "Select accessory from stock (Keyboard & Mouse Set, Mouse Pad, Spare Part...)"}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Positioner
            align="start"
            sideOffset={4}
            className={cn(
              "z-50",
              hasMultipleGroups
                ? "w-[min(540px,92vw)] min-w-[300px]"
                : "w-[var(--anchor-width)] min-w-[300px]"
            )}
          >
            <Popover.Popup className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg outline-none">
              <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search Keyboard & Mouse Set, Mouse Pad, Spare Part..."
                  className="h-6 w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
              </div>

              <div
                className={cn(
                  hasMultipleGroups && "grid grid-cols-1 sm:grid-cols-[172px_1fr]"
                )}
              >
                {hasMultipleGroups ? (
                  <div className="max-h-36 overflow-y-auto border-b border-slate-100 bg-slate-50/75 p-1.5 sm:max-h-64 sm:border-r sm:border-b-0">
                    <p className="px-2 pb-1 text-[10px] font-semibold tracking-wide text-slate-400 uppercase">
                      Categories
                    </p>
                    <div className="flex flex-wrap gap-1 sm:flex-col sm:flex-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveGroup("ALL");
                          setActiveIndex(0);
                          requestAnimationFrame(() =>
                            searchInputRef.current?.focus()
                          );
                        }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-medium transition-colors sm:w-full",
                          resolvedGroup === "ALL"
                            ? "bg-slate-900 text-white"
                            : "text-slate-700 hover:bg-slate-200/70"
                        )}
                      >
                        <span className="truncate">All</span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 font-mono text-[10px]",
                            resolvedGroup === "ALL"
                              ? "bg-white/20 text-white"
                              : "bg-white text-slate-600"
                          )}
                        >
                          {items.length}
                        </span>
                      </button>

                      {categoryGroups.map((group) => {
                        const active = resolvedGroup === group.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            onClick={() => {
                              setActiveGroup(group.key);
                              setActiveIndex(0);
                              requestAnimationFrame(() =>
                                searchInputRef.current?.focus()
                              );
                            }}
                            className={cn(
                              "flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors sm:w-full",
                              active
                                ? "bg-sky-600 font-semibold text-white"
                                : "font-medium text-slate-700 hover:bg-slate-200/70"
                            )}
                          >
                            <span className="truncate">{group.key}</span>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-mono text-[10px]",
                                active
                                  ? "bg-white/20 text-white"
                                  : "bg-white text-slate-600"
                              )}
                            >
                              {group.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="max-h-60 overflow-y-auto p-1 sm:max-h-64">
                  {filtered.length === 0 ? (
                    <p className="px-2.5 py-4 text-center text-xs text-muted-foreground">
                      No matching accessory found in stock.
                    </p>
                  ) : (
                    filtered.map((item) => {
                      const isOut = item.hqQuantity <= 0;
                      const isPicked = Number(selectedCounts[item.id] ?? 0) > 0;
                      const enabledList = filtered.filter((i) => i.hqQuantity > 0);
                      const enabledIdx = enabledList.findIndex(
                        (i) => i.id === item.id
                      );
                      const isActive = !isOut && enabledIdx === activeIndex;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={isOut}
                          onClick={() => addOrFocusItem(item)}
                          onMouseEnter={() => {
                            if (enabledIdx >= 0) setActiveIndex(enabledIdx);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                            isOut
                              ? "cursor-not-allowed opacity-50"
                              : isActive
                                ? "bg-sky-50 text-sky-950"
                                : "hover:bg-slate-50"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">
                              {item.name}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {getBulkGroupKey(item)}
                              {item.model ? ` · ${item.model}` : ""}
                            </p>
                          </div>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {isPicked ? (
                              <Check className="h-3.5 w-3.5 text-sky-600" />
                            ) : null}
                            <span
                              className={cn(
                                "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium",
                                isOut
                                  ? "bg-slate-100 text-slate-500"
                                  : "bg-emerald-50 text-emerald-700"
                              )}
                            >
                              {item.hqQuantity} {item.uom} in stock
                            </span>
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {selectedItems.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {selectedItems.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">{b.name}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  In Stock: {b.hqQuantity} {b.uom}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Input
                  type="number"
                  min={1}
                  max={b.hqQuantity}
                  value={selectedCounts[b.id] ?? ""}
                  onChange={(e) => updateQuantity(b, e.target.value)}
                  onBlur={() => {
                    const val = Number(selectedCounts[b.id] ?? 0);
                    if (!val || val < 1) removeItem(b.id);
                  }}
                  className="h-7 w-16 font-mono text-xs"
                />
                <button
                  type="button"
                  aria-label={`Remove ${b.name}`}
                  onClick={() => removeItem(b.id)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
