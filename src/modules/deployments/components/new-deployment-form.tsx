"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Plus,
  Printer,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  filterPillClassName,
  PageHeader,
  SurfaceSection,
} from "@/components/shared/page-palette";
import {
  StockBulkPicker,
  StockSerialPicker,
  type StockBulkOption,
  type StockSerialOption,
} from "@/components/shared/stock-serial-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import { createDeploymentAction } from "@/modules/deployments/deployments.actions";
import { createSchoolLabAction } from "@/modules/parties/parties.actions";

const ALLOCATION_TYPES = [
  { value: "SCHOOL", label: "School" },
  { value: "PARTNER", label: "Partner" },
  { value: "CUSTOMER", label: "Sale" },
  { value: "DONATE", label: "Donate" },
  { value: "TEAM", label: "Team" },
  { value: "TESTING", label: "Demo" },
];

const WIZARD_STEPS = [
  { id: 1, title: "Send To" },
  { id: 2, title: "Pick Items" },
  { id: 3, title: "Check List" },
  { id: 4, title: "Sign & Save" },
];

interface SchoolLabSummary {
  id: string;
  name: string;
  itemCount: number;
}

export function NewDeploymentForm({
  founders,
  schools: initialSchools,
  availableComponents,
  bulkItems,
  initialSchoolId,
  initialLabId,
}: {
  founders: Array<{ id: string; name: string; organization: string | null }>;
  schools: Array<{
    id: string;
    name: string;
    locations: SchoolLabSummary[];
  }>;
  availableComponents: StockSerialOption[];
  bulkItems: StockBulkOption[];
  initialSchoolId?: string;
  initialLabId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState(1);

  const [schoolsList, setSchoolsList] = useState(initialSchools);
  const [addLabOpen, setAddLabOpen] = useState(false);
  const [newLabName, setNewLabName] = useState("");

  const [allocationType, setAllocationType] = useState("SCHOOL");
  const [founderId, setFounderId] = useState(founders[0]?.id ?? "");
  const [schoolId, setSchoolId] = useState(
    initialSchoolId ?? initialSchools[0]?.id ?? ""
  );
  const selectedSchool = schoolsList.find((s) => s.id === schoolId);
  const initialLab =
    (initialLabId
      ? selectedSchool?.locations.find((l) => l.id === initialLabId)
      : undefined) ?? selectedSchool?.locations[0];
  const [labLocationId, setLabLocationId] = useState(initialLab?.id ?? "");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [handoverDate, setHandoverDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [warrantyMonths, setWarrantyMonths] = useState("12");
  const [unitPrice, setUnitPrice] = useState("");

  const [miniPcSerials, setMiniPcSerials] = useState<string[]>([]);
  const [monitorSerials, setMonitorSerials] = useState<string[]>([]);
  const [extraSerials, setExtraSerials] = useState<string[]>([]);
  const [bulkCounts, setBulkCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");

  const [handoverSignedBy, setHandoverSignedBy] = useState("");
  const [handoverSignature, setHandoverSignature] = useState("");
  const [createdReceipt, setCreatedReceipt] = useState<{
    id: string;
    deploymentNo: string;
  } | null>(null);

  const isSchool = allocationType === "SCHOOL";

  const availableMiniPcs = availableComponents.filter(
    (c) => c.item.category === "MINI_PC"
  );
  const availableMonitors = availableComponents.filter(
    (c) => c.item.category === "MONITOR"
  );
  const availableExtras = availableComponents.filter(
    (c) => c.item.category !== "MINI_PC" && c.item.category !== "MONITOR"
  );

  function applyLabSelection(lab?: SchoolLabSummary) {
    setLabLocationId(lab?.id ?? "");
  }

  function handleSchoolChange(nextId: string) {
    setSchoolId(nextId);
    const sc = schoolsList.find((s) => s.id === nextId);
    applyLabSelection(sc?.locations[0]);
  }

  function handleLabChange(nextLabId: string) {
    const lab = selectedSchool?.locations.find((l) => l.id === nextLabId);
    applyLabSelection(lab);
  }

  function handleCreateInlineLab(e: React.FormEvent) {
    e.preventDefault();
    if (!schoolId || !newLabName.trim()) return;
    startTransition(async () => {
      const res = await createSchoolLabAction({
        schoolId,
        name: newLabName.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const createdLab: SchoolLabSummary = {
        id: res.data.id,
        name: res.data.name,
        itemCount: 0,
      };
      setSchoolsList((prev) =>
        prev.map((s) =>
          s.id === schoolId
            ? { ...s, locations: [...s.locations, createdLab] }
            : s
        )
      );
      applyLabSelection(createdLab);
      setNewLabName("");
      setAddLabOpen(false);
      toast.success(`Added "${createdLab.name}" to ${selectedSchool?.name ?? "school"}`);
    });
  }

  const bulkSelected = Object.entries(bulkCounts)
    .map(([itemId, qty]) => ({ itemId, quantity: Number(qty) || 0 }))
    .filter((b) => b.quantity > 0);

  const selectedSerials = Array.from(
    new Set([...miniPcSerials, ...monitorSerials, ...extraSerials])
  );
  const bulkUnitsCount = bulkSelected.reduce((s, b) => s + b.quantity, 0);
  const totalSelectedUnits = selectedSerials.length + bulkUnitsCount;

  const estimatedCatalogValue = (() => {
    const compPriceMap = new Map(
      availableComponents.map((c) => [
        c.serialNumber,
        c.item.unitPrice ? Number(c.item.unitPrice) : 0,
      ])
    );
    const bulkPriceMap = new Map(
      bulkItems.map((b) => [b.id, b.unitPrice ? Number(b.unitPrice) : 0])
    );
    const serialTotal = selectedSerials.reduce(
      (s, sn) => s + (compPriceMap.get(sn) ?? 0),
      0
    );
    const bulkTotal = bulkSelected.reduce(
      (s, b) => s + b.quantity * (bulkPriceMap.get(b.itemId) ?? 0),
      0
    );
    return serialTotal + bulkTotal;
  })();

  const manualPriceNum = unitPrice ? Number(unitPrice) : 0;
  const reviewTotalValue =
    manualPriceNum > 0
      ? manualPriceNum * Math.max(1, totalSelectedUnits)
      : estimatedCatalogValue;

  const founderName =
    founders.find((f) => f.id === founderId)?.name ?? "—";
  const labName =
    selectedSchool?.locations.find((l) => l.id === labLocationId)?.name ?? "—";

  function canProceedStep1() {
    if (isSchool) {
      return Boolean(founderId && schoolId && labLocationId);
    }
    return Boolean(recipientName.trim() || founderId);
  }

  function canProceedStep2() {
    return totalSelectedUnits > 0;
  }

  function handleNext() {
    if (step === 1 && !canProceedStep1()) {
      toast.error(
        isSchool
          ? "Select sponsor, school, and target lab"
          : "Enter recipient name or select a partner"
      );
      return;
    }
    if (step === 2 && !canProceedStep2()) {
      toast.error("Select at least one item or accessory from stock");
      return;
    }
    setStep((s) => Math.min(4, s + 1));
  }

  function handleSubmit() {
    if (!handoverSignedBy.trim()) {
      toast.error("Enter the name of the person signing the handover");
      return;
    }
    startTransition(async () => {
      const res = await createDeploymentAction({
        allocationType,
        founderId: founderId || null,
        schoolId: isSchool ? schoolId : null,
        labLocationId: isSchool ? labLocationId : null,
        recipientName: recipientName || null,
        recipientPhone: recipientPhone || null,
        handoverDate,
        warrantyMonths: Number(warrantyMonths),
        stationCount: Math.max(1, totalSelectedUnits),
        unitPrice: unitPrice || null,
        miniPcSerials,
        monitorSerials,
        extraSerials,
        bulkItems: bulkSelected,
        notes,
        handoverSignedBy,
        handoverSignature: handoverSignature || handoverSignedBy,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Handover completed: ${res.data.deploymentNo}`);
      setCreatedReceipt(res.data);
    });
  }

  if (createdReceipt) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Saved!"
          subtitle={`Order ${createdReceipt.deploymentNo} is saved`}
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs print:hidden"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" />
              Print Slip
            </Button>
          }
        />

        <SurfaceSection bodyClassName="space-y-4 text-xs">
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-900">
            <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-bold">
                {createdReceipt.deploymentNo} · Signed & Saved
              </p>
              <p className="text-emerald-700">
                Signed by <strong>{handoverSignedBy}</strong> on {handoverDate}.
                Stock counts are updated.
              </p>
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border bg-slate-50/80 p-4 sm:grid-cols-3">
            <div>
              <p className="text-muted-foreground">Type</p>
              <p className="font-semibold">{allocationType}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Send To</p>
              <p className="font-semibold">
                {isSchool
                  ? `${selectedSchool?.name ?? "—"} · ${labName}`
                  : recipientName || founderName}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Items & Value</p>
              <p className="font-mono font-semibold">
                {totalSelectedUnits} item(s) · {formatCurrency(reviewTotalValue)}
              </p>
            </div>
          </div>

          {selectedSerials.length > 0 ? (
            <div className="space-y-1">
              <p className="font-semibold text-slate-700">
                Serials ({selectedSerials.length})
              </p>
              <p className="rounded-lg border bg-white p-3 font-mono text-[11px] text-slate-700">
                {selectedSerials.join(", ")}
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 print:hidden">
            <Link
              href="/deployments"
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-9 text-xs")}
            >
              All Deployments
            </Link>
            <Button
              type="button"
              size="sm"
              className="h-9 text-xs"
              onClick={() => router.push("/inventory")}
            >
              Go to Stock
            </Button>
          </div>
        </SurfaceSection>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="New Deployment"
        subtitle="Send items from HQ stock and get a signature"
        backHref="/deployments"
      />

      {/* 4-step progress strip */}
      <div className="grid gap-2 sm:grid-cols-4">
        {WIZARD_STEPS.map((ws) => {
          const active = step === ws.id;
          const done = step > ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => {
                if (ws.id < step) setStep(ws.id);
              }}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-all",
                active
                  ? "border-sky-500 bg-sky-50/70 text-sky-900 shadow-sm"
                  : done
                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                    : "border-border/80 bg-white text-slate-500"
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                  active
                    ? "bg-sky-600 text-white"
                    : done
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-500"
                )}
              >
                {done ? "✓" : ws.id}
              </span>
              <span className="font-semibold">{ws.title}</span>
            </button>
          );
        })}
      </div>

      <SurfaceSection bodyClassName="space-y-5">
        {step === 1 ? (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Send Type</Label>
              <div className="flex flex-wrap gap-1.5">
                {ALLOCATION_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setAllocationType(t.value)}
                    className={filterPillClassName(allocationType === t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {isSchool ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Sponsor *</Label>
                  <Select
                    value={founderId}
                    onValueChange={(v) => v && setFounderId(v)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue>
                        {(() => {
                          const f = founders.find((item) => item.id === founderId);
                          return f
                            ? `${f.name}${f.organization ? ` (${f.organization})` : ""}`
                            : "Select sponsor";
                        })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {founders.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                          {f.organization ? ` (${f.organization})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">School *</Label>
                  <Select
                    value={schoolId}
                    onValueChange={(v) => v && handleSchoolChange(v)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue>
                        {schoolsList.find((s) => s.id === schoolId)?.name ??
                          "Select school"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {schoolsList.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Lab *</Label>
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={labLocationId}
                      onValueChange={(v) => v && handleLabChange(v)}
                    >
                      <SelectTrigger className="h-9 flex-1 text-xs">
                        <SelectValue>
                          {selectedSchool?.locations.find((l) => l.id === labLocationId)
                            ?.name ?? "Select lab"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {(selectedSchool?.locations ?? []).map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name} ({l.itemCount} items)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="h-9 w-9 shrink-0"
                      onClick={() => {
                        const nextNum = (selectedSchool?.locations.length ?? 0) + 1;
                        setNewLabName(`Computer Lab ${nextNum}`);
                        setAddLabOpen(true);
                      }}
                      disabled={!schoolId}
                      aria-label="Add new lab to school"
                      title="Add another lab to this school"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Name / Company *</Label>
                  <Input
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Person or group name"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phone</Label>
                  <Input
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="012 345 678"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Sponsor (optional)</Label>
                  <Select
                    value={founderId || "__none__"}
                    onValueChange={(v) =>
                      setFounderId(!v || v === "__none__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue>
                        {founderId
                          ? founders.find((f) => f.id === founderId)?.name ?? "Optional"
                          : "None"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {founders.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Date *</Label>
                <Input
                  type="date"
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Warranty (months)</Label>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(e.target.value)}
                  className="h-9 font-mono text-xs"
                />
              </div>
              {!isSchool ? (
                <div className="space-y-1">
                  <Label className="text-xs">Price Each ($)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="Default price"
                    className="h-9 font-mono text-xs"
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : step === 2 ? (
          <div className="space-y-4">
            {isSchool ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200/80 bg-sky-50/60 px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-sky-950">
                    Sending items to {selectedSchool?.name ?? "—"} · {labName}
                  </p>
                  <p className="text-sky-800/80">
                    Pick items from HQ stock below — they will appear in this lab&apos;s category list.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="rounded-md border border-sky-200 bg-white px-2 py-1 text-sky-900">
                    Mini PC: {miniPcSerials.length}
                  </span>
                  <span className="rounded-md border border-sky-200 bg-white px-2 py-1 text-sky-900">
                    Monitor: {monitorSerials.length}
                  </span>
                  {bulkUnitsCount > 0 ? (
                    <span className="rounded-md border border-sky-200 bg-white px-2 py-1 text-sky-900">
                      Accessories: {bulkUnitsCount}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div
              className={cn(
                "grid gap-4",
                availableExtras.length > 0 ? "lg:grid-cols-3" : "lg:grid-cols-2"
              )}
            >
              <div className="space-y-1.5">
                <Label className="text-xs">
                  Mini PC S/N ({availableMiniPcs.length} in HQ)
                </Label>
                <StockSerialPicker
                  value={miniPcSerials}
                  onChange={setMiniPcSerials}
                  options={availableMiniPcs}
                  placeholder="Select Mini PC S/N from stock..."
                  searchPlaceholder="Search Mini PC S/N or model..."
                  emptyStockText="No Mini PC in HQ stock"
                  testId="mini-pc-stock-picker"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  Monitor S/N ({availableMonitors.length} in HQ)
                </Label>
                <StockSerialPicker
                  value={monitorSerials}
                  onChange={setMonitorSerials}
                  options={availableMonitors}
                  placeholder="Select Monitor S/N from stock..."
                  searchPlaceholder="Search Monitor S/N or model..."
                  emptyStockText="No Monitor in HQ stock"
                  testId="monitor-stock-picker"
                />
              </div>

              {availableExtras.length > 0 ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    Other S/N Items ({availableExtras.length} in HQ)
                  </Label>
                  <StockSerialPicker
                    value={extraSerials}
                    onChange={setExtraSerials}
                    options={availableExtras}
                    placeholder="Select other S/N from stock..."
                    searchPlaceholder="Search S/N or item..."
                    emptyStockText="No other S/N in HQ stock"
                    testId="extra-stock-picker"
                  />
                </div>
              ) : null}
            </div>

            {bulkItems.length > 0 ? (
              <div className="space-y-2 border-t pt-4">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">
                    Accessories (Keyboard & Mouse, Mouse Pad & Spare Parts)
                  </Label>
                  <span className="text-[11px] text-muted-foreground">
                    {isSchool
                      ? `Assigned to ${labName} · Strictly from HQ Stock`
                      : "Strictly from HQ Stock"}
                  </span>
                </div>
                <StockBulkPicker
                  items={bulkItems}
                  selectedCounts={bulkCounts}
                  onChange={setBulkCounts}
                  defaultQuantity={1}
                  testId="accessory-stock-picker"
                />
              </div>
            ) : null}
          </div>
        ) : step === 3 ? (
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border bg-slate-50 p-3">
                <p className="text-muted-foreground">Type</p>
                <p className="mt-1 font-semibold text-slate-900">
                  {allocationType}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <p className="text-muted-foreground">S/N Items</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {selectedSerials.length}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <p className="text-muted-foreground">Bulk Items</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {bulkUnitsCount}
                </p>
              </div>
              <div className="rounded-xl border bg-emerald-50/60 p-3">
                <p className="text-emerald-700">Total Value</p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-800">
                  {formatCurrency(reviewTotalValue)}
                </p>
              </div>
            </div>

            <div className="rounded-xl border p-4 space-y-2">
              <p className="font-semibold text-slate-800">Summary</p>
              <p className="text-slate-600">
                <strong>To:</strong>{" "}
                {isSchool
                  ? `${selectedSchool?.name ?? "—"} · ${labName} (${totalSelectedUnits} item(s))`
                  : recipientName || founderName}
              </p>
              <p className="text-slate-600">
                <strong>Sponsor:</strong> {founderName} ·{" "}
                <strong>Date:</strong> {handoverDate} ·{" "}
                <strong>Warranty:</strong> {warrantyMonths} mo
              </p>
              {selectedSerials.length > 0 ? (
                <p className="font-mono text-[11px] text-slate-600">
                  <strong>Serials:</strong> {selectedSerials.join(", ")}
                </p>
              ) : null}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Note</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any extra note..."
                className="h-9 text-xs"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
              <FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
              <div>
                <p className="font-semibold">
                  Receiver Signature
                </p>
                <p className="text-sky-700">
                  Receiver checked {totalSelectedUnits} item(s) ({formatCurrency(reviewTotalValue)}) and received them cleanly.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs">Receiver Name *</Label>
                <Input
                  required
                  value={handoverSignedBy}
                  onChange={(e) => setHandoverSignedBy(e.target.value)}
                  placeholder="Full name of receiver"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Sign / Paper Slip #</Label>
                <Input
                  value={handoverSignature}
                  onChange={(e) => setHandoverSignature(e.target.value)}
                  placeholder="Initials or slip code"
                  className="h-9 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 text-xs"
            onClick={() => (step > 1 ? setStep(step - 1) : router.back())}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {step > 1 ? "Back" : "Cancel"}
          </Button>

          {step < 4 ? (
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={handleNext}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              className="h-9 px-5 text-xs"
              disabled={pending || !handoverSignedBy.trim()}
              onClick={handleSubmit}
            >
              <Send className="h-3.5 w-3.5" />
              {pending ? "Saving..." : "Save & Sign"}
            </Button>
          )}
        </div>
      </SurfaceSection>

      <Dialog open={addLabOpen} onOpenChange={setAddLabOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Add Lab to {selectedSchool?.name ?? "School"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateInlineLab} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Lab Name</Label>
              <Input
                autoFocus
                required
                value={newLabName}
                onChange={(e) => setNewLabName(e.target.value)}
                placeholder="Computer Lab 2"
                className="h-9 text-sm"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Create Lab
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
