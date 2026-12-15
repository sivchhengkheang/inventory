"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Cpu, Package, School, Wrench } from "lucide-react";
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
  href: string;
}

const QUICK_ROUTES: Array<{ label: string; href: string }> = [
  { label: "Overview", href: "/" },
  { label: "Stock Lists", href: "/inventory" },
  { label: "Stock In", href: "/inventory/stock-in" },
  { label: "Serial Lookup", href: "/components" },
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
  { label: "Manage · Product", href: "/settings/stock-lists" },
  { label: "Manage · Locations", href: "/settings/locations" },
  { label: "Manage · Team", href: "/settings/team" },
  { label: "Manage · Log", href: "/settings/audit" },
  { label: "Settings · Appearance", href: "/settings/appearance" },
];

export function CommandSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: SearchHit[] };
          setHits(data.results ?? []);
        }
      } catch {
        // Ignore abort / network errors during typing
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  function handleQueryChange(val: string) {
    setQuery(val);
    if (val.trim().length < 2) {
      setHits([]);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setQuery("");
      setHits([]);
    }
    onOpenChange(nextOpen);
  }

  function navigate(href: string) {
    handleOpenChange(false);
    router.push(href);
  }

  function renderIcon(type: SearchHit["type"]) {
    switch (type) {
      case "component":
        return <Cpu className="h-3.5 w-3.5 text-zinc-500" />;
      case "ticket":
        return <Wrench className="h-3.5 w-3.5 text-amber-600" />;
      case "school":
        return <School className="h-3.5 w-3.5 text-zinc-500" />;
      case "item":
        return <Package className="h-3.5 w-3.5 text-zinc-500" />;
    }
  }

  return (
    <CommandDialog open={open} onOpenChange={handleOpenChange}>
      <Command shouldFilter={hits.length === 0}>
        <CommandInput
          value={query}
          onValueChange={handleQueryChange}
          placeholder="Search S/N, ticket, school, or item..."
        />
        <CommandList>
          <CommandEmpty>No matching records.</CommandEmpty>
          {hits.length > 0 ? (
            <CommandGroup heading="Results">
              {hits.map((hit) => (
                <CommandItem
                  key={`${hit.type}-${hit.id}`}
                  value={`${hit.label} ${hit.sublabel}`}
                  onSelect={() => navigate(hit.href)}
                >
                  {renderIcon(hit.type)}
                  <span className="font-mono text-xs">{hit.label}</span>
                  <span className="ml-auto truncate text-xs text-muted-foreground">
                    {hit.sublabel}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Go to">
            {QUICK_ROUTES.map((route) => (
              <CommandItem
                key={route.href}
                value={route.label}
                onSelect={() => navigate(route.href)}
              >
                <span className="text-xs">{route.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
