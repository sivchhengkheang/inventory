"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Package, Plus } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  buildSpecTags,
  PageHeader,
  SpecTags,
  TableSection,
} from "@/components/shared/page-palette";
import { SpecificationsEditor } from "@/components/shared/specifications-editor";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ITEM_CATEGORY_META } from "@/lib/categories";
import { extractSpecMetaFields } from "@/lib/spec-lines";
import { formatCurrency } from "@/lib/utils";
import { createCatalogItemAction } from "@/modules/catalog/catalog.actions";

interface CatalogItemRow {
  id: string;
  sku: string;
  name: string;
  category: string;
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
  hqQuantity: number;
}

export function CatalogView({
  items,
}: {
  items: CatalogItemRow[];
}) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const [name, setName] = useState("");
  const [category, setCategory] = useState("MINI_PC");
  const [trackingMode, setTrackingMode] = useState("SERIALIZED");
  const [minStockLevel, setMinStockLevel] = useState("5");
  const [unitCost, setUnitCost] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [model, setModel] = useState("");
  const [specs, setSpecs] = useState("");

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.sku.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      (item.model ?? "").toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const metaSpecs =
        category === "MINI_PC"
          ? extractSpecMetaFields(specs)
          : { cpu: null, ram: null, storage: null, os: null };
      const res = await createCatalogItemAction({
        name,
        category,
        trackingMode,
        uom: "pcs",
        minStockLevel: Number(minStockLevel),
        unitCost: unitCost || null,
        unitPrice: unitPrice || null,
        model: model || null,
        ...metaSpecs,
        specs: specs || undefined,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Item added");
      setName("");
      setUnitCost("");
      setUnitPrice("");
      setModel("");
      setSpecs("");
      setOpen(false);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Catalog"
        subtitle="All item types, prices, and low-stock limits"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-sm">New Item</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Item Name</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mini_PC"
                className="h-9 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Category</Label>
                <StyledSelect
                  value={category}
                  onValueChange={(nextCat) => {
                    setCategory(nextCat);
                    setTrackingMode(
                      nextCat === "MINI_PC" || nextCat === "MONITOR"
                        ? "SERIALIZED"
                        : "BULK"
                    );
                  }}
                  options={ITEM_CATEGORY_META}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Stock</Label>
                <Input
                  type="number"
                  min={0}
                  value={minStockLevel}
                  onChange={(e) => setMinStockLevel(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Price ($)</Label>
                <Input
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="390.00"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Model</Label>
                <Input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Model / Variant"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Unit Cost ($)</Label>
                <Input
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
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

            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save Item
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <TableSection
        commandBar={
          <>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-[13px]"
              onClick={() => setOpen(true)}
            >
              <Plus className="h-4 w-4" />
              New Item
            </Button>
            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              items
            </span>
          </>
        }
        filterBar={
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search item name or model..."
            className="h-9 w-80 text-[13px]"
          />
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Package} title="No items found" />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-10 text-center">No.</TableHead>
                <TableHead>Item / Model</TableHead>
                <TableHead>Specs</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead className="text-right">In Stock</TableHead>
                <TableHead className="text-right">Min</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Price</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item, idx) => {
                const low = item.hqQuantity <= item.minStockLevel;
                const specTags = buildSpecTags([
                  item.cpu,
                  item.ram,
                  item.storage,
                  item.os,
                ]);
                return (
                  <TableRow key={item.id} className="h-11 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="max-w-[190px]">
                      <div className="truncate font-semibold text-slate-900" title={item.name}>
                        {item.name}
                      </div>
                      {item.model ? (
                        <div className="truncate text-[11px] text-slate-500" title={item.model}>
                          {item.model}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-[220px] whitespace-normal">
                      <SpecTags tags={specTags} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {item.category.replaceAll("_", " ")}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={item.trackingMode} />
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      <span className={low ? "font-semibold text-rose-600" : ""}>
                        {item.hqQuantity}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                      {item.minStockLevel}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(item.unitCost)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatCurrency(item.unitPrice)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>
    </div>
  );
}
