"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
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
  Search,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { InlineCopyIcon } from "@/components/shared/copy-button";
import {
  CancellationNoteSheet,
  DeliveryNoteSheet,
  triggerDeliveryNotePrint,
} from "@/components/shared/delivery-note-sheet";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileGroupHeader,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import { PageHeader } from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import {
  ProofPhotoUploadField,
  ProofPhotoViewerButton,
} from "@/components/shared/proof-photo-field";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { StatusBadge } from "@/components/shared/status-badge";
import { YearGroupHeaderRow } from "@/components/shared/year-group";
import { useGlobalYear } from "@/components/layout/global-year-provider";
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
import {
  buildDeliveryNoteDataFromDeployment,
  type DeliveryNoteData,
  type DeliveryNoteItemRow,
} from "@/modules/deployments/delivery-note-items";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { calculateWarrantyEnd, formatWarrantySummary } from "@/lib/warranty";
import { filterByYear, groupByYear } from "@/lib/year-group";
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
    item: { name: string };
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
  const { canManageInventory } = useStaffRole();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [typeFilter, setTypeFilter] = useState("ALL");
  const { selectedYear: yearFilter } = useGlobalYear();
  const [collapsedYears, setCollapsedYears] = useState<Record<string, boolean>>(
    {},
  );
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

  function toggleYearCollapse(key: string) {
    setCollapsedYears((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const yearScopedDeployments = useMemo(
    () => filterByYear(deployments, yearFilter, (d) => d.handoverDate),
    [deployments, yearFilter],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: yearScopedDeployments.length,
      RETURNED: 0,
      CANCELLED: 0,
    };
    for (const d of yearScopedDeployments) {
      counts[d.allocationType] = (counts[d.allocationType] ?? 0) + 1;
      if (d.returnedAt) counts.RETURNED += 1;
      if (d.cancelledAt) counts.CANCELLED += 1;
    }
    return counts;
  }, [yearScopedDeployments]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = yearScopedDeployments.filter((d) => {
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
  }, [yearScopedDeployments, typeFilter, query, sortField, sortDirection]);

  const groupedByYear = useMemo(
    () => groupByYear(filtered, (d) => d.handoverDate),
    [filtered],
  );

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
  const unsignedCount = yearScopedDeployments.filter(
    (d) => !d.handoverSignedBy && !d.returnedAt && !d.cancelledAt,
  ).length;
  const activeTesting = yearScopedDeployments.filter(
    (d) => d.allocationType === "TESTING" && !d.returnedAt && !d.cancelledAt,
  ).length;
  const returnedCount = yearScopedDeployments.filter((d) =>
    Boolean(d.returnedAt),
  ).length;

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
    return buildDeliveryNoteDataFromDeployment(d);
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
    if (
      !window.confirm(
        `Mark ${no} as returned? All items in this deployment will be restored to stock.`,
      )
    ) {
      return;
    }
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

  function renderWarrantyCell(
    d: DeploymentRow,
    summary: ReturnType<typeof formatWarrantySummary>,
  ) {
    if (d.cancelledAt || d.returnedAt) {
      return <span className="text-slate-400">—</span>;
    }
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
          summary.valid
            ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
            : "bg-rose-50 text-rose-700 ring-rose-600/15",
        )}
      >
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            summary.valid ? "bg-emerald-500" : "bg-rose-500",
          )}
        />
        <span>
          {summary.daysLeft === null
            ? summary.label
            : summary.valid
              ? `Valid · ${summary.daysLeft}d`
              : `Expired · ${Math.abs(summary.daysLeft)}d`}
        </span>
      </span>
    );
  }

  function renderDeliveryStatusCell(d: DeploymentRow) {
    if (d.cancelledAt) {
      return (
        <span
          title={d.cancelReason ?? undefined}
          className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-rose-700 ring-1 ring-inset ring-rose-600/15"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
          <span>Cancelled</span>
        </span>
      );
    }
    if (d.returnedAt) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-slate-600 ring-1 ring-inset ring-slate-500/15">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
          <span>Returned</span>
        </span>
      );
    }
    if (d.handoverSignedBy) {
      return (
        <span
          title={`Signed by ${d.handoverSignedBy}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-emerald-700 ring-1 ring-inset ring-emerald-600/15"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
          <span>Delivered</span>
        </span>
      );
    }
    if (!canManageInventory) {
      return (
        <span
          title="Manager or Admin access required"
          className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-amber-700 ring-1 ring-inset ring-amber-600/20"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
          <span>Unsigned</span>
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          openDeliveryNote(d);
        }}
        title="Tap to confirm delivery & sign"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-amber-700 ring-1 ring-inset ring-amber-600/20 transition-all hover:bg-amber-100/90 active:scale-95"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
        <span>Unsigned</span>
      </button>
    );
  }

  function renderRowActions(
    d: DeploymentRow,
    canReturn: boolean,
    canCancel: boolean,
  ) {
    return (
      <div className="flex items-center justify-end gap-1">
        {d.school ? (
          <Link
            href={`/schools/${d.school.id}`}
            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
          >
            <span className="hidden md:inline">View</span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => openPrintDialog(d)}
            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-slate-600 transition-colors hover:text-sky-700"
          >
            <span className="hidden md:inline">{d.cancelledAt ? "Cancel Note" : "Note"}</span>
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`More actions for ${d.deploymentNo}`}
            className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem
              onClick={() => openPrintDialog(d)}
              className="text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              {d.cancelledAt ? "Print Cancellation Note" : "Delivery Note"}
            </DropdownMenuItem>
            {!d.handoverSignedBy && !d.returnedAt && !d.cancelledAt ? (
              <DropdownMenuItem
                disabled={!canManageInventory}
                title={
                  !canManageInventory
                    ? "Manager or Admin access required"
                    : undefined
                }
                onClick={() => openDeliveryNote(d)}
                className="text-xs"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                Confirm Delivery
              </DropdownMenuItem>
            ) : null}
            {canReturn || canCancel ? (
              <>
                <DropdownMenuSeparator />
                {canReturn ? (
                  <DropdownMenuItem
                    disabled={pending || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
                    onClick={() => handleMarkReturned(d.id, d.deploymentNo)}
                    className="text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Mark Returned
                  </DropdownMenuItem>
                ) : null}
                {canCancel ? (
                  <DropdownMenuItem
                    disabled={pending || !canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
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
    );
  }

  return (
    <div className="space-y-2.5 md:space-y-4">
      <PageHeader
        title="Deployments"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildExportHref("allocations", searchParams)}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8.5 gap-1.5 rounded-lg border-slate-200/90 bg-white px-3 text-xs font-medium text-slate-700 shadow-none hover:bg-slate-50",
              )}
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export
            </a>
            {canManageInventory ? (
              <Link
                href="/deployments/new"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs",
                )}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="md:hidden">New</span>
                <span className="hidden md:inline">New Deployment</span>
              </Link>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled
                title="Manager or Admin access required"
                className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="md:hidden">New</span>
                <span className="hidden md:inline">New Deployment</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Unified Overview Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200/55 overflow-hidden rounded-[14px] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.04] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0 lg:grid-cols-4 lg:divide-x lg:divide-y-0 lg:divide-slate-200/75">
        <div className="flex items-center justify-between gap-2 px-3 py-2 md:gap-3 md:px-4 md:py-3">
          <div>
            <p className="text-[10.5px] font-medium text-slate-500 md:text-[11px]">Orders</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[17px] leading-tight font-bold tracking-[-0.02em] tabular-nums text-slate-900 md:text-lg md:font-semibold md:tracking-tight">
                {filtered.length}
              </span>
              {filtered.length !== deployments.length ? (
                <span className="text-[10.5px] text-slate-400 md:text-[11px]">
                  of {deployments.length}
                </span>
              ) : null}
            </div>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100/80 text-slate-500 md:h-7.5 md:w-7.5">
            <Send className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-l border-slate-200/55 px-3 py-2 md:gap-3 md:border-slate-200/75 md:px-4 md:py-3 lg:border-l-0">
          <div>
            <p className="text-[10.5px] font-medium text-slate-500 md:text-[11px]">
              <span className="md:hidden">Out</span>
              <span className="hidden md:inline">Items Out</span>
            </p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-[17px] leading-tight font-bold tracking-[-0.02em] tabular-nums text-slate-900 md:text-lg md:font-semibold md:tracking-tight">
                {totalUnits}
              </span>
              {totalScrapped > 0 ? (
                <span className="text-[10.5px] text-slate-400 md:text-[11px]">
                  +{totalScrapped} RMA
                </span>
              ) : null}
            </div>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 md:h-7.5 md:w-7.5">
            <Boxes className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 px-3 py-2 md:gap-3 md:px-4 md:py-3">
          <div>
            <p className="text-[10.5px] font-medium text-slate-500 md:text-[11px]">
              <span className="md:hidden">Value</span>
              <span className="hidden md:inline">Total Value</span>
            </p>
            <p className="mt-0.5 text-[17px] leading-tight font-bold tracking-[-0.02em] tabular-nums text-slate-900 md:text-lg md:font-semibold md:tracking-tight">
              {formatCurrency(totalValue)}
            </p>
          </div>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 md:h-7.5 md:w-7.5">
            <DollarSign className="h-3.5 w-3.5" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 border-l border-slate-200/55 px-3 py-2 md:gap-3 md:border-slate-200/75 md:px-4 md:py-3 lg:border-l-0">
          <div>
            <p className="text-[10.5px] font-medium text-slate-500 md:text-[11px]">
              <span className="md:hidden">Unsigned</span>
              <span className="hidden md:inline">Awaiting Sign</span>
            </p>
            <div className="mt-0.5 flex items-baseline gap-1 md:gap-1.5">
              <span
                className={cn(
                  "text-[17px] leading-tight font-bold tracking-[-0.02em] tabular-nums md:text-lg md:font-semibold md:tracking-tight",
                  unsignedCount > 0 ? "text-amber-600" : "text-emerald-600",
                )}
              >
                {unsignedCount}
              </span>
              <span className="hidden text-[11px] text-slate-400 md:inline">
                {returnedCount > 0
                  ? `${returnedCount} returned`
                  : activeTesting > 0
                    ? `${activeTesting} demo`
                    : "pending"}
              </span>
            </div>
          </div>
          <span
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg md:h-7.5 md:w-7.5",
              unsignedCount > 0
                ? "bg-amber-50 text-amber-600"
                : "bg-emerald-50 text-emerald-600",
            )}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
          </span>
        </div>
      </section>

      {/* Unified Table Workspace */}
      <section className="overflow-hidden rounded-[14px] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.04] md:rounded-xl md:border md:border-slate-200/85 md:shadow-none md:ring-0">
        <div className="flex flex-col gap-1.5 border-b border-slate-200/60 px-2.5 py-2 sm:px-4 sm:py-2.5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
            <ResponsiveFilterTabs
              value={typeFilter}
              onValueChange={setTypeFilter}
              mobilePrefix="Type"
              ariaLabel="Filter deployment type"
              options={ALLOCATION_FILTERS.filter((opt) => {
                const count = filterCounts[opt.value] ?? 0;
                return (
                  opt.value === "ALL" || count > 0 || typeFilter === opt.value
                );
              })}
            />

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search orders…"
                className="h-9 w-full rounded-[10px] border-0 bg-[#767680]/[0.08] pr-7 pl-8 text-xs placeholder:text-[#526071] focus-visible:bg-white md:h-8 md:rounded-lg md:border md:border-slate-200/80 md:bg-slate-50/70"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Send}
              title={
                query.trim() || typeFilter !== "ALL" || yearFilter !== "ALL"
                  ? "No deployments match this filter"
                  : "No deployments yet"
              }
              action={
                deployments.length === 0 ? (
                  canManageInventory ? (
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
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled
                      title="Manager or Admin access required"
                      className="h-8 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New Deployment
                    </Button>
                  )
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <MobileCardList>
              {groupedByYear.map((group) => {
                const isCollapsed = Boolean(collapsedYears[group.key]);
                const gUnits = group.items.reduce(
                  (sum, d) =>
                    sum +
                    (d.activeUnitsOut ??
                      (d._count.components || d.stationCount)),
                  0,
                );
                const gValue = group.items.reduce(
                  (sum, d) =>
                    sum +
                    (d.cancelledAt && typeFilter !== "CANCELLED"
                      ? 0
                      : d.totalAmount
                        ? Number(d.totalAmount)
                        : 0),
                  0,
                );

                return (
                  <Fragment key={`m-${group.key}`}>
                    <MobileGroupHeader
                      label={group.label}
                      count={group.items.length}
                      collapsed={isCollapsed}
                      onToggle={() => toggleYearCollapse(group.key)}
                      summary={
                        <>
                          <span className="font-medium text-slate-700">
                            {gUnits} {gUnits === 1 ? "item" : "items"}
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {formatCurrency(gValue)}
                          </span>
                        </>
                      }
                    />
                    {isCollapsed
                      ? null
                      : group.items.map((d) => {
                          const warrantyEnd = calculateWarrantyEnd(
                            new Date(d.handoverDate),
                            d.warrantyMonths,
                          );
                          const summary = formatWarrantySummary(warrantyEnd);
                          const qty =
                            d.activeUnitsOut ??
                            (d._count.components || d.stationCount);
                          const recipient =
                            d.recipientName ?? d.funder?.name ?? "—";
                          const destinationPrimary = d.school
                            ? d.school.name
                            : (d.labLocation?.name ?? "External");
                          const canReturn =
                            !d.returnedAt &&
                            !d.cancelledAt &&
                            d.allocationType !== "SCHOOL" &&
                            qty > 0;
                          const canCancel =
                            !d.handoverSignedBy &&
                            !d.returnedAt &&
                            !d.cancelledAt;

                          return (
                            <MobileRecordCard
                              key={`m-${d.id}`}
                              muted={Boolean(d.cancelledAt)}
                              onClick={() => {
                                if (d.school) {
                                  router.push(`/schools/${d.school.id}`);
                                } else {
                                  openPrintDialog(d);
                                }
                              }}
                            >
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="min-w-0">
                                  <p className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-slate-900">
                                    {destinationPrimary}
                                  </p>
                                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                    <span className="font-mono font-medium text-[#185e74]">
                                      {d.deploymentNo}
                                    </span>
                                    {" · "}
                                    {recipient}
                                    {" · "}
                                    <span className="tabular-nums">
                                      {formatDate(d.handoverDate)}
                                    </span>
                                  </p>
                                </div>
                                <div className="shrink-0 pt-0.5">
                                  {renderDeliveryStatusCell(d)}
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-0.5">
                                <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[10.5px]">
                                  <span
                                    className={cn(
                                      "font-semibold tabular-nums",
                                      d.cancelledAt
                                        ? "text-slate-400 line-through"
                                        : "text-slate-900",
                                    )}
                                  >
                                    {d.totalAmount
                                      ? formatCurrency(d.totalAmount)
                                      : "—"}
                                  </span>
                                  <span className="text-slate-400 tabular-nums">
                                    · {qty} {qty === 1 ? "pc" : "pcs"}
                                  </span>
                                  {renderWarrantyCell(d, summary)}
                                </div>
                                <div
                                  className="flex shrink-0 items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {d.handoverProofImage ? (
                                    <ProofPhotoViewerButton
                                      src={d.handoverProofImage}
                                      deploymentNo={d.deploymentNo}
                                      signedBy={d.handoverSignedBy}
                                      compact
                                    />
                                  ) : null}
                                  {renderRowActions(d, canReturn, canCancel)}
                                </div>
                              </div>
                            </MobileRecordCard>
                          );
                        })}
                  </Fragment>
                );
              })}
            </MobileCardList>

            <div className="hidden md:block">
            <Table className="w-full min-w-[1100px] 2xl:min-w-0 2xl:table-fixed [&_td]:px-2.5 2xl:[&_td]:px-3 [&_td:first-child]:pl-4 2xl:[&_td:first-child]:pl-5 [&_td:last-child]:pr-4 2xl:[&_td:last-child]:pr-5 [&_th]:px-2.5 2xl:[&_th]:px-3 [&_th:first-child]:pl-4 2xl:[&_th:first-child]:pl-5 [&_th:last-child]:pr-4 2xl:[&_th:last-child]:pr-5">
                <TableHeader className="bg-slate-50/90 [&_tr]:border-b [&_tr]:border-slate-200/75">
                  <TableRow className="h-8.5 bg-transparent">
                    <SortableTableHead
                      label="Order"
                      active={sortField === "order"}
                      direction={sortDirection}
                      onSort={() => toggleSort("order")}
                      className="h-8.5 w-[13%] py-1.5"
                      buttonClassName="px-0.5 text-[11px] font-medium normal-case tracking-normal text-slate-500"
                    />
                    <TableHead className="h-8.5 w-[12%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Recipient
                    </TableHead>
                    <TableHead className="h-8.5 w-[17%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Destination
                    </TableHead>
                    <TableHead className="h-8.5 w-[8%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Type
                    </TableHead>
                    <SortableTableHead
                      label="Items"
                      active={sortField === "items"}
                      direction={sortDirection}
                      onSort={() => toggleSort("items")}
                      className="h-8.5 w-[7.5%] py-1.5"
                      buttonClassName="px-0.5 text-[11px] font-medium normal-case tracking-normal text-slate-500"
                    />
                    <SortableTableHead
                      label="Total"
                      active={sortField === "total"}
                      direction={sortDirection}
                      onSort={() => toggleSort("total")}
                      className="h-8.5 w-[8%] py-1.5"
                      buttonClassName="px-0.5 text-[11px] font-medium normal-case tracking-normal text-slate-500"
                    />
                    <TableHead className="h-8.5 w-[10.5%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Warranty
                    </TableHead>
                    <TableHead className="h-8.5 w-[9%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Status
                    </TableHead>
                    <TableHead className="h-8.5 w-[7%] py-1.5 text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Proof
                    </TableHead>
                    <TableHead className="h-8.5 w-[8%] py-1.5 text-right text-[11px] font-medium normal-case tracking-normal text-slate-500">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="[&_tr:last-child]:border-b-0">
                  {groupedByYear.map((group) => {
                    const isCollapsed = Boolean(collapsedYears[group.key]);
                    const gUnits = group.items.reduce(
                      (sum, d) =>
                        sum +
                        (d.activeUnitsOut ??
                          (d._count.components || d.stationCount)),
                      0,
                    );
                    const gValue = group.items.reduce(
                      (sum, d) =>
                        sum +
                        (d.cancelledAt && typeFilter !== "CANCELLED"
                          ? 0
                          : d.totalAmount
                            ? Number(d.totalAmount)
                            : 0),
                      0,
                    );
                    const gSchool = group.items.filter(
                      (d) => !d.cancelledAt && d.allocationType === "SCHOOL",
                    ).length;
                    const gSale = group.items.filter(
                      (d) => !d.cancelledAt && d.allocationType === "CUSTOMER",
                    ).length;
                    const gStations = group.items.reduce(
                      (sum, d) => sum + (d.cancelledAt ? 0 : d.stationCount || 0),
                      0,
                    );

                    return (
                      <Fragment key={group.key}>
                        <YearGroupHeaderRow
                          colSpan={10}
                          yearLabel={group.label}
                          count={group.items.length}
                          unitLabel="orders"
                          collapsed={isCollapsed}
                          onToggle={() => toggleYearCollapse(group.key)}
                          summary={
                            <>
                              {gSchool > 0 ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-700">
                                  School: {gSchool}
                                </span>
                              ) : null}
                              {gSale > 0 ? (
                                <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[10.5px] font-medium text-violet-700">
                                  Sale: {gSale}
                                </span>
                              ) : null}
                              {gStations > 0 ? (
                                <span className="text-slate-500">
                                  {gStations} desks/stations
                                </span>
                              ) : null}
                              <span className="font-medium text-slate-700">
                                {gUnits} {gUnits === 1 ? "item" : "items"}
                              </span>
                              <span className="font-semibold text-emerald-700">
                                {formatCurrency(gValue)}
                              </span>
                            </>
                          }
                        />
                        {isCollapsed
                          ? null
                          : group.items.map((d) => {
                              const warrantyEnd = calculateWarrantyEnd(
                                new Date(d.handoverDate),
                                d.warrantyMonths,
                              );
                              const summary = formatWarrantySummary(warrantyEnd);
                              const qty =
                                d.activeUnitsOut ??
                                (d._count.components || d.stationCount);
                              const recipient =
                                d.recipientName ?? d.funder?.name ?? "—";
                              const phone =
                                d.recipientPhone ?? d.funder?.phone ?? null;
                              const destinationPrimary = d.school
                                ? d.school.name
                                : (d.labLocation?.name ?? "External");
                              const destinationSecondary =
                                d.school && d.labLocation
                                  ? d.labLocation.name
                                  : null;
                              const destinationTitle = destinationSecondary
                                ? `${destinationPrimary} · ${destinationSecondary}`
                                : destinationPrimary;
                              const canReturn =
                                !d.returnedAt &&
                                !d.cancelledAt &&
                                d.allocationType !== "SCHOOL" &&
                                qty > 0;
                              const canCancel =
                                !d.handoverSignedBy &&
                                !d.returnedAt &&
                                !d.cancelledAt;

                              return (
                                <TableRow
                                  key={d.id}
                                  className={cn(
                                    "border-b border-slate-100/90 bg-white text-xs transition-colors hover:bg-slate-50/75",
                                    d.cancelledAt
                                      ? "bg-slate-50/50 opacity-75"
                                      : undefined,
                                  )}
                                >
                                  <TableCell className="py-3.5">
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => openPrintDialog(d)}
                                        className="truncate text-left font-mono text-[12px] font-semibold tracking-tight text-slate-800 transition-colors hover:text-sky-700"
                                        title="Open delivery note"
                                      >
                                        {d.deploymentNo}
                                      </button>
                                      <InlineCopyIcon
                                        value={d.deploymentNo}
                                        className="text-slate-400 opacity-35 transition-opacity group-hover/row:opacity-100 focus:opacity-100 hover:bg-slate-100 hover:text-slate-700"
                                      />
                                    </div>
                                    <div className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                                      {formatDate(d.handoverDate)}
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-3.5">
                                    <div
                                      className="truncate text-[12.5px] font-medium text-slate-800"
                                      title={recipient}
                                    >
                                      {recipient}
                                    </div>
                                    {phone ? (
                                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                                        {phone}
                                      </div>
                                    ) : null}
                                  </TableCell>
                                  <TableCell
                                    className="py-3.5"
                                    title={destinationTitle}
                                  >
                                    <div className="truncate text-[12.5px] font-medium text-slate-700">
                                      {destinationPrimary}
                                    </div>
                                    {destinationSecondary ? (
                                      <div className="mt-0.5 truncate text-[11px] text-slate-400">
                                        {destinationSecondary}
                                      </div>
                                    ) : null}
                                  </TableCell>
                                  <TableCell className="py-3.5">
                                    <StatusBadge value={d.allocationType} />
                                  </TableCell>
                                  <TableCell className="py-3.5 text-[12.5px] font-medium tabular-nums text-slate-700">
                                    <div>
                                      <span>
                                        {qty} {qty === 1 ? "item" : "items"}
                                      </span>
                                      {(d.scrappedUnits ?? 0) > 0 ? (
                                        <span className="ml-1 text-[11px] font-normal text-slate-400">
                                          (+{d.scrappedUnits} RMA)
                                        </span>
                                      ) : null}
                                    </div>
                                    {d.setCount && d.setCount > 0 ? (
                                      <div className="truncate text-[11px] font-normal text-slate-400">
                                        {d.setCount} mini set
                                        {d.setCount === 1 ? "" : "s"}
                                      </div>
                                    ) : null}
                                    {d.serverSetCount && d.serverSetCount > 0 ? (
                                      <div className="truncate text-[11px] font-normal text-slate-400">
                                        {d.serverSetCount} server set
                                        {d.serverSetCount === 1 ? "" : "s"}
                                      </div>
                                    ) : null}
                                    {(d.customSegments ?? []).map((cs) => (
                                      <div
                                        key={cs.id}
                                        className="truncate text-[11px] font-normal text-slate-400"
                                      >
                                        {cs.setCount} {cs.title}
                                      </div>
                                    ))}
                                  </TableCell>
                                  <TableCell
                                    className={cn(
                                      "py-3.5 text-[12.5px] font-semibold tabular-nums",
                                      d.cancelledAt
                                        ? "text-slate-400 line-through"
                                        : "text-slate-900",
                                    )}
                                  >
                                    <div>
                                      {d.totalAmount
                                        ? formatCurrency(d.totalAmount)
                                        : "—"}
                                    </div>
                                    {!d.cancelledAt &&
                                    d.setCount &&
                                    d.setUnitPrice ? (
                                      <div className="truncate text-[11px] font-normal text-slate-400">
                                        {formatCurrency(d.setUnitPrice)}/set
                                      </div>
                                    ) : null}
                                    {!d.cancelledAt &&
                                    d.serverSetCount &&
                                    d.serverSetUnitPrice ? (
                                      <div className="truncate text-[11px] font-normal text-slate-400">
                                        {formatCurrency(d.serverSetUnitPrice)}
                                        /srv
                                      </div>
                                    ) : null}
                                    {!d.cancelledAt &&
                                    d.discountAmount &&
                                    Number(d.discountAmount) > 0 ? (
                                      <div className="truncate text-[11px] font-normal text-amber-600">
                                        -{formatCurrency(d.discountAmount)} off
                                      </div>
                                    ) : null}
                                  </TableCell>
                                  <TableCell className="py-3.5">
                                    {renderWarrantyCell(d, summary)}
                                  </TableCell>
                                  <TableCell className="py-3.5">
                                    {renderDeliveryStatusCell(d)}
                                  </TableCell>
                                  <TableCell className="py-3.5">
                                    {d.handoverProofImage ? (
                                      <ProofPhotoViewerButton
                                        src={d.handoverProofImage}
                                        deploymentNo={d.deploymentNo}
                                        signedBy={d.handoverSignedBy}
                                        compact
                                      />
                                    ) : d.handoverSignedBy ? (
                                      <span
                                        className="truncate text-[11px] text-slate-500"
                                        title={`Signed · ${d.handoverSignedBy}`}
                                      >
                                        {d.handoverSignedBy}
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="py-3.5 text-right">
                                    {renderRowActions(d, canReturn, canCancel)}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Subtle Dribbble-style table summary footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-2 text-[11px] text-slate-500">
              <span>
                Showing <strong className="font-medium text-slate-700">{filtered.length}</strong>{" "}
                {filtered.length === 1 ? "order" : "orders"} ·{" "}
                <strong className="font-medium text-slate-700">{totalUnits}</strong>{" "}
                {totalUnits === 1 ? "item" : "items"} ·{" "}
                <strong className="font-medium text-slate-700">
                  {formatCurrency(totalValue)}
                </strong>
              </span>
              {sortField ? (
                <button
                  type="button"
                  onClick={() => setSortField(null)}
                  className="text-[11px] font-medium text-sky-700 hover:underline"
                >
                  Reset order
                </button>
              ) : (
                <span>Latest first</span>
              )}
            </div>
          </>
        )}
      </section>

      <Dialog
        open={Boolean(slipDeployment)}
        onOpenChange={(v) => {
          if (!v) setSlipDeployment(null);
        }}
      >
        <DialogContent mobileFullScreen className="overflow-y-auto sm:max-h-[92vh] sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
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
                      Confirm Delivery ·{" "}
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
                      !canManageInventory ||
                      !signName.trim() ||
                      !signPhone.trim() ||
                      !signProofImage
                    }
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
                    onClick={handleConfirmSign}
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    {pending ? "Confirming..." : "Confirm Delivery"}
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
        <DialogContent mobileFullScreen className="overflow-y-auto sm:max-h-[92vh] sm:max-w-5xl print:max-h-none print:max-w-none print:overflow-visible">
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
            <DialogTitle className="text-sm font-semibold">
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
                disabled={pending || !canManageInventory}
                title={
                  !canManageInventory
                    ? "Manager or Admin access required"
                    : undefined
                }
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
