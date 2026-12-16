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
    sku: string;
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unpickedOptions;
    return unpickedOptions.filter((opt) => {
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
  }, [unpickedOptions, search]);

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
            className="z-50 w-[var(--anchor-width)] min-w-[300px]"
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

              <div className="max-h-60 overflow-y-auto p-1">
                {filtered.length === 0 ? (
                  <p className="px-2.5 py-4 text-center text-xs text-muted-foreground">
                    {unpickedOptions.length === 0
                      ? "All available stock serials have been selected."
                      : "No matching in-stock S/N found."}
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
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {value.length > 0 ? (
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Selected from stock ({value.length})</span>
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
                  {sn}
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
  sku: string;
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

/**
 * Searchable dropdown + quantity list strictly backed by bulk stock balances in HQ.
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
  const [activeIndex, setActiveIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedItems = useMemo(
    () => items.filter((item) => item.id in selectedCounts),
    [items, selectedCounts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.model ?? "").toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q)
    );
  }, [items, search]);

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
            className="z-50 w-[var(--anchor-width)] min-w-[300px]"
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

              <div className="max-h-60 overflow-y-auto p-1">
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
                            {item.category.replaceAll("_", " ")}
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
