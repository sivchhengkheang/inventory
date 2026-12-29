"use client";

import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronsUpDown, Loader2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import { cn } from "@/lib/utils";

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface CatalogComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  fieldLabel: string;
  placeholder?: string;
  searchPlaceholder?: string;
  onCreateNew?: (label: string) => Promise<ComboboxOption | null>;
  onOpenCreateModal?: (prefill: string) => void;
  autoFocus?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  disabled?: boolean;
  className?: string;
  testId?: string;
}

export function CatalogCombobox({
  value,
  onValueChange,
  options,
  fieldLabel,
  placeholder = "Select...",
  searchPlaceholder,
  onCreateNew,
  onOpenCreateModal,
  autoFocus,
  triggerRef,
  disabled,
  className,
  testId,
}: CatalogComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [creatingMode, setCreatingMode] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [createError, setCreateError] = useState("");
  const [saving, setSaving] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const createInputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel ?? "").toLowerCase().includes(q)
    );
  }, [options, search]);

  const trimmedSearch = search.trim();
  const searchHasExactMatch = useMemo(() => {
    if (!trimmedSearch) return true;
    const low = trimmedSearch.toLowerCase();
    return options.some((opt) => opt.label.toLowerCase() === low);
  }, [options, trimmedSearch]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setSearch("");
      setActiveIndex(0);
      setCreatingMode(false);
      setCreateError("");
      setNewLabel("");
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }
  }

  function openDirectlyInCreateMode() {
    if (onOpenCreateModal) {
      setOpen(false);
      setSearch("");
      onOpenCreateModal("");
      return;
    }
    setOpen(true);
    setSearch("");
    setCreateError("");
    setNewLabel("");
    setCreatingMode(true);
    requestAnimationFrame(() => {
      createInputRef.current?.focus();
    });
  }

  function startInlineCreate(prefill = "") {
    if (onOpenCreateModal) {
      setOpen(false);
      setSearch("");
      onOpenCreateModal(prefill);
      return;
    }
    setCreatingMode(true);
    setCreateError("");
    setNewLabel(prefill);
    requestAnimationFrame(() => {
      createInputRef.current?.focus();
    });
  }

  async function submitCreate(candidateLabel: string) {
    if (!onCreateNew || saving) return;
    const clean = candidateLabel.trim();
    if (!clean) {
      setCreateError(`Enter a ${fieldLabel.toLowerCase()} name`);
      return;
    }

    const dup = options.find(
      (opt) => opt.label.toLowerCase() === clean.toLowerCase()
    );
    if (dup) {
      setCreateError(`${fieldLabel} "${dup.label}" already exists`);
      return;
    }

    setSaving(true);
    setCreateError("");
    try {
      const created = await onCreateNew(clean);
      if (created) {
        onValueChange(created.value);
        setOpen(false);
        setCreatingMode(false);
        setNewLabel("");
        setSearch("");
      }
    } catch (err) {
      setCreateError(
        toFriendlyErrorMessage(err, `Failed to add ${fieldLabel}`)
      );
    } finally {
      setSaving(false);
    }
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
      e.stopPropagation();
      const target = filtered[activeIndex];
      if (target) {
        onValueChange(target.value);
        setOpen(false);
      } else if (trimmedSearch && !searchHasExactMatch) {
        if (onOpenCreateModal) {
          startInlineCreate(trimmedSearch);
        } else if (onCreateNew) {
          void submitCreate(trimmedSearch);
        }
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  }

  function handleCreateKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void submitCreate(newLabel);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setCreatingMode(false);
      setCreateError("");
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger
          ref={triggerRef}
          autoFocus={autoFocus}
          disabled={disabled}
          data-testid={testId}
          className={cn(
            "clay-inset flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-[10px] border border-transparent px-3 text-left text-[13px] transition-colors outline-none focus-visible:border-sky-400 focus-visible:ring-2 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50 md:h-9 md:rounded-xl md:border-white/75 md:text-xs"
          )}
        >
          <span
            className={cn(
              "truncate",
              selectedOption
                ? "font-medium text-slate-900"
                : "font-normal text-[#64748b] md:text-slate-400"
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </Popover.Trigger>

        <Popover.Portal>
          <Popover.Positioner
            align="start"
            side="bottom"
            sideOffset={6}
            className="z-50"
          >
            <Popover.Popup className="clay-surface w-[min(90vw,320px)] overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg outline-none">
              {/* Search Box */}
              <div className="relative mb-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  ref={searchInputRef}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={
                    searchPlaceholder ??
                    `Search ${fieldLabel.toLowerCase()}...`
                  }
                  className="h-8 pl-8 text-xs"
                />
              </div>

              {/* Filtered Options */}
              <div className="max-h-52 overflow-y-auto py-0.5">
                {filtered.length === 0 ? (
                  <p className="px-2.5 py-3 text-center text-xs text-slate-400">
                    No matching {fieldLabel.toLowerCase()}
                  </p>
                ) : (
                  filtered.map((opt, idx) => {
                    const isSelected = opt.value === value;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onValueChange(opt.value);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                          isActive
                            ? "bg-sky-50 text-sky-900"
                            : "text-slate-700 hover:bg-slate-50",
                          isSelected && "font-semibold"
                        )}
                      >
                        <div className="min-w-0">
                          <p className="truncate">{opt.label}</p>
                          {opt.sublabel ? (
                            <p className="truncate font-mono text-[10.5px] text-slate-400">
                              {opt.sublabel}
                            </p>
                          ) : null}
                        </div>
                        {isSelected ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Inline Create Section */}
              {onCreateNew || onOpenCreateModal ? (
                <div className="mt-1 border-t border-slate-100 pt-1.5">
                  {creatingMode ? (
                    <div className="space-y-1.5 rounded-lg bg-slate-50 p-2">
                      <p className="text-[11px] font-semibold text-slate-700">
                        New {fieldLabel}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <Input
                          ref={createInputRef}
                          value={newLabel}
                          onChange={(e) => {
                            setNewLabel(e.target.value);
                            if (createError) setCreateError("");
                          }}
                          onKeyDown={handleCreateKeyDown}
                          placeholder={`Enter ${fieldLabel.toLowerCase()} name...`}
                          className="h-8 flex-1 bg-white text-xs"
                          disabled={saving}
                        />
                        <Button
                          type="button"
                          size="xs"
                          className="h-8 px-2.5 text-xs"
                          disabled={saving || !newLabel.trim()}
                          onClick={() => void submitCreate(newLabel)}
                        >
                          {saving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            "Add"
                          )}
                        </Button>
                      </div>
                      {createError ? (
                        <p className="text-[11px] font-medium text-rose-600">
                          {createError}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {trimmedSearch && !searchHasExactMatch ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenCreateModal) {
                              startInlineCreate(trimmedSearch);
                            } else {
                              void submitCreate(trimmedSearch);
                            }
                          }}
                          disabled={saving}
                          className="flex w-full items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-left text-xs font-medium text-sky-700 hover:bg-sky-100"
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">
                            Add &ldquo;{trimmedSearch}&rdquo;
                          </span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() =>
                          startInlineCreate(
                            !searchHasExactMatch ? trimmedSearch : ""
                          )
                        }
                        className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        <span>Add New {fieldLabel}</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {onCreateNew || onOpenCreateModal ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={disabled}
          onClick={openDirectlyInCreateMode}
          title={`Add new ${fieldLabel.toLowerCase()}`}
          aria-label={`Add new ${fieldLabel}`}
          className="h-9 w-9 shrink-0"
        >
          <Plus className="h-3.5 w-3.5 text-sky-600" />
        </Button>
      ) : null}
    </div>
  );
}
