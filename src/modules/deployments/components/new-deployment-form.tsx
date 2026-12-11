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
  DeliveryNoteSheet,
  triggerDeliveryNotePrint,
  type DeliveryNoteData,
} from "@/components/shared/delivery-note-sheet";
import { normalizePriceDraft } from "@/components/shared/edit-product-prices-dialog";
import {
  filterPillClassName,
  PageHeader,
  ProfitLossPill,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, computeProfitLoss, formatCurrency } from "@/lib/utils";
import {
  confirmDeploymentDeliveryAction,
  createDeploymentAction,
} from "@/modules/deployments/deployments.actions";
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
    province?: string | null;
    address?: string | null;
    focalPerson?: string | null;
    phone?: string | null;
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
  const initialSchoolIdResolved =
    initialSchoolId ?? initialSchools[0]?.id ?? "";
  const initialSchoolObj = initialSchools.find(
    (s) => s.id === initialSchoolIdResolved,
  );
  const [schoolId, setSchoolId] = useState(initialSchoolIdResolved);
  const selectedSchool = schoolsList.find((s) => s.id === schoolId);
  const initialLab =
    (initialLabId
      ? selectedSchool?.locations.find((l) => l.id === initialLabId)
      : undefined) ?? selectedSchool?.locations[0];
  const [labLocationId, setLabLocationId] = useState(initialLab?.id ?? "");
  const [recipientName, setRecipientName] = useState(
    initialSchoolObj?.focalPerson ?? "",
  );
  const [recipientPhone, setRecipientPhone] = useState(
    initialSchoolObj?.phone ?? "",
  );
  const [handoverDate, setHandoverDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [warrantyMonths, setWarrantyMonths] = useState("12");
  const [productSaleCosts, setProductSaleCosts] = useState<
    Record<string, string>
  >({});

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
    signedBy: string | null;
  } | null>(null);

  const isSchool = allocationType === "SCHOOL";

  const availableMiniPcs = availableComponents.filter(
    (c) => c.item.category === "MINI_PC",
  );
  const availableMonitors = availableComponents.filter(
    (c) => c.item.category === "MONITOR",
  );
  const availableExtras = availableComponents.filter(
    (c) => c.item.category !== "MINI_PC" && c.item.category !== "MONITOR",
  );

  function applyLabSelection(lab?: SchoolLabSummary) {
    setLabLocationId(lab?.id ?? "");
  }

  function handleSchoolChange(nextId: string) {
    setSchoolId(nextId);
    const sc = schoolsList.find((s) => s.id === nextId);
    applyLabSelection(sc?.locations[0]);
    setRecipientName(sc?.focalPerson ?? "");
    setRecipientPhone(sc?.phone ?? "");
  }

  function handleAllocationTypeChange(nextType: string) {
    setAllocationType(nextType);
    if (nextType === "SCHOOL") {
      setRecipientName(selectedSchool?.focalPerson ?? "");
      setRecipientPhone(selectedSchool?.phone ?? "");
    } else {
      setRecipientName("");
      setRecipientPhone("");
    }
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
            : s,
        ),
      );
      applyLabSelection(createdLab);
      setNewLabName("");
      setAddLabOpen(false);
      toast.success(
        `Added "${createdLab.name}" to ${selectedSchool?.name ?? "school"}`,
      );
    });
  }

  const bulkSelected = Object.entries(bulkCounts)
    .map(([itemId, qty]) => ({ itemId, quantity: Number(qty) || 0 }))
    .filter((b) => b.quantity > 0);

  const selectedSerials = Array.from(
    new Set([...miniPcSerials, ...monitorSerials, ...extraSerials]),
  );
  const bulkUnitsCount = bulkSelected.reduce((s, b) => s + b.quantity, 0);
  const totalSelectedUnits = selectedSerials.length + bulkUnitsCount;

  interface DeploymentCheckRow {
    itemId: string;
    name: string;
    subtitle: string;
    qty: number;
    serials: string[];
    remarkLines: string[];
    buyUnitPrice: number | null;
    totalBuyValue: number;
    defaultSaleCost: string | null;
  }

  const checkedProductRows: DeploymentCheckRow[] = (() => {
    const map = new Map<
      string,
      DeploymentCheckRow & { specsSet: Set<string> }
    >();
    const compMap = new Map(
      availableComponents.map((c) => [c.serialNumber, c]),
    );

    for (const sn of selectedSerials) {
      const comp = compMap.get(sn);
      if (!comp) continue;
      const key = comp.item.id ?? comp.item.sku;
      const buyPrice = comp.item.unitPrice ? Number(comp.item.unitPrice) : null;
      const existing = map.get(key);
      if (existing) {
        existing.qty += 1;
        existing.serials.push(sn);
        existing.totalBuyValue += buyPrice ?? 0;
        if (existing.buyUnitPrice === null && buyPrice !== null) {
          existing.buyUnitPrice = buyPrice;
        }
      } else {
        const specsSet = new Set<string>();
        if (comp.item.model) specsSet.add(comp.item.model);
        if (comp.item.cpu) specsSet.add(`CPU: ${comp.item.cpu}`);
        if (comp.item.ram) specsSet.add(`RAM: ${comp.item.ram}`);
        if (comp.item.storage) specsSet.add(`Storage: ${comp.item.storage}`);
        if (comp.item.specs) specsSet.add(comp.item.specs);
        map.set(key, {
          itemId: key,
          name: comp.item.name,
          subtitle: comp.item.model || comp.item.sku,
          qty: 1,
          serials: [sn],
          remarkLines: [],
          specsSet,
          buyUnitPrice: buyPrice,
          totalBuyValue: buyPrice ?? 0,
          defaultSaleCost: comp.item.saleCost ?? null,
        });
      }
    }

    const bulkMap = new Map(bulkItems.map((b) => [b.id, b]));
    for (const b of bulkSelected) {
      const item = bulkMap.get(b.itemId);
      if (!item) continue;
      const buyPrice = item.unitPrice ? Number(item.unitPrice) : null;
      const specsSet = new Set<string>();
      if (item.model) specsSet.add(item.model);
      if (item.storage) specsSet.add(item.storage);
      if (item.specs) specsSet.add(item.specs);
      map.set(item.id, {
        itemId: item.id,
        name: item.name,
        subtitle: item.model || item.sku,
        qty: b.quantity,
        serials: [],
        remarkLines: [],
        specsSet,
        buyUnitPrice: buyPrice,
        totalBuyValue: (buyPrice ?? 0) * b.quantity,
        defaultSaleCost: item.saleCost ?? null,
      });
    }

    return Array.from(map.values()).map(({ specsSet, ...row }) => ({
      ...row,
      remarkLines: Array.from(specsSet),
    }));
  })();

  function getRowSaleCostDraft(row: DeploymentCheckRow): string {
    return row.itemId in productSaleCosts
      ? productSaleCosts[row.itemId]
      : (row.defaultSaleCost ?? "");
  }

  const totalBuyValue = checkedProductRows.reduce(
    (s, r) => s + r.totalBuyValue,
    0,
  );

  let totalSaleValue = 0;
  let hasAnySaleCost = false;
  let comparableBuyTotal = 0;
  let comparableSaleTotal = 0;
  let hasComparableRow = false;

  for (const row of checkedProductRows) {
    const check = normalizePriceDraft(getRowSaleCostDraft(row));
    if (!check.valid || check.normalized === null) continue;
    const lineSale = Number(check.normalized) * row.qty;
    totalSaleValue += lineSale;
    hasAnySaleCost = true;
    if (row.buyUnitPrice !== null) {
      comparableBuyTotal += row.totalBuyValue;
      comparableSaleTotal += lineSale;
      hasComparableRow = true;
    }
  }

  const totalProfitLoss = hasComparableRow
    ? comparableSaleTotal - comparableBuyTotal
    : null;
  const reviewTotalValue = hasAnySaleCost ? totalSaleValue : totalBuyValue;

  const founderName = founders.find((f) => f.id === founderId)?.name ?? "—";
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
          : "Enter recipient name or select a partner",
      );
      return;
    }
    if (step === 2 && !canProceedStep2()) {
      toast.error("Select at least one item or accessory from stock");
      return;
    }
    if (step === 3) {
      for (const row of checkedProductRows) {
        const check = normalizePriceDraft(getRowSaleCostDraft(row));
        if (!check.valid) {
          toast.error(`Invalid Sale Cost for "${row.name}"`);
          return;
        }
      }
    }
    setStep((s) => Math.min(4, s + 1));
  }

  const deliveryNoteData: DeliveryNoteData = {
    deploymentNo: createdReceipt?.deploymentNo ?? "PREVIEW",
    date: handoverDate,
    toName: isSchool
      ? (selectedSchool?.name ?? "—")
      : recipientName || founderName,
    contactPerson:
      recipientName.trim() ||
      createdReceipt?.signedBy ||
      (isSchool ? selectedSchool?.focalPerson : "") ||
      "",
    phoneNumber:
      recipientPhone.trim() || (isSchool ? selectedSchool?.phone : "") || "",
    province: (isSchool ? selectedSchool?.province : "") || "",
    address: (isSchool ? selectedSchool?.address : "") || "",
    items: checkedProductRows.map((row) => ({
      name: row.name,
      qty: row.qty,
      remarkLines: row.remarkLines,
    })),
    koompiRepName: null,
    schoolRepName: createdReceipt?.signedBy || null,
    signedAtLabel: createdReceipt?.signedBy ? handoverDate : null,
    note: notes || null,
  };

  function handleSaveDeployment() {
    const saleCostsPayload: Array<{ itemId: string; saleCost: string | null }> =
      [];
    for (const row of checkedProductRows) {
      const check = normalizePriceDraft(getRowSaleCostDraft(row));
      if (!check.valid) {
        toast.error(`Invalid Sale Cost for "${row.name}"`);
        return;
      }
      if (check.normalized !== null || row.defaultSaleCost !== null) {
        saleCostsPayload.push({
          itemId: row.itemId,
          saleCost: check.normalized,
        });
      }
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
        miniPcSerials,
        monitorSerials,
        extraSerials,
        bulkItems: bulkSelected,
        saleCosts: saleCostsPayload,
        notes,
        handoverSignedBy: null,
        handoverSignature: null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Deployment ${res.data.deploymentNo} saved (Pending Delivery). Ready to print Delivery Note or confirm signature.`,
      );
      if (!handoverSignedBy.trim()) {
        setHandoverSignedBy(
          recipientName.trim() ||
            (isSchool ? selectedSchool?.focalPerson : "") ||
            "",
        );
      }
      setCreatedReceipt({
        id: res.data.id,
        deploymentNo: res.data.deploymentNo,
        signedBy: null,
      });
    });
  }

  function handleConfirmDeliverySign() {
    if (!createdReceipt) return;
    if (!handoverSignedBy.trim()) {
      toast.error("Enter the teacher / receiver name");
      return;
    }

    startTransition(async () => {
      const res = await confirmDeploymentDeliveryAction({
        deploymentId: createdReceipt.id,
        handoverSignedBy: handoverSignedBy.trim(),
        handoverSignature: handoverSignature.trim() || handoverSignedBy.trim(),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Confirmed delivered & signed by ${res.data.handoverSignedBy}`,
      );
      setCreatedReceipt((prev) =>
        prev ? { ...prev, signedBy: res.data.handoverSignedBy } : prev,
      );
    });
  }

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <PageHeader
          title="New Deployment"
          subtitle="Send items from HQ stock and get a signature"
          backHref="/deployments"
        />
      </div>

      {/* 4-step progress strip */}
      <div className="grid gap-2 sm:grid-cols-4 print:hidden">
        {WIZARD_STEPS.map((ws) => {
          const active = step === ws.id;
          const done = step > ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => {
                if (!createdReceipt && ws.id < step) setStep(ws.id);
              }}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-all",
                active
                  ? "border-sky-500 bg-sky-50/70 text-sky-900 shadow-sm"
                  : done
                    ? "border-emerald-200 bg-emerald-50/50 text-emerald-900"
                    : "border-border/80 bg-white text-slate-500",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                  active
                    ? "bg-sky-600 text-white"
                    : done
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-500",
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
                    onClick={() => handleAllocationTypeChange(t.value)}
                    className={filterPillClassName(allocationType === t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {isSchool ? (
              <>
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
                            const f = founders.find(
                              (item) => item.id === founderId,
                            );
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
                            {selectedSchool?.locations.find(
                              (l) => l.id === labLocationId,
                            )?.name ?? "Select lab"}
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
                          const nextNum =
                            (selectedSchool?.locations.length ?? 0) + 1;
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

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Teacher / Receiver Name</Label>
                    <Input
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Teacher or receiver name"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Teacher Phone Number</Label>
                    <Input
                      value={recipientPhone}
                      onChange={(e) => setRecipientPhone(e.target.value)}
                      placeholder="e.g. 097 850 7575"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
              </>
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
                          ? (founders.find((f) => f.id === founderId)?.name ??
                            "Optional")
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

            <div className="grid gap-3 sm:grid-cols-2">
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
                    Pick items from HQ stock below — they will appear in this
                    lab&apos;s category list.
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
                availableExtras.length > 0
                  ? "lg:grid-cols-3"
                  : "lg:grid-cols-2",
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
                <p className="text-muted-foreground">Items</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {totalSelectedUnits}
                </p>
                <p className="text-[11px] text-slate-500">
                  {selectedSerials.length} S/N · {bulkUnitsCount} bulk
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <p className="text-muted-foreground">Price (Get In)</p>
                <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {totalBuyValue > 0 ? formatCurrency(totalBuyValue) : "—"}
                </p>
                <p className="text-[11px] text-slate-500">Stock cost basis</p>
              </div>
              <div className="rounded-xl border bg-emerald-50/60 p-3">
                <p className="text-emerald-700">Cost (Sale Total)</p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-800">
                  {hasAnySaleCost ? formatCurrency(totalSaleValue) : "—"}
                </p>
                <p className="text-[11px] text-emerald-700/80">
                  Set per product below
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <p className="text-muted-foreground">Profit / Loss</p>
                <div className="mt-1.5">
                  <ProfitLossPill
                    diff={totalProfitLoss}
                    className="px-2.5 py-1 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <div className="flex items-center justify-between border-b border-border/70 bg-slate-50/70 px-4 py-2.5">
                <span className="font-semibold text-slate-800">
                  Set Sale Cost per Product
                </span>
                <span className="text-[11px] text-slate-500">
                  Optional — leave blank if no sale charge
                </span>
              </div>
              <Table compact>
                <TableHeader>
                  <TableRow className="h-9 text-xs">
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Price (Get In)</TableHead>
                    <TableHead className="text-right">Cost (Sale $)</TableHead>
                    <TableHead className="text-right">Profit / Loss</TableHead>
                    <TableHead className="text-right">Sale Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checkedProductRows.map((row) => {
                    const draft = getRowSaleCostDraft(row);
                    const check = normalizePriceDraft(draft);
                    const saleUnit =
                      check.valid && check.normalized !== null
                        ? Number(check.normalized)
                        : null;
                    const lineSaleTotal =
                      saleUnit !== null ? saleUnit * row.qty : null;
                    const linePl =
                      lineSaleTotal !== null && row.buyUnitPrice !== null
                        ? lineSaleTotal - row.totalBuyValue
                        : computeProfitLoss(row.buyUnitPrice, saleUnit);

                    return (
                      <TableRow key={row.itemId} className="h-12 text-xs">
                        <TableCell className="min-w-0 max-w-[240px]">
                          <div className="truncate font-semibold text-slate-900">
                            {row.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {row.serials.length > 0
                              ? row.serials.join(", ")
                              : row.subtitle}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums text-slate-800">
                          {row.qty}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-slate-700">
                          {row.buyUnitPrice !== null
                            ? formatCurrency(row.buyUnitPrice)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="relative inline-block">
                            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400">
                              $
                            </span>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              aria-label={`Sale cost for ${row.name}`}
                              value={draft}
                              onChange={(e) =>
                                setProductSaleCosts((prev) => ({
                                  ...prev,
                                  [row.itemId]: e.target.value,
                                }))
                              }
                              placeholder="0.00"
                              className="h-8 w-28 pl-5 pr-2 text-right font-mono text-xs"
                            />
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <ProfitLossPill diff={linePl} />
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold tabular-nums text-slate-900">
                          {lineSaleTotal !== null
                            ? formatCurrency(lineSaleTotal)
                            : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="rounded-xl border p-4 space-y-1.5">
              <p className="font-semibold text-slate-800">Delivery Summary</p>
              <p className="text-slate-600">
                <strong>To:</strong>{" "}
                {isSchool
                  ? `${selectedSchool?.name ?? "—"} · ${labName} (${totalSelectedUnits} item(s))`
                  : recipientName || founderName}
              </p>
              <p className="text-slate-600">
                <strong>Type:</strong> {allocationType} ·{" "}
                <strong>Sponsor:</strong> {founderName} · <strong>Date:</strong>{" "}
                {handoverDate} · <strong>Warranty:</strong> {warrantyMonths} mo
              </p>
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
          <div className="space-y-5">
            {/* Step 4.1: Save Deployment */}
            <div
              className={cn(
                "rounded-xl border p-4 text-xs print:hidden",
                createdReceipt
                  ? "border-emerald-200 bg-emerald-50/50"
                  : "border-sky-200 bg-sky-50/50",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                      createdReceipt
                        ? "bg-emerald-600 text-white"
                        : "bg-sky-600 text-white",
                    )}
                  >
                    1
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">
                      {createdReceipt
                        ? `Deployment Saved · ${createdReceipt.deploymentNo}`
                        : "Step 1: Save Deployment (Dispatch)"}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      {createdReceipt
                        ? createdReceipt.signedBy
                          ? "Delivered & confirmed with receiver signature."
                          : "Items moved to Transit Out. Print Delivery Note now, then confirm teacher signature below when delivered."
                        : `Save ${totalSelectedUnits} item(s) (${formatCurrency(reviewTotalValue)}) for ${
                            isSchool
                              ? `${selectedSchool?.name ?? "—"} · ${labName}`
                              : recipientName || founderName
                          } and unlock Delivery Note printing.`}
                    </p>
                  </div>
                </div>

                {!createdReceipt ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 px-4 text-xs"
                    disabled={pending}
                    onClick={handleSaveDeployment}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {pending ? "Saving..." : "Save Deployment"}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 bg-white px-3.5 text-xs"
                    onClick={() => triggerDeliveryNotePrint(false)}
                  >
                    <Printer className="h-3.5 w-3.5 text-sky-600" />
                    Print Delivery Note (2-Copy Landscape)
                  </Button>
                )}
              </div>
            </div>

            {/* Step 4.2: Confirm Delivery & Teacher Sign */}
            <div
              className={cn(
                "space-y-4 rounded-xl border p-4 text-xs print:hidden",
                !createdReceipt
                  ? "border-slate-200 bg-slate-50/60 opacity-65"
                  : createdReceipt.signedBy
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-sky-300 bg-white shadow-sm",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                      createdReceipt?.signedBy
                        ? "bg-emerald-600 text-white"
                        : createdReceipt
                          ? "bg-sky-600 text-white"
                          : "bg-slate-200 text-slate-600",
                    )}
                  >
                    2
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">
                      Step 2: Confirm Delivery &amp; Teacher Sign
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {!createdReceipt
                        ? "Save the deployment above first to enable delivery confirmation."
                        : createdReceipt.signedBy
                          ? `Confirmed delivered to school and signed by ${createdReceipt.signedBy}.`
                          : "Enter the teacher / receiver name confirming items arrived at school."}
                    </p>
                  </div>
                </div>
                {createdReceipt?.signedBy ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Delivered &amp; Signed
                  </span>
                ) : null}
              </div>

              {!createdReceipt?.signedBy ? (
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">Teacher / Receiver Name *</Label>
                    <Input
                      required
                      disabled={!createdReceipt || pending}
                      value={handoverSignedBy}
                      onChange={(e) => setHandoverSignedBy(e.target.value)}
                      placeholder="Full name of teacher / receiver"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Sign / Paper Slip #</Label>
                    <Input
                      disabled={!createdReceipt || pending}
                      value={handoverSignature}
                      onChange={(e) => setHandoverSignature(e.target.value)}
                      placeholder="Initials or slip code"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 px-4 text-xs"
                    disabled={
                      pending || !createdReceipt || !handoverSignedBy.trim()
                    }
                    onClick={handleConfirmDeliverySign}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    {pending ? "Confirming..." : "Confirm Delivery & Sign"}
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Delivery Note Preview & Print Target */}
            <div className="space-y-10">
              <div className="flex items-center justify-between print:hidden">
                <p className="text-xs font-semibold text-slate-700">
                  Delivery Note Preview
                </p>
                {!createdReceipt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    className="text-xs"
                    onClick={() => triggerDeliveryNotePrint(false)}
                  >
                    <Printer className="h-3 w-3" />
                    Print Preview
                  </Button>
                ) : null}
              </div>
              <DeliveryNoteSheet data={deliveryNoteData} />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-4 print:hidden">
          {!createdReceipt ? (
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
          ) : (
            <Link
              href="/deployments"
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 text-xs",
              )}
            >
              All Deployments
            </Link>
          )}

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
          ) : createdReceipt ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                onClick={() => triggerDeliveryNotePrint(false)}
              >
                <Printer className="h-3.5 w-3.5" />
                Print Delivery Note
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9 text-xs"
                onClick={() => router.push("/inventory")}
              >
                Go to Stock
              </Button>
            </div>
          ) : (
            <span className="text-xs text-slate-500">
              Click Save Deployment above to continue
            </span>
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
