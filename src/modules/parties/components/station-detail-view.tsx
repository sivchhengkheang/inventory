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
  MobileCardActions,
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  rowActionClassName,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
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
        province: string | null;
        focalPerson: string | null;
        phone: string | null;
      } | null;
      balances: Array<{
        id: string;
        quantity: number;
        item: { id: string; name: string; category: string };
      }>;
    };
    funder: { id: string; name: string; organization: string | null } | null;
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
      item: { id: string; name: string; category: string };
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
        item: { name: string };
      };
      replacement: {
        oldComponent: { id: string; serialNumber: string };
        newComponent: { id: string; serialNumber: string };
      } | null;
      partUsages: Array<{
        id: string;
        quantity: number;
        item: { name: string };
      }>;
    }>;
  };
  availableSpares: Array<{
    id: string;
    serialNumber: string;
    status: string;
    item: { name: string; category: string };
    location: { name: string };
  }>;
}

type EquipmentRow =
  | {
      kind: "SERIALIZED";
      id: string;
      category: string;
      itemName: string;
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
    case "SPARE_PART":
      return <Wrench className={cls} />;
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
        station.deployment.warrantyMonths,
      )
    : null;
  const stationWarranty = formatWarrantySummary(stationWarrantyEnd);

  const equipmentRows: EquipmentRow[] = [
    ...station.components.map((comp) => ({
      kind: "SERIALIZED" as const,
      id: comp.id,
      category: comp.item.category,
      itemName: comp.item.name,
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
    (cat) => (categoryTotals[cat.value] ?? 0) > 0,
  );

  const q = filter.trim().toLowerCase();
  const filteredRows = equipmentRows.filter((row) => {
    if (activeCategory !== "ALL" && row.category !== activeCategory) {
      return false;
    }
    if (!q) return true;
    return (
      row.itemName.toLowerCase().includes(q) ||
      formatCategoryLabel(row.category).toLowerCase().includes(q) ||
      (row.kind === "SERIALIZED" && row.serialNumber.toLowerCase().includes(q))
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
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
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
              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 px-4 text-xs"
                  onClick={() => setAttachOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="h-9 px-4 text-xs"
                  disabled={pending || !spareId}
                >
                  Assign Part
                </Button>
              </div>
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
              {station.funder?.name ?? "—"}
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
                  : "text-muted-foreground",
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
            <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <ResponsiveFilterTabs
                value={activeCategory}
                onValueChange={setActiveCategory}
                mobilePrefix="Category"
                ariaLabel="Filter items by category"
                options={[
                  { value: "ALL", label: "All" },
                  ...stripCategories.map((cat) => ({
                    value: cat.value,
                    label: cat.label,
                  })),
                ]}
              />
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search product or serial..."
                className="h-8 w-full rounded-lg border-slate-200/80 bg-white text-xs sm:w-64"
              />
            </div>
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
          <>
            <MobileCardList>
              {filteredRows.map((row) => {
                if (row.kind === "SERIALIZED") {
                  const warranty = formatWarrantySummary(
                    row.warrantyEnd ? new Date(row.warrantyEnd) : null,
                  );
                  return (
                    <MobileRecordCard
                      key={`m-${row.id}`}
                      href={`/inventory/units/${encodeURIComponent(row.serialNumber)}`}
                      showChevron
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-slate-900">
                            {row.itemName}
                          </p>
                          <p className="truncate font-mono text-[11px] font-semibold text-sky-700">
                            {row.serialNumber}
                          </p>
                        </div>
                        <StatusBadge value={row.status} className="shrink-0" />
                      </div>
                      <MobileCardMeta>
                        <span>{formatCategoryLabel(row.category)}</span>
                        <span
                          className={cn(
                            "font-medium",
                            warranty.valid ? "text-emerald-700" : "text-rose-600",
                          )}
                        >
                          {warranty.label}
                        </span>
                      </MobileCardMeta>
                      <MobileCardActions>
                        <Link
                          href={`/service/new?componentId=${row.id}`}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          Collect
                        </Link>
                      </MobileCardActions>
                    </MobileRecordCard>
                  );
                }
                return (
                  <MobileRecordCard key={`m-${row.id}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-900">
                          {row.itemName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatCategoryLabel(row.category)}
                        </p>
                      </div>
                      <StatusBadge value="ACTIVE" label="In Lab" className="shrink-0" />
                    </div>
                    <MobileCardMeta>
                      <span className="font-medium text-slate-700 tabular-nums">
                        {row.quantity} pcs
                      </span>
                      <span className="truncate text-slate-400">
                        {row.locationName}
                      </span>
                    </MobileCardMeta>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[24%]">Item</TableHead>
                <TableHead className="w-[14%]">Category</TableHead>
                <TableHead className="w-[20%]">Serial / Qty</TableHead>
                <TableHead className="w-[18%]">Warranty</TableHead>
                <TableHead className="w-[14%]">Status</TableHead>
                <TableHead className="w-[10%] text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => {
                if (row.kind === "SERIALIZED") {
                  const warranty = formatWarrantySummary(
                    row.warrantyEnd ? new Date(row.warrantyEnd) : null,
                  );
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium text-slate-900">
                        <div className="flex min-w-0 items-center justify-start gap-2">
                          <span className="text-slate-400">
                            <CategoryIcon category={row.category} />
                          </span>
                          <span className="truncate">{row.itemName}</span>
                        </div>
                      </TableCell>
                      <TableCell className="truncate text-slate-600">
                        {formatCategoryLabel(row.category)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-start gap-1.5">
                          <CodePill href={`/inventory/units/${encodeURIComponent(row.serialNumber)}`}>
                            {row.serialNumber}
                          </CodePill>
                          <CopyButton value={row.serialNumber} />
                        </div>
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "text-xs font-medium",
                            warranty.valid
                              ? "text-emerald-700"
                              : "text-rose-600",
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
                          Collect
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                }

                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium text-slate-900">
                      <div className="flex min-w-0 items-center justify-start gap-2">
                        <span className="text-slate-400">
                          <CategoryIcon category={row.category} />
                        </span>
                        <span className="truncate">{row.itemName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="truncate text-slate-600">
                      {formatCategoryLabel(row.category)}
                    </TableCell>
                    <TableCell className="truncate text-slate-700">
                      <span className="font-medium tabular-nums">
                        {row.quantity} pcs
                      </span>
                      <span className="ml-1.5 text-slate-400">
                        · {row.locationName}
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
            </div>
          </>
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
          <>
            <MobileCardList>
              {station.tickets.map((t) => {
                const start = formatDate(t.collectedAt);
                const end = t.closedAt ? formatDate(t.closedAt) : "";
                const dateLabel =
                  end && end !== start ? `${start} → ${end}` : start;
                return (
                  <MobileRecordCard
                    key={`m-t-${t.id}`}
                    href={`/service/${t.id}`}
                    showChevron
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-sky-700">
                          {t.ticketNo}
                        </p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {t.componentUnit.serialNumber}
                        </p>
                      </div>
                      <StatusBadge value={t.status} className="shrink-0" />
                    </div>
                    <p className="line-clamp-2 text-[12px] text-slate-800">
                      {t.reportedIssue}
                    </p>
                    <MobileCardMeta>
                      <StatusBadge value={t.decision} />
                      <span className="ml-auto font-mono text-[11px] tabular-nums">
                        {dateLabel}
                      </span>
                    </MobileCardMeta>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[15%]">Ticket</TableHead>
                <TableHead className="w-[16%]">Serial No.</TableHead>
                <TableHead className="w-[24%]">Problem &amp; Fix</TableHead>
                <TableHead className="w-[12%]">Outcome</TableHead>
                <TableHead className="w-[12%]">Status</TableHead>
                <TableHead className="w-[13%]">Date</TableHead>
                <TableHead className="w-[8%] text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {station.tickets.map((t) => {
                const start = formatDate(t.collectedAt);
                const end = t.closedAt ? formatDate(t.closedAt) : "";
                const dateLabel =
                  end && end !== start ? `${start} → ${end}` : start;
                return (
                  <TableRow key={t.id}>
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
            </div>
          </>
        )}
      </TableSection>
    </div>
  );
}
