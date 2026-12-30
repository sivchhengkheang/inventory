"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Package,
  ScanBarcode,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  gridTableClassName,
  OverviewStrip,
  PageHeader,
  SurfaceSection,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useUnsavedChangesWarning } from "@/hooks/use-unsaved-changes-warning";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { cn, formatDateTime } from "@/lib/utils";
import { saveStocktakeAction } from "@/modules/inventory/inventory.actions";

type LocationRow = { id: string; code: string; name: string };
type BulkItemRow = {
  id: string;
  name: string;
  uom: string;
  balances: Array<{ locationId: string; quantity: number }>;
};
type ExpectedSerialRow = {
  id: string;
  serialNumber: string;
  locationId: string;
  itemId: string;
  itemName: string;
};
type SessionRow = {
  id: string;
  notes: string | null;
  completedAt: Date | string;
  location: { name: string; code: string };
  createdBy: { name: string };
  entries: Array<{
    id: string;
    expectedQty: number;
    countedQty: number;
    variance: number;
    item: { name: string; trackingMode: string };
  }>;
};

export function StocktakeView({
  locations,
  bulkItems,
  expectedSerials,
  recentSessions,
}: {
  locations: LocationRow[];
  bulkItems: BulkItemRow[];
  expectedSerials: ExpectedSerialRow[];
  recentSessions: SessionRow[];
}) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const defaultLoc =
    locations.find((l) => l.code === "STOCK" || l.code === "HQ-STOCK")?.id ??
    locations[0]?.id ??
    "";
  const [locationId, setLocationId] = useState(defaultLoc);
  const [scanInput, setScanInput] = useState("");
  const [notes, setNotes] = useState("");
  const [applyAdjustments, setApplyAdjustments] = useState(true);

  const locationSerials = expectedSerials.filter(
    (s) => s.locationId === locationId
  );
  const expectedSet = new Set(locationSerials.map((s) => s.serialNumber));

  const scannedList = Array.from(
    new Set(
      scanInput
        .split(/[\n,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
  const scannedSet = new Set(scannedList);

  const matchedSerials = locationSerials.filter((s) =>
    scannedSet.has(s.serialNumber)
  );
  const missingSerials = locationSerials.filter(
    (s) => !scannedSet.has(s.serialNumber)
  );
  const unexpectedSerials = scannedList.filter((sn) => !expectedSet.has(sn));

  const [countedMap, setCountedMap] = useState<Record<string, string>>({});

  function expectedQtyFor(item: BulkItemRow) {
    return (
      item.balances.find((b) => b.locationId === locationId)?.quantity ?? 0
    );
  }

  function handleFillMatched() {
    setScanInput(locationSerials.map((s) => s.serialNumber).join("\n"));
  }

  function parseBulkCount(item: BulkItemRow): {
    countedQty: number;
    valid: boolean;
  } {
    const expected = expectedQtyFor(item);
    const rawVal = countedMap[item.id];
    if (rawVal === undefined || rawVal === "") {
      return { countedQty: expected, valid: true };
    }
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0) {
      return { countedQty: expected, valid: false };
    }
    return { countedQty: parsed, valid: true };
  }

  const hasBulkEdits = Object.keys(countedMap).some(
    (id) => countedMap[id] !== undefined && countedMap[id] !== "",
  );
  const hasInvalidBulk = bulkItems.some((item) => !parseBulkCount(item).valid);
  const hasAnyCountInput = scannedList.length > 0 || hasBulkEdits;
  useUnsavedChangesWarning(hasAnyCountInput || notes.trim().length > 0);
  const bulkVarianceCount = bulkItems.filter((item) => {
    const { countedQty, valid } = parseBulkCount(item);
    return valid && countedQty !== expectedQtyFor(item);
  }).length;

  function handleSave() {
    if (!notes.trim()) {
      toast.error("Enter count note / reason before saving");
      return;
    }
    if (!hasAnyCountInput) {
      toast.error("Scan at least one serial or enter a bulk count before saving");
      return;
    }
    if (hasInvalidBulk) {
      toast.error("Bulk counts must be non-negative whole numbers");
      return;
    }
    if (
      (missingSerials.length > 0 ||
        (applyAdjustments && bulkVarianceCount > 0)) &&
      !window.confirm(
        `Save count with ${missingSerials.length} missing serial(s)${
          applyAdjustments && bulkVarianceCount > 0
            ? ` and apply ${bulkVarianceCount} bulk adjustment(s)`
            : ""
        }?`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const bulkCounts = bulkItems.map((item) => ({
        itemId: item.id,
        countedQty: parseBulkCount(item).countedQty,
      }));
      const res = await saveStocktakeAction({
        locationId,
        notes: notes.trim(),
        scannedSerials: scannedList,
        bulkCounts,
        applyBulkAdjustments: applyAdjustments,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Saved stock count (${res.data.bulkAdjustmentsCount} bulk variance adjustments applied)`
      );
      setScanInput("");
      setCountedMap({});
      setNotes("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Count"
        backHref="/inventory"
        actions={
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={
              pending ||
              !canManageInventory ||
              !hasAnyCountInput ||
              hasInvalidBulk
            }
            title={
              !canManageInventory
                ? "Admin or Warehouse role required"
                : undefined
            }
            className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            {pending ? "Saving..." : "Save Count"}
          </Button>
        }
      />

      <OverviewStrip
        items={[
          {
            label: "Expected",
            value: locationSerials.length,
            sublabel: "at location",
            icon: <Boxes className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Found",
            value: matchedSerials.length,
            sublabel: "matched",
            icon: <CheckCircle2 className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
          {
            label: "Missing",
            value: missingSerials.length,
            sublabel: "unscanned",
            icon: <Clock className="h-3.5 w-3.5" />,
            tone: "amber",
          },
          {
            label: "Extra",
            value: unexpectedSerials.length,
            sublabel: "unlisted",
            icon: <AlertTriangle className="h-3.5 w-3.5" />,
            tone: "rose",
            alert: unexpectedSerials.length > 0,
          },
        ]}
      />

      <SurfaceSection title="Step 1: Count Serialized Units" bodyClassName="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="stocktake-location" className="text-xs">
              Location
            </Label>
            <Select
              value={locationId}
              onValueChange={(v) => {
                if (v && v !== locationId) {
                  if (
                    (scanInput.trim() || hasBulkEdits) &&
                    !window.confirm(
                      "Switch location and clear entered counts for the current location?",
                    )
                  ) {
                    return;
                  }
                  setLocationId(v);
                  setCountedMap({});
                  setScanInput("");
                }
              }}
            >
              <SelectTrigger id="stocktake-location" className="h-9 text-xs">
                <SelectValue>
                  {locations.find((l) => l.id === locationId)?.name ??
                    "Select location"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="stocktake-note" className="text-xs">
              Note *
            </Label>
            <Input
              id="stocktake-note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Monthly physical warehouse cycle count"
              className="h-9 text-xs"
            />
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-xs">
                <ScanBarcode className="h-3.5 w-3.5 text-sky-600" />
                Scan S/N ({scannedList.length} entered)
              </Label>
              <div className="flex items-center gap-3 text-[11px]">
                {scannedList.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setScanInput("")}
                    className="font-medium text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleFillMatched}
                  className="font-medium text-sky-700 hover:underline"
                >
                  Select all {locationSerials.length}
                </button>
              </div>
            </div>
            <Textarea
              rows={8}
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan or paste serials (one per line)..."
              className="min-h-[210px] font-mono text-xs"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-border/80 bg-slate-50/70 p-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-slate-800">Check Result</p>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {matchedSerials.length}/{locationSerials.length} matched
              </span>
            </div>
            {unexpectedSerials.length > 0 ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                <p className="flex items-center gap-1 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Unexpected Serials ({unexpectedSerials.length}):
                </p>
                <p className="mt-1 font-mono text-[11px]">
                  {unexpectedSerials.join(", ")}
                </p>
              </div>
            ) : null}
            <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
              {locationSerials.length === 0 ? (
                <p className="py-6 text-center text-muted-foreground">
                  No serialized units expected at this location.
                </p>
              ) : (
                locationSerials.map((unit) => {
                  const matched = scannedSet.has(unit.serialNumber);
                  return (
                    <div
                      key={unit.id}
                      className={cn(
                        "flex items-center justify-between rounded-md px-2.5 py-1.5",
                        matched
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-white text-slate-600"
                      )}
                    >
                      <span className="truncate font-mono text-[11px]">
                        {unit.serialNumber} · {unit.itemName}
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium">
                        {matched ? (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            Matched
                          </>
                        ) : (
                          "Pending"
                        )}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </SurfaceSection>

      <TableSection
        title="Step 2: Count Bulk Items"
        count={bulkItems.length}
        actions={
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs text-slate-700 md:min-h-0 md:gap-2">
            <input
              type="checkbox"
              checked={applyAdjustments}
              onChange={(e) => setApplyAdjustments(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 accent-sky-600 md:h-3.5 md:w-3.5"
            />
            Update bulk counts if different
          </label>
        }
      >
        {bulkItems.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Package}
              title="No bulk items at this location"
            />
          </div>
        ) : (
          <>
            <MobileCardList>
              {bulkItems.map((item) => {
                const expected = expectedQtyFor(item);
                const rawVal = countedMap[item.id];
                const { countedQty, valid } = parseBulkCount(item);
                const variance = valid ? countedQty - expected : null;
                return (
                  <MobileRecordCard key={`m-b-${item.id}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-900">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          System: <span className="font-mono">{expected}</span>
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                          !valid
                            ? "bg-rose-50 text-rose-700"
                            : variance === 0
                              ? "bg-slate-100 text-slate-500"
                              : (variance ?? 0) > 0
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700",
                        )}
                      >
                        {!valid
                          ? "Invalid"
                          : (variance ?? 0) > 0
                            ? `+${variance}`
                            : variance}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <Label
                        htmlFor={`m-count-${item.id}`}
                        className="shrink-0 text-xs text-slate-600"
                      >
                        Real Count
                      </Label>
                      <Input
                        id={`m-count-${item.id}`}
                        type="number"
                        min={0}
                        step={1}
                        value={rawVal ?? String(expected)}
                        onChange={(e) =>
                          setCountedMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className={cn(
                          "h-11 w-28 font-mono tabular-nums",
                          !valid && "border-rose-300 bg-rose-50/40",
                        )}
                      />
                    </div>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[42%]">Item Name</TableHead>
                <TableHead className="w-[18%]">System</TableHead>
                <TableHead className="w-[24%]">Real Count</TableHead>
                <TableHead className="w-[16%] text-right">Diff</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bulkItems.map((item) => {
                const expected = expectedQtyFor(item);
                const rawVal = countedMap[item.id];
                const { countedQty, valid } = parseBulkCount(item);
                const variance = valid ? countedQty - expected : null;
                return (
                  <TableRow key={item.id} className="text-xs">
                    <TableCell className="truncate font-medium text-slate-900">
                      {item.name}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {expected}
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        step={1}
                        value={rawVal ?? String(expected)}
                        onChange={(e) =>
                          setCountedMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className={cn(
                          "h-7 w-24 text-left font-mono text-xs",
                          !valid && "border-rose-300 bg-rose-50/40",
                        )}
                      />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono font-semibold tabular-nums",
                        !valid
                          ? "text-rose-600"
                          : variance === 0
                            ? "text-slate-400"
                            : (variance ?? 0) > 0
                              ? "text-emerald-700"
                              : "text-rose-700"
                      )}
                    >
                      {!valid
                        ? "Invalid"
                        : (variance ?? 0) > 0
                          ? `+${variance}`
                          : variance}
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

      <TableSection title="Past Counts">
        <MobileCardList>
          {recentSessions.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              No physical stocktake sessions recorded yet
            </p>
          ) : (
            recentSessions.map((s) => {
              const variances = s.entries.filter((e) => e.variance !== 0).length;
              return (
                <MobileRecordCard key={`m-s-${s.id}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-900">
                        {s.location.name}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(s.completedAt)}
                      </p>
                    </div>
                    {variances === 0 ? (
                      <StatusBadge value="MATCHED" label="Matched" tone="green" className="shrink-0" />
                    ) : (
                      <StatusBadge
                        value="VARIANCE"
                        label={`${variances} variance(s)`}
                        tone="amber"
                        className="shrink-0"
                      />
                    )}
                  </div>
                  <MobileCardMeta>
                    <span>{s.createdBy.name}</span>
                    <span className="font-mono tabular-nums">
                      {s.entries.length} checked
                    </span>
                    {s.notes ? (
                      <span className="truncate text-slate-400">{s.notes}</span>
                    ) : null}
                  </MobileCardMeta>
                </MobileRecordCard>
              );
            })
          )}
        </MobileCardList>
        <div className="hidden md:block">
        <Table compact className={gridTableClassName}>
          <TableHeader>
            <TableRow className="h-8.5 bg-transparent">
              <TableHead className="w-[20%]">Completed</TableHead>
              <TableHead className="w-[18%]">Location</TableHead>
              <TableHead className="w-[15%]">Conducted By</TableHead>
              <TableHead className="w-[12%]">Items Checked</TableHead>
              <TableHead className="w-[15%]">Status</TableHead>
              <TableHead className="w-[20%]">Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSessions.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No physical stocktake sessions recorded yet
                </TableCell>
              </TableRow>
            ) : (
              recentSessions.map((s) => {
                const variances = s.entries.filter((e) => e.variance !== 0).length;
                return (
                  <TableRow key={s.id} className="h-9 text-xs">
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatDateTime(s.completedAt)}
                    </TableCell>
                    <TableCell>{s.location.name}</TableCell>
                    <TableCell>{s.createdBy.name}</TableCell>
                    <TableCell className="font-mono tabular-nums">
                      {s.entries.length}
                    </TableCell>
                    <TableCell>
                      {variances === 0 ? (
                        <StatusBadge value="MATCHED" label="Matched" tone="green" />
                      ) : (
                        <StatusBadge
                          value="VARIANCE"
                          label={`${variances} variance(s)`}
                          tone="amber"
                        />
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-muted-foreground">
                      {s.notes || "—"}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        </div>
      </TableSection>
    </div>
  );
}
