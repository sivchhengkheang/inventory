"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Boxes,
  ChevronRight,
  DollarSign,
  Download,
  FileCheck2,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  School,
  Send,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import {
  CancellationNoteSheet,
  DeliveryNoteSheet,
  triggerDeliveryNotePrint,
  type DeliveryNoteData,
  type DeliveryNoteItemRow,
} from "@/components/shared/delivery-note-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import {
  ProofPhotoUploadField,
  ProofPhotoViewerButton,
} from "@/components/shared/proof-photo-field";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { buildExportHref } from "@/lib/export-url";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { calculateWarrantyEnd, formatWarrantySummary } from "@/lib/warranty";
import {
  ALLOCATION_TYPES,
  getAllocationTypeMeta,
} from "@/modules/deployments/allocation-types";
import {
  cancelDeploymentAction,
  confirmDeploymentDeliveryAction,
  markDeploymentReturnedAction,
} from "@/modules/deployments/deployments.actions";

export interface DeploymentRow {
  id: string;
  deploymentNo: string;
  allocationType: string;
  recipientName: string | null;
  recipientPhone: string | null;
  handoverDate: Date | string;
  warrantyMonths: number;
  stationCount: number;
  setCount?: number | null;
  setUnitPrice?: string | null;
  serverSetCount?: number | null;
  serverSetUnitPrice?: string | null;
  customSegments?: Array<{
    id: string;
    segmentId: string | null;
    title: string;
    setCount: number;
    unitPrice: string | null;
  }>;
  discountAmount?: string | null;
  unitPrice: string | null;
  totalAmount: string | null;
  returnedAt: Date | string | null;
  cancelledAt?: Date | string | null;
  cancelReason?: string | null;
  handoverSignedBy?: string | null;
  handoverSignedAt?: Date | string | null;
  handoverSignature?: string | null;
  handoverProofImage?: string | null;
  activeUnitsOut?: number;
  inTransitCount?: number;
  scrappedUnits?: number;
  notes: string | null;
  funder: { id: string; name: string; phone: string | null } | null;
  school: {
    id: string;
    name: string;
    province?: string | null;
    address?: string | null;
    focalPerson?: string | null;
    phone?: string | null;
  } | null;
  labLocation: { id: string; name: string } | null;
  components?: Array<{
    id: string;
    serialNumber: string;
    status: string;
    item: { sku: string; name: string };
  }>;
  deliveryItems?: DeliveryNoteItemRow[];
  _count: { stations: number; components: number };
}

const ALLOCATION_FILTERS = [
  { value: "ALL", label: "All" },
  ...ALLOCATION_TYPES,
  { value: "RETURNED", label: "Returned" },
  { value: "CANCELLED", label: "Cancelled" },
];

export function DeploymentsView({
  deployments,
}: {
  deployments: DeploymentRow[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<
    "order" | "items" | "total" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [slipDeployment, setSlipDeployment] = useState<DeploymentRow | null>(
    null,
  );
  const [cancelSlipDeployment, setCancelSlipDeployment] =
    useState<DeploymentRow | null>(null);
  const [signName, setSignName] = useState("");
  const [signPhone, setSignPhone] = useState("");
  const [signProofImage, setSignProofImage] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<DeploymentRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  function toggleSort(field: "order" | "items" | "total") {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }

  const filterCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: deployments.length,
      RETURNED: 0,
      CANCELLED: 0,
    };
    for (const d of deployments) {
      counts[d.allocationType] = (counts[d.allocationType] ?? 0) + 1;
      if (d.returnedAt) counts.RETURNED += 1;
      if (d.cancelledAt) counts.CANCELLED += 1;
    }
    return counts;
  }, [deployments]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = deployments.filter((d) => {
      if (typeFilter === "RETURNED") {
        if (!d.returnedAt) return false;
      } else if (typeFilter === "CANCELLED") {
        if (!d.cancelledAt) return false;
      } else if (typeFilter !== "ALL" && d.allocationType !== typeFilter) {
        return false;
      }

      if (!q) return true;
      return (
        d.deploymentNo.toLowerCase().includes(q) ||
        (d.recipientName ?? "").toLowerCase().includes(q) ||
        (d.recipientPhone ?? "").toLowerCase().includes(q) ||
        (d.funder?.name ?? "").toLowerCase().includes(q) ||
        (d.school?.name ?? "").toLowerCase().includes(q) ||
        (d.labLocation?.name ?? "").toLowerCase().includes(q) ||
        (d.notes ?? "").toLowerCase().includes(q)
      );
    });
    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortField === "order") {
        return a.deploymentNo.localeCompare(b.deploymentNo) * mult;
      }
      if (sortField === "items") {
        const qa = a.activeUnitsOut ?? (a._count.components || a.stationCount);
        const qb = b.activeUnitsOut ?? (b._count.components || b.stationCount);
        return (qa - qb) * mult;
      }
      const ta = a.totalAmount ? Number(a.totalAmount) : 0;
      const tb = b.totalAmount ? Number(b.totalAmount) : 0;
      return (ta - tb) * mult;
    });
  }, [deployments, typeFilter, query, sortField, sortDirection]);

  const totalUnits = filtered.reduce(
    (sum, d) =>
      sum + (d.activeUnitsOut ?? (d._count.components || d.stationCount)),
    0,
  );
  const totalScrapped = filtered.reduce(
    (sum, d) => sum + (d.scrappedUnits ?? 0),
    0,
  );
  const totalValue = filtered.reduce(
    (sum, d) =>
      sum +
      (d.cancelledAt && typeFilter !== "CANCELLED"
        ? 0
        : d.totalAmount
          ? Number(d.totalAmount)
          : 0),
    0,
  );
  const activeTesting = deployments.filter(
    (d) => d.allocationType === "TESTING" && !d.returnedAt && !d.cancelledAt,
  ).length;
  const returnedCount = deployments.filter((d) => Boolean(d.returnedAt)).length;

  function openDeliveryNote(d: DeploymentRow) {
    setSlipDeployment(d);
    setSignName(
      d.handoverSignedBy || d.school?.focalPerson || d.recipientName || "",
    );
    setSignPhone(d.recipientPhone || d.school?.phone || d.funder?.phone || "");
    setSignProofImage(d.handoverProofImage ?? null);
  }

  function handleConfirmSign() {
    if (!slipDeployment) return;
    const typeMeta = getAllocationTypeMeta(slipDeployment.allocationType);
    if (!signName.trim()) {
      toast.error(`Enter ${typeMeta.receiverFieldLabel.toLowerCase()}`);
      return;
    }
    if (!signPhone.trim()) {
      toast.error("Enter contact number");
      return;
    }
    if (!signProofImage) {
      toast.error("Upload reference photo before confirming");
      return;
    }
    const target = slipDeployment;
    startTransition(async () => {
      const res = await confirmDeploymentDeliveryAction({
        deploymentId: target.id,
        handoverSignedBy: signName.trim(),
        recipientPhone: signPhone.trim(),
        handoverSignature: signName.trim(),
        handoverProofImage: signProofImage,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Confirmed delivery & signed by ${res.data.handoverSignedBy}`,
      );
      setSlipDeployment((prev) =>
        prev
          ? {
              ...prev,
              handoverSignedBy: res.data.handoverSignedBy,
              handoverSignedAt: new Date().toISOString(),
              recipientPhone: res.data.recipientPhone ?? prev.recipientPhone,
              handoverProofImage: res.data.handoverProofImage,
              inTransitCount: 0,
            }
          : prev,
      );
      router.refresh();
    });
  }

  function buildDeliveryNoteData(d: DeploymentRow): DeliveryNoteData {
    const items: DeliveryNoteItemRow[] =
      d.deliveryItems && d.deliveryItems.length > 0
        ? d.deliveryItems
        : d.components && d.components.length > 0
          ? [
              {
                name: d.components[0]?.item.name || "Hardware Package",
                qty: d.components.length,
                remarkLines: [],
              },
            ]
          : [
              {
                name: d.school
                  ? `${d.school.name} Package`
                  : "Deployment Items",
                qty: d.stationCount,
                remarkLines: [],
              },
            ];

    const toName = d.school?.name ?? d.recipientName ?? d.funder?.name ?? "—";
    const contactPerson = d.school
      ? d.recipientName || d.handoverSignedBy || d.school.focalPerson || ""
      : d.handoverSignedBy && d.handoverSignedBy !== toName
        ? d.handoverSignedBy
        : "";

    return {
      deploymentNo: d.deploymentNo,
      allocationType: d.allocationType,
      date: formatDate(d.handoverDate),
      toName,
      contactPerson,
      phoneNumber: d.recipientPhone || d.school?.phone || d.funder?.phone || "",
      province: d.school?.province || "",
      address: d.school?.address || "",
      items,
      koompiRepName: null,
      schoolRepName: d.handoverSignedBy || null,
      signedAtLabel: d.handoverSignedAt ? formatDate(d.handoverSignedAt) : null,
      note: d.notes || null,
      cancelledAt: d.cancelledAt ? formatDate(d.cancelledAt) : null,
      cancelReason: d.cancelReason ?? null,
      originalItemCount: d.stationCount,
    };
  }

  function openPrintDialog(d: DeploymentRow) {
    if (d.cancelledAt) {
      setSlipDeployment(null);
      setCancelSlipDeployment(d);
      return;
    }
    setCancelSlipDeployment(null);
    openDeliveryNote(d);
  }

  function handleMarkReturned(id: string, no: string) {
    startTransition(async () => {
      const res = await markDeploymentReturnedAction(id);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${no} marked as returned to stock`);
      router.refresh();
    });
  }

  function handleConfirmCancel() {
    if (!cancelTarget) return;
    const target = cancelTarget;
    startTransition(async () => {
      const res = await cancelDeploymentAction({
        deploymentId: target.id,
        reason: cancelReason.trim() || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const nextReason = cancelReason.trim() || null;
      toast.success(
        `Cancelled ${target.deploymentNo} and returned items to stock`,
      );
      setCancelTarget(null);
      setCancelReason("");
      if (slipDeployment?.id === target.id) {
        setSlipDeployment(null);
      }
      setCancelSlipDeployment({
        ...target,
        cancelledAt: new Date().toISOString(),
        cancelReason: nextReason,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-3.5">
      <PageHeader
        title="Deployments"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter />
            <a
              href={buildExportHref("allocations", searchParams)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 gap-1.5 px-3 text-xs",
              )}
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              Export
            </a>
            <Link
              href="/deployments/new"
              className={cn(
                buttonVariants({ size: "sm" }),
                "h-9 px-3.5 text-xs",
              )}
            >
              <Plus className="h-4 w-4" />
              New Deployment
            </Link>
          </div>
        }
      />

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="clay-surface flex items-center justify-between gap-3 rounded-xl border border-white/80 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Orders</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-slate-900">
              {filtered.length}
              {filtered.length !== deployments.length ? (
                <span className="ml-1 text-xs font-normal text-slate-400">
                  / {deployments.length}
                </span>
              ) : null}
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
            <Send className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="clay-surface flex items-center justify-between gap-3 rounded-xl border border-white/80 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Items Out</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-sky-700">
              {totalUnits}
              {totalScrapped > 0 ? (
                <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                  ({totalScrapped} RMA)
                </span>
              ) : null}
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <Boxes className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="clay-surface flex items-center justify-between gap-3 rounded-xl border border-white/80 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Total Value
            </p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {formatCurrency(totalValue)}
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <DollarSign className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="clay-surface flex items-center justify-between gap-3 rounded-xl border border-white/80 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-medium text-slate-500">
              Demo / Returned
            </p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums text-slate-900">
              <span className="text-amber-600">{activeTesting}</span>
              <span className="mx-1 text-sm font-normal text-slate-400">/</span>
              <span className="text-rose-600">{returnedCount}</span>
            </p>
          </div>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <RotateCcw className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>

      <TableSection
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search order #, recipient, school..."
              className="h-8 w-56 text-xs sm:w-64"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {ALLOCATION_FILTERS.map((opt) => {
                const count = filterCounts[opt.value] ?? 0;
                if (
                  opt.value !== "ALL" &&
                  count === 0 &&
                  typeFilter !== opt.value
                ) {
                  return null;
                }
                const active = typeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTypeFilter(opt.value)}
                    className={filterPillClassName(active)}
                  >
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Send}
              title={
                query.trim() || typeFilter !== "ALL"
                  ? "No deployments match this filter"
                  : "No deployments yet"
              }
              action={
                deployments.length === 0 ? (
                  <Link
                    href="/deployments/new"
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "h-8 text-xs",
                    )}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Deployment
                  </Link>
                ) : undefined
              }
            />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <SortableTableHead
                  label="Order"
                  active={sortField === "order"}
                  direction={sortDirection}
                  onSort={() => toggleSort("order")}
                />
                <TableHead>Type</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Destination</TableHead>
                <SortableTableHead
                  label="Items"
                  active={sortField === "items"}
                  direction={sortDirection}
                  onSort={() => toggleSort("items")}
                />
                <SortableTableHead
                  label="Total"
                  active={sortField === "total"}
                  direction={sortDirection}
                  onSort={() => toggleSort("total")}
                />
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((d) => {
                const warrantyEnd = calculateWarrantyEnd(
                  new Date(d.handoverDate),
                  d.warrantyMonths,
                );
                const summary = formatWarrantySummary(warrantyEnd);
                const qty =
                  d.activeUnitsOut ?? (d._count.components || d.stationCount);
                const recipient = d.recipientName ?? d.funder?.name ?? "—";
                const phone = d.recipientPhone ?? d.funder?.phone ?? null;
                const destination = d.school
                  ? `${d.school.name}${d.labLocation ? ` · ${d.labLocation.name}` : ""}`
                  : (d.labLocation?.name ?? "External");
                const canReturn =
                  !d.returnedAt &&
                  !d.cancelledAt &&
                  d.allocationType !== "SCHOOL" &&
                  qty > 0;
                const canCancel =
                  !d.handoverSignedBy && !d.returnedAt && !d.cancelledAt;

                return (
                  <TableRow
                    key={d.id}
                    className={cn(
                      "h-11 text-xs",
                      d.cancelledAt ? "bg-slate-50/70 opacity-75" : undefined,
                    )}
                  >
                    <TableCell>
                      <CodePill className="px-1.5 py-0.5 text-[10.5px]">
                        {d.deploymentNo}
                      </CodePill>
                      <div className="tabular-nums mt-0.5 text-[10.5px] text-muted-foreground">
                        {formatDate(d.handoverDate)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={d.allocationType} />
                    </TableCell>
                    <TableCell className="max-w-[160px]">
                      <div className="truncate font-semibold text-slate-900">
                        {recipient}
                      </div>
                      {phone ? (
                        <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                          {phone}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell
                      className="max-w-[180px] truncate text-slate-700"
                      title={destination}
                    >
                      {destination}
                    </TableCell>
                    <TableCell className="font-semibold tabular-nums">
                      <div>
                        <span>{qty}</span>
                        {(d.scrappedUnits ?? 0) > 0 ? (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            (+{d.scrappedUnits} RMA)
                          </span>
                        ) : null}
                      </div>
                      {d.setCount && d.setCount > 0 ? (
                        <div className="text-[10px] font-normal text-sky-700">
                          {d.setCount} mini set{d.setCount === 1 ? "" : "s"}
                        </div>
                      ) : null}
                      {d.serverSetCount && d.serverSetCount > 0 ? (
                        <div className="text-[10px] font-normal text-indigo-700">
                          {d.serverSetCount} server set
                          {d.serverSetCount === 1 ? "" : "s"}
                        </div>
                      ) : null}
                      {(d.customSegments ?? []).map((cs) => (
                        <div
                          key={cs.id}
                          className="text-[10px] font-normal text-teal-700"
                        >
                          {cs.setCount} {cs.title}
                        </div>
                      ))}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "font-semibold tabular-nums",
                        d.cancelledAt
                          ? "text-slate-400 line-through"
                          : "text-slate-900",
                      )}
                    >
                      <div>
                        {d.totalAmount ? formatCurrency(d.totalAmount) : "—"}
                      </div>
                      {!d.cancelledAt && d.setCount && d.setUnitPrice ? (
                        <div className="text-[10px] font-normal text-slate-500">
                          {formatCurrency(d.setUnitPrice)}/set
                        </div>
                      ) : null}
                      {!d.cancelledAt &&
                      d.serverSetCount &&
                      d.serverSetUnitPrice ? (
                        <div className="text-[10px] font-normal text-indigo-600">
                          {formatCurrency(d.serverSetUnitPrice)}/srv
                        </div>
                      ) : null}
                      {!d.cancelledAt &&
                      d.discountAmount &&
                      Number(d.discountAmount) > 0 ? (
                        <div className="text-[10px] font-normal text-amber-700">
                          -{formatCurrency(d.discountAmount)} off
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-[180px]">
                      <div className="flex flex-col items-start gap-0.5">
                        {d.cancelledAt ? (
                          <>
                            <StatusBadge value="CANCELLED" />
                            {d.cancelReason ? (
                              <span
                                className="max-w-[160px] truncate text-[10.5px] text-slate-500"
                                title={d.cancelReason}
                              >
                                {d.cancelReason}
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <>
                            {d.returnedAt ? (
                              <StatusBadge value="RETURNED" />
                            ) : (
                              <span
                                className={cn(
                                  "text-xs font-medium",
                                  summary.valid
                                    ? "text-emerald-700"
                                    : "text-rose-600",
                                )}
                              >
                                {summary.label}
                              </span>
                            )}
                            {d.handoverSignedBy ? (
                              <div className="flex flex-wrap items-center justify-start gap-1">
                                <span className="max-w-[125px] truncate text-[10.5px] font-medium text-emerald-700">
                                  Signed · {d.handoverSignedBy}
                                </span>
                                {d.handoverProofImage ? (
                                  <ProofPhotoViewerButton
                                    src={d.handoverProofImage}
                                    deploymentNo={d.deploymentNo}
                                    signedBy={d.handoverSignedBy}
                                    compact
                                  />
                                ) : null}
                              </div>
                            ) : !d.returnedAt ? (
                              <span className="max-w-[140px] truncate text-[10.5px] font-medium text-amber-700">
                                Pending Sign
                                {(d.inTransitCount ?? 0) > 0
                                  ? " (Transit)"
                                  : ""}
                              </span>
                            ) : null}
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-start gap-1">
                        {d.school ? (
                          <Link
                            href={`/schools/${d.school.id}`}
                            className={cn(rowActionClassName, "h-7 px-2.5")}
                          >
                            View
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openPrintDialog(d)}
                            className={cn(rowActionClassName, "h-7 px-2.5")}
                          >
                            <FileCheck2 className="h-3 w-3" />
                            {d.cancelledAt ? "Cancel Note" : "Note"}
                          </button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={`More actions for ${d.deploymentNo}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-200/70 hover:text-slate-800 group-hover/row:opacity-100 data-popup-open:bg-slate-200/70 data-popup-open:opacity-100"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem
                              onClick={() => openPrintDialog(d)}
                              className="text-xs"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              {d.cancelledAt
                                ? "Print Cancellation Note"
                                : "Delivery Note"}
                            </DropdownMenuItem>
                            {!d.handoverSignedBy &&
                            !d.returnedAt &&
                            !d.cancelledAt ? (
                              <DropdownMenuItem
                                onClick={() => openDeliveryNote(d)}
                                className="text-xs"
                              >
                                <FileCheck2 className="h-3.5 w-3.5" />
                                Confirm Delivery &amp; Sign
                              </DropdownMenuItem>
                            ) : null}
                            {d.school ? (
                              <DropdownMenuItem className="p-0 text-xs">
                                <Link
                                  href={`/schools/${d.school.id}`}
                                  className="flex w-full items-center gap-1.5 px-2 py-1.5"
                                >
                                  <School className="h-3.5 w-3.5" />
                                  Open School
                                </Link>
                              </DropdownMenuItem>
                            ) : null}
                            {canReturn || canCancel ? (
                              <>
                                <DropdownMenuSeparator />
                                {canReturn ? (
                                  <DropdownMenuItem
                                    disabled={pending}
                                    onClick={() =>
                                      handleMarkReturned(d.id, d.deploymentNo)
                                    }
                                    className="text-xs"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Mark Returned
                                  </DropdownMenuItem>
                                ) : null}
                                {canCancel ? (
                                  <DropdownMenuItem
                                    disabled={pending}
                                    onClick={() => {
                                      setCancelReason("");
                                      setCancelTarget(d);
                                    }}
                                    className="text-xs text-rose-600 focus:text-rose-600"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    Cancel Deployment
                                  </DropdownMenuItem>
                                ) : null}
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </TableSection>

      <Dialog
        open={Boolean(slipDeployment)}
        onOpenChange={(v) => {
          if (!v) setSlipDeployment(null);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
          <DialogHeader className="print:hidden">
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8 text-sm">
              <span>Delivery Note · {slipDeployment?.deploymentNo}</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => triggerDeliveryNotePrint(true)}
              >
                <Printer className="h-3.5 w-3.5 text-sky-600" />
                Print Delivery Note (2 Copies)
              </Button>
            </DialogTitle>
          </DialogHeader>
          {slipDeployment ? (
            <div className="space-y-4 text-xs print:space-y-0">
              {!slipDeployment.handoverSignedBy &&
              !slipDeployment.returnedAt &&
              !slipDeployment.cancelledAt ? (
                <div className="flex flex-wrap items-end gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 print:hidden">
                  <div className="min-w-[180px] flex-1 space-y-1">
                    <span className="block text-[11px] font-semibold text-amber-900">
                      Confirm Delivery &amp;{" "}
                      {
                        getAllocationTypeMeta(slipDeployment.allocationType)
                          .signStepTitle
                      }{" "}
                      *
                    </span>
                    <Input
                      required
                      value={signName}
                      onChange={(e) => setSignName(e.target.value)}
                      placeholder={`${getAllocationTypeMeta(slipDeployment.allocationType).receiverFieldLabel} *`}
                      className="h-8 bg-white text-xs"
                    />
                  </div>
                  <div className="w-40 space-y-1">
                    <span className="block text-[11px] font-medium text-amber-800">
                      Contact Number *
                    </span>
                    <Input
                      required
                      type="tel"
                      value={signPhone}
                      onChange={(e) => setSignPhone(e.target.value)}
                      placeholder="012 345 678"
                      className="h-8 bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-amber-800">
                      Reference Photo *
                    </span>
                    <ProofPhotoUploadField
                      value={signProofImage}
                      onChange={setSignProofImage}
                      disabled={pending}
                      folder="deliveries"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-3 text-xs"
                    disabled={
                      pending ||
                      !signName.trim() ||
                      !signPhone.trim() ||
                      !signProofImage
                    }
                    onClick={handleConfirmSign}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    {pending ? "Confirming..." : "Confirm Delivery & Sign"}
                  </Button>
                </div>
              ) : slipDeployment.handoverSignedBy &&
                slipDeployment.handoverProofImage ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 print:hidden">
                  <span className="text-[11px] font-medium text-emerald-800">
                    Confirmed delivered &amp; signed by{" "}
                    <strong>{slipDeployment.handoverSignedBy}</strong>
                  </span>
                  <ProofPhotoViewerButton
                    src={slipDeployment.handoverProofImage}
                    deploymentNo={slipDeployment.deploymentNo}
                    signedBy={slipDeployment.handoverSignedBy}
                  />
                </div>
              ) : null}

              <DeliveryNoteSheet data={buildDeliveryNoteData(slipDeployment)} />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelSlipDeployment)}
        onOpenChange={(v) => {
          if (!v) setCancelSlipDeployment(null);
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
          <DialogHeader className="print:hidden">
            <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-8 text-sm">
              <span>
                Cancellation Confirmation · {cancelSlipDeployment?.deploymentNo}
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => triggerDeliveryNotePrint(true)}
              >
                <Printer className="h-3.5 w-3.5 text-rose-600" />
                Print Cancellation Note (2 Copies)
              </Button>
            </DialogTitle>
          </DialogHeader>
          {cancelSlipDeployment ? (
            <div className="space-y-4 text-xs print:space-y-0">
              <CancellationNoteSheet
                data={buildDeliveryNoteData(cancelSlipDeployment)}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(v) => {
          if (!v && !pending) {
            setCancelTarget(null);
            setCancelReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">
              Cancel Deployment · {cancelTarget?.deploymentNo}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-slate-600">
              All serialized units and bulk accessories from this deployment
              will be returned to inventory stock.
            </p>
            <div className="space-y-1">
              <span className="block font-medium text-slate-700">
                Reason (optional)
              </span>
              <Input
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Wrong school or wrong items selected"
                className="h-9 text-xs"
                disabled={pending}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                disabled={pending}
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason("");
                }}
              >
                Keep Deployment
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-8 text-xs"
                disabled={pending}
                onClick={handleConfirmCancel}
              >
                <XCircle className="h-3.5 w-3.5" />
                {pending ? "Cancelling..." : "Cancel & Return to Stock"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
