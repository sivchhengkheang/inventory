"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  List,
  MapPin,
  Monitor,
  Pencil,
  Plus,
  Search,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  CodePill,
  gridTableClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import { ResponsiveFilterTabs } from "@/components/shared/responsive-filter-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCategoryLabel, ITEM_CATEGORY_META } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { formatWarrantySummary } from "@/lib/warranty";
import {
  createSchoolLabAction,
  updateSchoolContactsAction,
} from "@/modules/parties/parties.actions";

interface LabComponentItem {
  id: string;
  serialNumber: string;
  model: string | null;
  status: string;
  warrantyEnd: Date | string | null;
  item: {
    id: string;
    name: string;
    model: string | null;
    category: string;
  };
  funder: { id: string; name: string } | null;
  deployment: {
    id: string;
    deploymentNo: string;
    handoverDate: Date | string;
  } | null;
  tickets: Array<{ id: string; ticketNo: string; status: string }>;
}

interface LabBulkBalance {
  id: string;
  quantity: number;
  item: {
    id: string;
    name: string;
    model: string | null;
    category: string;
    uom: string;
  };
}

interface LabLocation {
  id: string;
  name: string;
  mapUrl?: string | null;
  balances: LabBulkBalance[];
  components: LabComponentItem[];
}

interface SchoolDetailProps {
  school: {
    id: string;
    name: string;
    province: string | null;
    address: string | null;
    focalPerson: string | null;
    phone: string | null;
    locations: LabLocation[];
  };
}

type UnifiedLabItemRow =
  | {
      kind: "SERIALIZED";
      id: string;
      category: string;
      name: string;
      model: string | null;
      serialNumber: string;
      qtyLabel: string;
      qty: number;
      sponsorName: string | null;
      status: string;
      warrantyEnd: Date | string | null;
      openTicket: { id: string; ticketNo: string } | null;
    }
  | {
      kind: "BULK";
      id: string;
      category: string;
      name: string;
      model: string | null;
      serialNumber: null;
      qtyLabel: string;
      qty: number;
      sponsorName: string | null;
      status: string;
      warrantyEnd: null;
      openTicket: null;
    };

export function SchoolDetailView({ school }: SchoolDetailProps) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [selectedLabId, setSelectedLabId] = useState(
    school.locations[0]?.id ?? "",
  );
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [query, setQuery] = useState("");
  const [labOpen, setLabOpen] = useState(false);
  const [labName, setLabName] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const [province, setProvince] = useState(school.province ?? "");
  const [focalPerson, setFocalPerson] = useState(school.focalPerson ?? "");
  const [phone, setPhone] = useState(school.phone ?? "");
  const [mapUrl, setMapUrl] = useState(
    school.locations.find((l) => l.mapUrl)?.mapUrl ??
      (school.address?.startsWith("http") ? school.address : ""),
  );

  function handleSaveContacts(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSchoolContactsAction({
        schoolId: school.id,
        province,
        focalPerson,
        phone,
        address: mapUrl || null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("School contacts updated");
      setContactOpen(false);
      router.refresh();
    });
  }

  function handleSelectLab(nextLabId: string) {
    setSelectedLabId(nextLabId);
    setSelectedCategory("ALL");
  }

  const activeLab =
    school.locations.find((l) => l.id === selectedLabId) ?? school.locations[0];

  const schoolMapUrl =
    activeLab?.mapUrl ??
    school.locations.find((l) => l.mapUrl)?.mapUrl ??
    (school.address?.startsWith("http") ? school.address : null);

  const allLabRows = useMemo<UnifiedLabItemRow[]>(() => {
    if (!activeLab) return [];
    const serialized: UnifiedLabItemRow[] = activeLab.components.map((c) => ({
      kind: "SERIALIZED",
      id: c.id,
      category: c.item.category,
      name: c.item.name,
      model: c.model ?? c.item.model ?? null,
      serialNumber: c.serialNumber,
      qtyLabel: "1",
      qty: 1,
      sponsorName: c.funder?.name ?? null,
      status: c.status,
      warrantyEnd: c.warrantyEnd,
      openTicket: c.tickets[0] ?? null,
    }));

    const bulk: UnifiedLabItemRow[] = activeLab.balances.map((b) => ({
      kind: "BULK",
      id: b.id,
      category: b.item.category,
      name: b.item.name,
      model: b.item.model ?? null,
      serialNumber: null,
      qtyLabel: `${b.quantity} ${b.item.uom}`,
      qty: b.quantity,
      sponsorName: null,
      status: "IN_LAB",
      warrantyEnd: null,
      openTicket: null,
    }));

    const orderMap = new Map(
      ITEM_CATEGORY_META.map((c, idx) => [c.value, idx]),
    );

    return [...serialized, ...bulk].sort((a, b) => {
      const aRank = orderMap.get(a.category) ?? 99;
      const bRank = orderMap.get(b.category) ?? 99;
      if (aRank !== bRank) return aRank - bRank;
      const catCmp = a.category.localeCompare(b.category);
      if (catCmp !== 0) return catCmp;
      return (a.serialNumber ?? a.name).localeCompare(b.serialNumber ?? b.name);
    });
  }, [activeLab]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of allLabRows) {
      counts.set(row.category, (counts.get(row.category) ?? 0) + row.qty);
    }
    return counts;
  }, [allLabRows]);

  const categoryFilters = useMemo(() => {
    const baseOrder = ITEM_CATEGORY_META.map((c) => c.value);
    const extras = Array.from(categoryCounts.keys())
      .filter((c) => !baseOrder.includes(c))
      .sort();
    return [...baseOrder, ...extras];
  }, [categoryCounts]);

  const q = query.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    return allLabRows.filter((row) => {
      if (selectedCategory !== "ALL" && row.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        (row.model ?? "").toLowerCase().includes(q) ||
        (row.serialNumber ?? "").toLowerCase().includes(q) ||
        (row.sponsorName ?? "").toLowerCase().includes(q) ||
        formatCategoryLabel(row.category).toLowerCase().includes(q)
      );
    });
  }, [allLabRows, selectedCategory, q]);

  const filteredUnitTotal = useMemo(
    () => filteredRows.reduce((sum, row) => sum + row.qty, 0),
    [filteredRows],
  );

  function handleAddLab(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createSchoolLabAction({
        schoolId: school.id,
        name: labName,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Lab created");
      setLabName("");
      setLabOpen(false);
      handleSelectLab(res.data.id);
      router.refresh();
    });
  }

  return (
    <div className="min-w-0 space-y-3 overflow-x-hidden md:space-y-4">
      <div className="grid grid-cols-1 items-start gap-2 min-[1740px]:grid-cols-[1fr_minmax(0,80rem)_1fr] min-[1740px]:gap-4">
        <div className="hidden md:block min-[1740px]:flex min-[1740px]:justify-start">
          <Link
            href="/schools"
            className={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "-ml-2 h-7 gap-1.5 text-slate-600 sm:h-7 min-[1740px]:ml-0",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>

        <div className="mx-auto w-full min-w-0 max-w-7xl">
          <PageHeader
            title={school.name}
            backHref="/schools"
            mobileBackOnly
            badge={
              school.province ? (
                <span className="hidden md:inline-flex">
                  <StatusBadge value="INFO" label={school.province} tone="gray" />
                </span>
              ) : undefined
            }
            subtitle={
              [school.focalPerson, school.phone].filter(Boolean).length > 0 ? (
                <span className="hidden md:inline">
                  {[school.focalPerson, school.phone].filter(Boolean).join(" · ")}
                </span>
              ) : undefined
            }
            actions={
              <div className="flex flex-nowrap items-center gap-1.5 md:gap-2">
                {schoolMapUrl ? (
                  <a
                    href={schoolMapUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open Map"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "h-9 w-9 rounded-full border-black/[0.06] bg-white p-0 text-emerald-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:h-8.5 md:w-auto md:gap-1.5 md:rounded-lg md:border-slate-200/90 md:px-3 md:text-xs md:shadow-none",
                    )}
                  >
                    <MapPin className="h-4 w-4 md:h-3.5 md:w-3.5" />
                    <span className="hidden md:inline">Open Map</span>
                    <ExternalLink className="hidden h-3 w-3 opacity-70 md:inline" />
                  </a>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Edit Contacts"
                  className="h-9 w-9 rounded-full border-black/[0.06] bg-white p-0 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:h-8.5 md:w-auto md:rounded-lg md:border-slate-200/90 md:px-3 md:text-xs md:shadow-none"
                  disabled={!canManageInventory}
                  title={
                    !canManageInventory
                      ? "Manager or Admin access required"
                      : undefined
                  }
                  onClick={() => setContactOpen(true)}
                >
                  <Pencil className="h-4 w-4 md:h-3.5 md:w-3.5" />
                  <span className="hidden md:inline">Edit Contacts</span>
                </Button>
              </div>
            }
          />
        </div>

        <div className="hidden min-[1740px]:block" aria-hidden="true" />
      </div>

      {/* Mobile: Clean school location & contact info strip */}
      {school.province || school.focalPerson || school.phone ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-2xl bg-white px-3.5 py-2.5 text-[12px] text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ring-1 ring-black/[0.05] md:hidden">
          {school.province ? (
            <StatusBadge value="INFO" label={school.province} tone="gray" />
          ) : null}
          {school.focalPerson || school.phone ? (
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
              {[school.focalPerson, school.phone].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mx-auto w-full min-w-0 max-w-7xl space-y-3 md:space-y-4">

      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Edit School Contacts
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveContacts} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Province</Label>
              <Input
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                placeholder="Siem Reap"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Focal Person</Label>
              <Input
                value={focalPerson}
                onChange={(e) => setFocalPerson(e.target.value)}
                placeholder="Director / IT Teacher"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Phone</Label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="012 345 678"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Google Maps URL</Label>
              <Input
                type="url"
                value={mapUrl}
                onChange={(e) => setMapUrl(e.target.value)}
                placeholder="https://maps.google.com/?q=..."
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setContactOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                Save Contacts
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={labOpen} onOpenChange={setLabOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Add School Lab
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddLab} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Lab Name</Label>
              <Input
                required
                value={labName}
                onChange={(e) => setLabName(e.target.value)}
                placeholder={`Computer Lab ${school.locations.length + 1}`}
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setLabOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                Create Lab
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200/85 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-2.5">
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <ResponsiveFilterTabs
            value={activeLab?.id ?? ""}
            onValueChange={handleSelectLab}
            mobilePrefix="Lab"
            ariaLabel="Select lab"
            options={school.locations.map((lab) => ({
              value: lab.id,
              label: lab.name,
              icon: <Monitor className="h-3.5 w-3.5 opacity-80" />,
            }))}
          />
          <button
            type="button"
            disabled={!canManageInventory}
            title={
              !canManageInventory
                ? "Manager or Admin access required"
                : undefined
            }
            onClick={() => setLabOpen(true)}
            className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:border-sky-300 hover:bg-sky-50/60 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-300 disabled:hover:bg-white disabled:hover:text-slate-600 sm:w-auto"
          >
            <Plus className="h-3.5 w-3.5 text-sky-600" />
            <span>Add Lab</span>
          </button>
        </div>

        {canManageInventory ? (
          <Link
            href={`/deployments/new?schoolId=${school.id}${
              activeLab ? `&labId=${activeLab.id}` : ""
            }`}
            className={cn(
              buttonVariants({ size: "sm" }),
              "h-8.5 w-full justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium shadow-xs sm:w-auto",
            )}
          >
            <Send className="h-3.5 w-3.5" />
            Send Items to Lab
          </Link>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled
            title="Manager or Admin access required"
            className="h-8.5 w-full justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium shadow-xs sm:w-auto"
          >
            <Send className="h-3.5 w-3.5" />
            Send Items to Lab
          </Button>
        )}
      </div>

      <TableSection
        commandBar={
          <>
            <ResponsiveFilterTabs
              value={selectedCategory}
              onValueChange={setSelectedCategory}
              mobilePrefix="Category"
              ariaLabel="Filter lab items by category"
              options={[
                { value: "ALL", label: "All" },
                ...categoryFilters.map((cat) => ({
                  value: cat,
                  label: formatCategoryLabel(cat),
                })),
              ]}
            />

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search S/N, item, model..."
                className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pr-7 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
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
          </>
        }
        footer={
          filteredUnitTotal > 0 ? (
            <>
              <span>
                Showing{" "}
                <strong className="font-medium text-slate-700">
                  {filteredUnitTotal}
                </strong>{" "}
                {filteredUnitTotal === 1 ? "item" : "items"} in{" "}
                <strong className="font-medium text-slate-700">
                  {activeLab?.name ?? "Lab"}
                </strong>
              </span>
              <span>Lab hardware list</span>
            </>
          ) : undefined
        }
      >
        {!activeLab || filteredRows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={List}
              title={
                q || selectedCategory !== "ALL"
                  ? "No items match this filter"
                  : `No items in ${activeLab?.name ?? "this lab"} yet`
              }
              action={
                !q && selectedCategory === "ALL" && activeLab ? (
                  <div className="flex flex-col items-center gap-2.5">
                    <p className="text-xs text-slate-500">
                      Send Mini PCs, monitors, keyboards, or spare parts from
                      stock to equip this lab.
                    </p>
                    {canManageInventory ? (
                      <Link
                        href={`/deployments/new?schoolId=${school.id}&labId=${activeLab.id}`}
                        className={cn(
                          buttonVariants({ size: "sm" }),
                          "h-8 gap-1.5 text-xs",
                        )}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send Items to {activeLab.name}
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled
                        title="Manager or Admin access required"
                        className="h-8 gap-1.5 text-xs"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send Items to {activeLab.name}
                      </Button>
                    )}
                  </div>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <MobileCardList>
              {filteredRows.map((row) => {
                const warranty = row.warrantyEnd
                  ? formatWarrantySummary(new Date(row.warrantyEnd))
                  : null;
                return (
                  <MobileRecordCard
                    key={`m-${row.kind}-${row.id}`}
                    href={
                      row.serialNumber
                        ? `/inventory/units/${encodeURIComponent(row.serialNumber)}`
                        : undefined
                    }
                    showChevron={Boolean(row.serialNumber)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-900">
                          {row.name}
                        </p>
                        {row.serialNumber ? (
                          <p className="truncate font-mono text-[11px] font-semibold text-sky-700">
                            {row.serialNumber}
                          </p>
                        ) : (
                          <p className="text-[11px] font-semibold text-slate-600 tabular-nums">
                            {row.qtyLabel}
                          </p>
                        )}
                      </div>
                      {row.kind === "BULK" ? (
                        <StatusBadge value="ACTIVE" label="In Lab" className="shrink-0" />
                      ) : (
                        <StatusBadge value={row.status} className="shrink-0" />
                      )}
                    </div>
                    <MobileCardMeta>
                      <span>{formatCategoryLabel(row.category)}</span>
                      {row.sponsorName ? (
                        <span className="truncate">{row.sponsorName}</span>
                      ) : null}
                      {row.openTicket ? (
                        <span className="font-mono font-medium text-amber-700">
                          Ticket {row.openTicket.ticketNo}
                        </span>
                      ) : warranty ? (
                        <StatusBadge
                          value={warranty.valid ? "VALID" : "EXPIRED"}
                          label={warranty.label}
                          tone={warranty.valid ? "green" : "red"}
                        />
                      ) : null}
                    </MobileCardMeta>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
            <TableHeader>
              <TableRow className="h-8.5 bg-transparent">
                <TableHead className="w-[22%]">Item / Model</TableHead>
                <TableHead className="w-[17%]">S/N / Qty</TableHead>
                <TableHead className="w-[12%]">Category</TableHead>
                <TableHead className="w-[14%]">Sponsor</TableHead>
                <TableHead className="w-[11%]">Status</TableHead>
                <TableHead className="w-[16%]">Warranty / Service</TableHead>
                <TableHead className="w-[8%] text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row) => {
                const warranty = row.warrantyEnd
                  ? formatWarrantySummary(new Date(row.warrantyEnd))
                  : null;

                return (
                  <TableRow
                    key={`${row.kind}-${row.id}`}
                    className="text-xs"
                  >
                    <TableCell>
                      <div
                        className="truncate font-medium text-slate-900"
                        title={row.name}
                      >
                        {row.name}
                      </div>
                      {row.model ? (
                        <div
                          className="truncate text-[11px] text-slate-400"
                          title={row.model}
                        >
                          {row.model}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {row.serialNumber ? (
                        <CodePill
                          href={`/inventory/units/${encodeURIComponent(row.serialNumber)}`}
                        >
                          {row.serialNumber}
                        </CodePill>
                      ) : (
                        <span className="tabular-nums inline-flex rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {row.qtyLabel}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 whitespace-nowrap">
                        {formatCategoryLabel(row.category)}
                      </span>
                    </TableCell>
                    <TableCell
                      className="truncate text-slate-600"
                      title={row.sponsorName ?? ""}
                    >
                      {row.sponsorName ?? "—"}
                    </TableCell>
                    <TableCell>
                      {row.kind === "BULK" ? (
                        <StatusBadge value="ACTIVE" label="In Lab" />
                      ) : (
                        <StatusBadge value={row.status} />
                      )}
                    </TableCell>
                    <TableCell>
                      {row.openTicket ? (
                        <CodePill href={`/service/${row.openTicket.id}`}>
                          {row.openTicket.ticketNo}
                        </CodePill>
                      ) : warranty ? (
                        <StatusBadge
                          value={warranty.valid ? "VALID" : "EXPIRED"}
                          label={warranty.label}
                          tone={warranty.valid ? "green" : "red"}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.serialNumber ? (
                        <Link
                          href={`/inventory/units/${encodeURIComponent(row.serialNumber)}`}
                          className={rowActionClassName}
                        >
                          View
                          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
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
    </div>
  );
}
