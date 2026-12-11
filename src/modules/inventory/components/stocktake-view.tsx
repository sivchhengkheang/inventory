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
import { cn, formatDateTime } from "@/lib/utils";
import { saveStocktakeAction } from "@/modules/inventory/inventory.actions";

type LocationRow = { id: string; code: string; name: string };
type BulkItemRow = {
  id: string;
  sku: string;
  name: string;
  uom: string;
  balances: Array<{ locationId: string; quantity: number }>;
};
type ExpectedSerialRow = {
  id: string;
  serialNumber: string;
  locationId: string;
  itemId: string;
  sku: string;
  itemName: string;
};
type SessionRow = {
  id: string;
  sessionNo: string;
  notes: string | null;
  completedAt: Date | string;
  location: { name: string; code: string };
  createdBy: { name: string };
  entries: Array<{
    id: string;
    expectedQty: number;
    countedQty: number;
    variance: number;
    item: { sku: string; name: string; trackingMode: string };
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
  const [pending, startTransition] = useTransition();
  const defaultLoc =
    locations.find((l) => l.code === "HQ-STOCK")?.id ?? locations[0]?.id ?? "";
  const [locationId, setLocationId] = useState(defaultLoc);
  const [scanInput, setScanInput] = useState("");
  const [notes, setNotes] = useState("Monthly physical warehouse cycle count");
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

  function handleSave() {
    if (!notes.trim()) {
      toast.error("Enter count note / reason before saving");
      return;
    }
    startTransition(async () => {
      const bulkCounts = bulkItems.map((item) => {
        const expected = expectedQtyFor(item);
        const rawVal = countedMap[item.id];
        const countedQty =
          rawVal === undefined || rawVal === "" ? expected : Number(rawVal);
        return { itemId: item.id, countedQty };
      });
      const res = await saveStocktakeAction({
        locationId,
        notes,
        scannedSerials: scannedList,
        bulkCounts,
        applyBulkAdjustments: applyAdjustments,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Saved ${res.data.sessionNo} (${res.data.bulkAdjustmentsCount} bulk variance adjustments applied)`
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Stock Count"
        subtitle="Check physical stock against system counts"
        actions={
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={pending}
            className="h-9 px-4 text-[13px]"
          >
            <ClipboardCheck className="h-4 w-4" />
            {pending ? "Saving..." : "Save Count"}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Should Have</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {locationSerials.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Expected at location
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Boxes className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Found</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {matchedSerials.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Matched serials
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Missing</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-amber-700">
              {missingSerials.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Not scanned yet
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Clock className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Extra</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-rose-700">
              {unexpectedSerials.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Unlisted serials
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle className="h-4 w-4" />
          </span>
        </div>
      </div>

      <SurfaceSection title="Step 1: Scan S/N Items" bodyClassName="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Location</Label>
            <Select
              value={locationId}
              onValueChange={(v) => {
                if (v) {
                  setLocationId(v);
                  setCountedMap({});
                }
              }}
            >
              <SelectTrigger className="h-9 text-xs">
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
            <Label className="text-xs">Note / Reason *</Label>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Monthly shelf check"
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
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={applyAdjustments}
              onChange={(e) => setApplyAdjustments(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-sky-600"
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
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Item Name</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="text-right">System</TableHead>
                <TableHead className="w-36 text-right">Real Count</TableHead>
                <TableHead className="text-right">Diff</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bulkItems.map((item, idx) => {
                const expected = expectedQtyFor(item);
                const rawVal = countedMap[item.id];
                const counted =
                  rawVal === undefined || rawVal === "" ? expected : Number(rawVal);
                const variance = counted - expected;
                return (
                  <TableRow key={item.id} className="h-9 text-xs">
                    <TableCell className="text-center font-mono text-slate-400">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {item.name}
                    </TableCell>
                    <TableCell className="font-mono text-slate-600">
                      {item.uom}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {expected}
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        min={0}
                        value={rawVal ?? String(expected)}
                        onChange={(e) =>
                          setCountedMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="ml-auto h-7 w-24 text-right font-mono text-xs"
                      />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono font-semibold tabular-nums",
                        variance === 0
                          ? "text-slate-400"
                          : variance > 0
                            ? "text-emerald-700"
                            : "text-rose-700"
                      )}
                    >
                      {variance > 0 ? `+${variance}` : variance}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>

      <TableSection title="Past Counts">
        <Table compact>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Session</TableHead>
              <TableHead>Completed</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Conducted By</TableHead>
              <TableHead className="text-right">Items Checked</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSessions.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="py-8 text-center text-xs text-muted-foreground"
                >
                  No physical stocktake sessions recorded yet
                </TableCell>
              </TableRow>
            ) : (
              recentSessions.map((s, idx) => {
                const variances = s.entries.filter((e) => e.variance !== 0).length;
                return (
                  <TableRow key={s.id} className="h-9 text-xs">
                    <TableCell className="text-center font-mono text-slate-400">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-mono font-semibold text-slate-900">
                      {s.sessionNo}
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatDateTime(s.completedAt)}
                    </TableCell>
                    <TableCell>{s.location.name}</TableCell>
                    <TableCell>{s.createdBy.name}</TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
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
      </TableSection>
    </div>
  );
}
