"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import {
  Boxes,
  Cpu,
  Keyboard,
  Monitor,
  Package,
  Plus,
  RectangleHorizontal,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { CopyButton } from "@/components/shared/copy-button";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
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
import { formatCategoryLabel, ITEM_CATEGORY_META } from "@/lib/categories";
import { cn, formatDate } from "@/lib/utils";
import { calculateWarrantyEnd, formatWarrantySummary } from "@/lib/warranty";
import {
  attachComponentToStationAction,
  updateStationNotesAction,
} from "@/modules/parties/parties.actions";

interface StationDetailProps {
  station: {
    id: string;
    stationCode: string;
    status: string;
    notes: string | null;
    location: {
      id: string;
      name: string;
      school: {
        id: string;
        name: string;
        code: string | null;
        province: string | null;
        focalPerson: string | null;
        phone: string | null;
      } | null;
      balances: Array<{
        id: string;
        quantity: number;
        item: { id: string; sku: string; name: string; category: string };
      }>;
    };
    founder: { id: string; name: string; organization: string | null } | null;
    deployment: {
      id: string;
      deploymentNo: string;
      handoverDate: Date | string;
      warrantyMonths: number;
    } | null;
    components: Array<{
      id: string;
      serialNumber: string;
      status: string;
      warrantyStart: Date | string | null;
      warrantyEnd: Date | string | null;
      item: { id: string; sku: string; name: string; category: string };
    }>;
    tickets: Array<{
      id: string;
      ticketNo: string;
      status: string;
      decision: string;
      reportedIssue: string;
      collectedAt: Date | string;
      closedAt: Date | string | null;
      componentUnit: {
        id: string;
        serialNumber: string;
        item: { sku: string; name: string };
      };
      replacement: {
        oldComponent: { id: string; serialNumber: string };
        newComponent: { id: string; serialNumber: string };
      } | null;
      partUsages: Array<{
        id: string;
        quantity: number;
        item: { sku: string; name: string };
      }>;
    }>;
  };
  availableSpares: Array<{
    id: string;
    serialNumber: string;
    status: string;
    item: { sku: string; name: string; category: string };
    location: { name: string };
  }>;
}

type EquipmentRow =
  | {
      kind: "SERIALIZED";
      id: string;
      category: string;
      itemName: string;
      sku: string;
      serialNumber: string;
      status: string;
      warrantyEnd: Date | string | null;
      quantity: number;
    }
  | {
      kind: "BULK";
      id: string;
      category: string;
      itemName: string;
      sku: string;
      locationName: string;
      quantity: number;
    };

function CategoryIcon({ category }: { category: string }) {
  const cls = "h-4 w-4 shrink-0";
  switch (category) {
    case "MINI_PC":
      return <Cpu className={cls} />;
    case "MONITOR":
      return <Monitor className={cls} />;
    case "KEYBOARD":
      return <Keyboard className={cls} />;
    case "MOUSE_PAD":
      return <RectangleHorizontal className={cls} />;
    default:
      return <Package className={cls} />;
  }
}

export function StationDetailView({
  station,
  availableSpares,
}: StationDetailProps) {
  const [pending, startTransition] = useTransition();
  const school = station.location.school;
  const schoolId = school?.id ?? "";

  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [filter, setFilter] = useState("");
  const [notes, setNotes] = useState(station.notes ?? "");
  const [attachOpen, setAttachOpen] = useState(false);
  const [spareId, setSpareId] = useState(availableSpares[0]?.id ?? "");

  const stationWarrantyEnd = station.deployment
    ? calculateWarrantyEnd(
        new Date(station.deployment.handoverDate),
        station.deployment.warrantyMonths
      )
    : null;
  const stationWarranty = formatWarrantySummary(stationWarrantyEnd);

  const equipmentRows: EquipmentRow[] = [
    ...station.components.map((comp) => ({
      kind: "SERIALIZED" as const,
      id: comp.id,
      category: comp.item.category,
      itemName: comp.item.name,
      sku: comp.item.sku,
      serialNumber: comp.serialNumber,
      status: comp.status,
      warrantyEnd: comp.warrantyEnd,
      quantity: 1,
    })),
    ...station.location.balances.map((b) => ({
      kind: "BULK" as const,
      id: b.id,
      category: b.item.category,
      itemName: b.item.name,
      sku: b.item.sku,
      locationName: station.location.name,
      quantity: b.quantity,
    })),
  ];

  const categoryTotals: Record<string, number> = {};
  for (const row of equipmentRows) {
    categoryTotals[row.category] =
      (categoryTotals[row.category] ?? 0) + row.quantity;
  }

  const totalUnits = Object.values(categoryTotals).reduce((a, b) => a + b, 0);

  const stripCategories = ITEM_CATEGORY_META.filter(
    (cat) => (categoryTotals[cat.value] ?? 0) > 0
  );

  const q = filter.trim().toLowerCase();
  const filteredRows = equipmentRows.filter((row) => {
    if (activeCategory !== "ALL" && row.category !== activeCategory) {
      return false;
    }
    if (!q) return true;
    return (
      row.itemName.toLowerCase().includes(q) ||
      row.sku.toLowerCase().includes(q) ||
      formatCategoryLabel(row.category).toLowerCase().includes(q) ||
      (row.kind === "SERIALIZED" &&
        row.serialNumber.toLowerCase().includes(q))
    );
  });

  function handleSaveNotes(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateStationNotesAction({
        stationId: station.id,
        schoolId,
        notes,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Setup notes saved");
    });
  }

  function handleAttachSpare(e: FormEvent) {
    e.preventDefault();
    if (!spareId) return;
    startTransition(async () => {
      const res = await attachComponentToStationAction({
        stationId: station.id,
        schoolId,
        componentUnitId: spareId,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Component attached to station");
      setAttachOpen(false);
    });
  }

  const notesUnchanged = notes.trim() === (station.notes ?? "").trim();

  return (
    <div className="space-y-5">
      <PageHeader
        title={station.stationCode}
        monoTitle
        backHref={school ? `/schools/${school.id}` : "/schools"}
        badge={<StatusBadge value={station.status} />}
        subtitle={
          <>
            {school ? (
              <Link
                href={`/schools/${school.id}`}
                className="hover:text-slate-800 hover:underline"
              >
                {school.name}
              </Link>
            ) : (
              "School"
            )}{" "}
            · {station.location.name}
          </>
        }
      />

      <Dialog open={attachOpen} onOpenChange={setAttachOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Add Spare Part to {station.stationCode}
            </DialogTitle>
          </DialogHeader>
          {availableSpares.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No spare units currently available in stock.
            </p>
          ) : (
            <form onSubmit={handleAttachSpare} className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Choose Unit</Label>
                <StyledSelect
                  value={spareId}
                  onValueChange={setSpareId}
                  options={availableSpares.map((s) => ({
                    value: s.id,
                    label: `${s.serialNumber} · ${s.item.name} (${s.location.name})`,
                  }))}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-9 w-full text-xs"
                disabled={pending || !spareId}
              >
                Assign to {station.stationCode}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Overview & Setup Notes Card */}
      <SurfaceSection bodyClassName="p-0">
        <div className="grid gap-4 px-4 py-3.5 text-[13px] sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Sponsor</p>
            <p className="mt-1 font-medium text-slate-900">
              {station.founder?.name ?? "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Installed Date</p>
            <p className="mt-1 font-medium text-slate-900">
              {formatDate(station.deployment?.handoverDate)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Batch No.</p>
            <div className="mt-1">
              {station.deployment?.deploymentNo ? (
                <CodePill>{station.deployment.deploymentNo}</CodePill>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Warranty</p>
            <p
              className={cn(
                "mt-1 font-medium",
                stationWarrantyEnd
                  ? stationWarranty.valid
                    ? "text-emerald-700"
                    : "text-rose-600"
                  : "text-muted-foreground"
              )}
            >
              {stationWarrantyEnd ? stationWarranty.label : "—"}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSaveNotes}
          className="flex flex-wrap items-center gap-2.5 border-t border-slate-200/60 bg-slate-50/40 px-5 py-3.5"
        >
          <span className="text-[13px] font-medium text-slate-600">
            Setup Note
          </span>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add desk note (e.g. OS version, LAN port, desk number)..."
            className="h-9 min-w-56 flex-1 text-[13px]"
          />
          <Button
            type="submit"
            size="sm"
            variant={notesUnchanged ? "outline" : "default"}
            className="h-9 px-3.5 text-[13px]"
            disabled={pending || notesUnchanged}
          >
            Save Notes
          </Button>
        </form>
      </SurfaceSection>

      {/* Unified Equipment Table Section */}
      <TableSection
        commandBar={
          <>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-[13px]"
              disabled={availableSpares.length === 0}
              onClick={() => setAttachOpen(true)}
            >
              <Plus className="h-4 w-4" />
              Attach Spare
            </Button>

            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filteredRows.length}
              </strong>{" "}
              of {totalUnits} items
            </span>
          </>
        }
        filterBar={
          equipmentRows.length > 0 ? (
            <>
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search item, SKU, or serial..."
                className="h-9 w-72 text-[13px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCategory("ALL")}
                  className={filterPillClassName(activeCategory === "ALL")}
                >
                  <Boxes className="h-3.5 w-3.5" />
                  <span>All Items</span>
                  <span
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      activeCategory === "ALL"
                        ? "text-sky-100"
                        : "text-slate-400"
                    )}
                  >
                    {totalUnits}
                  </span>
                </button>

                {stripCategories.map((cat) => {
                  const active = activeCategory === cat.value;
                  const count = categoryTotals[cat.value] ?? 0;
                  return (
                    <button
                      key={cat.value}
                      type="button"
                      onClick={() => setActiveCategory(cat.value)}
                      className={filterPillClassName(active)}
                    >
                      <CategoryIcon category={cat.value} />
                      <span>{cat.label}</span>
                      <span
                        className={cn(
                          "font-mono text-xs tabular-nums",
                          active ? "text-sky-100" : "text-slate-400"
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : undefined
        }
      >
        {filteredRows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Boxes}
              title={
                q
                  ? "No items match your search"
                  : `No equipment assigned to ${station.stationCode}`
              }
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Item</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Serial / Qty</TableHead>
                <TableHead>Warranty</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row, idx) => {
                if (row.kind === "SERIALIZED") {
                  const warranty = formatWarrantySummary(
                    row.warrantyEnd ? new Date(row.warrantyEnd) : null
                  );
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-medium text-slate-900">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">
                            <CategoryIcon category={row.category} />
                          </span>
                          <span>{row.itemName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-slate-600">
                        {formatCategoryLabel(row.category)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <CodePill href={`/components/${row.id}`}>
                            {row.serialNumber}
                          </CodePill>
                          <CopyButton value={row.serialNumber} />
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "text-[13px] font-medium",
                            warranty.valid
                              ? "text-emerald-700"
                              : "text-rose-600"
                          )}
                        >
                          {warranty.label}
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={row.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Link
                          href={`/service/new?componentId=${row.id}`}
                          className={rowActionClassName}
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Collect Faulty
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                }

                return (
                  <TableRow key={row.id}>
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">
                          <CategoryIcon category={row.category} />
                        </span>
                        <span>{row.itemName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-slate-600">
                      {formatCategoryLabel(row.category)}
                    </TableCell>
                    <TableCell className="text-slate-700">
                      <span className="font-mono font-medium tabular-nums">
                        {row.quantity} pcs
                      </span>
                      <span className="ml-1.5 text-muted-foreground">
                        · Shared in {row.locationName}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">—</TableCell>
                    <TableCell>
                      <StatusBadge value="ACTIVE" label="In Lab" />
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      —
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>

      {/* Service History */}
      <TableSection
        title="Repair History"
        icon={<Wrench className="h-4 w-4" />}
        count={station.tickets.length}
      >
        {station.tickets.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">
            No repairs or replacements recorded on {station.stationCode}.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Ticket</TableHead>
                <TableHead>Serial No.</TableHead>
                <TableHead>Problem & Fix</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {station.tickets.map((t, idx) => {
                const start = formatDate(t.collectedAt);
                const end = t.closedAt ? formatDate(t.closedAt) : "";
                const dateLabel =
                  end && end !== start ? `${start} → ${end}` : start;
                return (
                  <TableRow key={t.id}>
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <CodePill href={`/service/${t.id}`}>
                        {t.ticketNo}
                      </CodePill>
                    </TableCell>
                    <TableCell>
                      <CodePill>{t.componentUnit.serialNumber}</CodePill>
                    </TableCell>
                    <TableCell>
                      <p className="text-slate-900">{t.reportedIssue}</p>
                      {t.replacement ? (
                        <p className="mt-0.5 font-mono text-xs text-amber-700">
                          Replaced {t.replacement.oldComponent.serialNumber} →{" "}
                          {t.replacement.newComponent.serialNumber}
                        </p>
                      ) : null}
                      {t.partUsages.length > 0 ? (
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                          Parts used:{" "}
                          {t.partUsages
                            .map((p) => `${p.item.name} ×${p.quantity}`)
                            .join(", ")}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={t.decision} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={t.status} />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {dateLabel}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/service/${t.id}`}
                        className={rowActionClassName}
                      >
                        View
                      </Link>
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
