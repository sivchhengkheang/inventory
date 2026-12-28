"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Cpu,
  Loader2,
  Package,
  PackagePlus,
  ScanBarcode,
  School,
  SearchX,
  Wrench,
} from "lucide-react";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { QuickScanDialog } from "@/components/shared/quick-scan-dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";

interface SearchHit {
  type: "component" | "ticket" | "school" | "item";
  id: string;
  label: string;
  sublabel: string;
  status?: string;
  href: string;
}

const QUICK_ROUTES: Array<{
  label: string;
  href: string;
  ownerOnly?: boolean;
}> = [
  { label: "Overview", href: "/" },
  { label: "Stock Lists", href: "/inventory" },
  { label: "Stock In", href: "/inventory/stock-in" },
  { label: "Funders", href: "/funders" },
  { label: "Schools & Labs", href: "/schools" },
  { label: "Deployments", href: "/deployments" },
  { label: "Deploy to School Lab", href: "/deployments/new" },
  { label: "Service · Overview", href: "/service" },
  { label: "Service · Receive", href: "/service/new" },
  { label: "Service · Inspect", href: "/service/inspect" },
  { label: "Service · Notify", href: "/service/notify" },
  { label: "Service · Repair & Test", href: "/service/repair" },
  { label: "Service · Return", href: "/service/return" },
  { label: "Manage · Product", href: "/product" },
  { label: "Manage · Locations", href: "/locations" },
  { label: "Manage · Team", href: "/team", ownerOnly: true },
  { label: "Manage · Audit Log", href: "/audit-log" },
  { label: "Settings · Appearance", href: "/settings/appearance" },
];

export function CommandSearch({
  open,
  onOpenChange,
  scanOpen: controlledScanOpen,
  onScanOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scanOpen?: boolean;
  onScanOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const { canManageTeam } = useStaffRole();
  const visibleQuickRoutes = QUICK_ROUTES.filter(
    (route) => !route.ownerOnly || canManageTeam,
  );
  const [internalScanOpen, setInternalScanOpen] = useState(false);
  const scanOpen = controlledScanOpen ?? internalScanOpen;
  const setScanOpen = useCallback(
    (next: boolean) => {
      if (onScanOpenChange) onScanOpenChange(next);
      else setInternalScanOpen(next);
    },
    [onScanOpenChange],
  );

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [fromScan, setFromScan] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seqRef = useRef(0);

  const cancelPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const runSearch = useCallback(async (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setIsSearching(false);
      setHasSearched(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}`,
        { signal: controller.signal },
      );
      if (seq !== seqRef.current) return;
      if (res.ok) {
        const data = (await res.json()) as { results?: SearchHit[] };
        setHits(data.results ?? []);
      } else {
        setHits([]);
      }
      setHasSearched(true);
    } catch {
      if (seq === seqRef.current && !controller.signal.aborted) {
        setHits([]);
        setHasSearched(true);
      }
    } finally {
      if (seq === seqRef.current) {
        setIsSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (scanOpen) setScanOpen(false);
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange, scanOpen, setScanOpen]);

  useEffect(() => {
    return () => {
      cancelPending();
    };
  }, [cancelPending]);

  function handleQueryChange(val: string) {
    setQuery(val);
    setFromScan(false);
    cancelPending();

    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setIsSearching(false);
      setHasSearched(false);
      return;
    }

    setIsSearching(true);
    setHasSearched(false);
    timerRef.current = setTimeout(() => {
      void runSearch(trimmed);
    }, 180);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      cancelPending();
      setQuery("");
      setHits([]);
      setIsSearching(false);
      setHasSearched(false);
      setFromScan(false);
    }
    onOpenChange(nextOpen);
  }

  function handleOpenScanner() {
    handleOpenChange(false);
    setScanOpen(true);
  }

  function handleScanDetected(code: string) {
    cancelPending();
    setQuery(code);
    setFromScan(true);
    setHits([]);
    setHasSearched(false);
    onOpenChange(true);
    if (code.trim().length >= 2) {
      setIsSearching(true);
      void runSearch(code);
    } else {
      setIsSearching(false);
      setHasSearched(true);
    }
  }

  function navigate(href: string) {
    handleOpenChange(false);
    router.push(href);
  }

  function renderIcon(type: SearchHit["type"]) {
    switch (type) {
      case "component":
        return <Cpu className="h-3.5 w-3.5 shrink-0 text-[#021C3C]" />;
      case "ticket":
        return <Wrench className="h-3.5 w-3.5 shrink-0 text-amber-600" />;
      case "school":
        return <School className="h-3.5 w-3.5 shrink-0 text-slate-500" />;
      case "item":
        return <Package className="h-3.5 w-3.5 shrink-0 text-slate-500" />;
    }
  }

  const trimmedQuery = query.trim();
  const showScanEmpty =
    !isSearching && hasSearched && hits.length === 0 && trimmedQuery.length > 0;
  const showQuickRoutes =
    !fromScan && !showScanEmpty && !(isSearching && trimmedQuery.length >= 2);
  const disableClientFilter =
    hits.length > 0 || fromScan || isSearching || showScanEmpty;

  return (
    <>
      <CommandDialog open={open} onOpenChange={handleOpenChange}>
        <Command shouldFilter={!disableClientFilter}>
          <CommandInput
            value={query}
            onValueChange={handleQueryChange}
            placeholder="Search S/N, ticket, school, or item…"
            endAddon={
              <button
                type="button"
                onClick={handleOpenScanner}
                aria-label="Scan barcode, QR, or upload image"
                title="Scan or upload barcode / QR"
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-[#021C3C]"
              >
                <ScanBarcode className="h-4 w-4" />
              </button>
            }
          />
          <CommandList>
            {isSearching ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-[#38A7C8]" />
                <span>Searching…</span>
              </div>
            ) : null}

            {showScanEmpty ? (
              <div className="flex flex-col items-center gap-3 px-4 py-7 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <SearchX className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Item not found
                  </p>
                  <p className="text-xs text-slate-500">
                    No record matches{" "}
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-medium text-slate-800">
                      {trimmedQuery}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={handleOpenScanner}
                  >
                    <ScanBarcode className="h-3.5 w-3.5" />
                    Scan again
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => navigate("/inventory/stock-in")}
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    Stock In
                  </Button>
                </div>
              </div>
            ) : null}

            {!isSearching && !showScanEmpty ? (
              <CommandEmpty>No matching records.</CommandEmpty>
            ) : null}

            {!isSearching && hits.length > 0 ? (
              <CommandGroup heading={fromScan ? "Scanned result" : "Results"}>
                {hits.map((hit) => (
                  <CommandItem
                    key={`${hit.type}-${hit.id}`}
                    value={`${hit.label} ${hit.sublabel}`}
                    onSelect={() => navigate(hit.href)}
                    className="gap-2.5 py-2"
                  >
                    {renderIcon(hit.type)}
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-mono text-xs font-semibold text-slate-900">
                        {hit.label}
                      </span>
                      <span className="truncate text-[11px] text-slate-500">
                        {hit.sublabel}
                      </span>
                    </div>
                    {hit.status ? (
                      <StatusBadge value={hit.status} className="shrink-0" />
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}

            {showQuickRoutes ? (
              <CommandGroup heading="Go to">
                {visibleQuickRoutes.map((route) => (
                  <CommandItem
                    key={route.href}
                    value={route.label}
                    onSelect={() => navigate(route.href)}
                  >
                    <span className="text-xs">{route.label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>

      <QuickScanDialog
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={handleScanDetected}
      />
    </>
  );
}
