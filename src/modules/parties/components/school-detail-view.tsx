"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { ChevronRight, ExternalLink, List, MapPin, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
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
    sku: string;
    name: string;
    model: string | null;
    category: string;
  };
  founder: { id: string; name: string } | null;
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
    sku: string;
    name: string;
    model: string | null;
    category: string;
    uom: string;
  };
}

interface LabLocation {
  id: string;
  name: string;
  code: string;
  mapUrl?: string | null;
  balances: LabBulkBalance[];
  components: LabComponentItem[];
}

interface SchoolDetailProps {
  school: {
    id: string;
    name: string;
    code: string | null;
    province: string | null;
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

function getLabItemCount(lab: LabLocation): number {
  const bulkCount = lab.balances.reduce((sum, b) => sum + b.quantity, 0);
  return lab.components.length + bulkCount;
}

export function SchoolDetailView({ school }: SchoolDetailProps) {
  const [pending, startTransition] = useTransition();
  const [selectedLabId, setSelectedLabId] = useState(
    school.locations[0]?.id ?? ""
  );
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [query, setQuery] = useState("");
  const [labOpen, setLabOpen] = useState(false);
  const [labName, setLabName] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const [province, setProvince] = useState(school.province ?? "");
  const [focalPerson, setFocalPerson] = useState(school.focalPerson ?? "");
  const [phone, setPhone] = useState(school.phone ?? "");

  function handleSaveContacts(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSchoolContactsAction({
        schoolId: school.id,
        province,
        focalPerson,
        phone,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("School contacts updated");
      setContactOpen(false);
    });
  }

  function handleSelectLab(nextLabId: string) {
    setSelectedLabId(nextLabId);
    setSelectedCategory("ALL");
  }

  const activeLab =
    school.locations.find((l) => l.id === selectedLabId) ?? school.locations[0];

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
      sponsorName: c.founder?.name ?? null,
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
      ITEM_CATEGORY_META.map((c, idx) => [c.value, idx])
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
    [filteredRows]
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
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={school.name}
        backHref="/schools"
        badge={school.code ? <CodePill>{school.code}</CodePill> : undefined}
        subtitle={
          [school.province, school.focalPerson, school.phone]
            .filter(Boolean)
            .join(" · ") || "No contact info"
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setContactOpen(true)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Contacts
          </Button>
        }
      />

      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">Edit School Contacts</DialogTitle>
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
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save Contacts
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={labOpen} onOpenChange={setLabOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">Add School Lab</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddLab} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Lab Name</Label>
              <Input
                required
                value={labName}
                onChange={(e) => setLabName(e.target.value)}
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

      <TableSection
        commandBar={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/deployments/new?schoolId=${school.id}${
                  activeLab ? `&labId=${activeLab.id}` : ""
                }`}
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "h-9 px-4 text-[13px]"
                )}
              >
                <Plus className="h-4 w-4" />
                Send Items to Lab
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3.5 text-[13px]"
                onClick={() => setLabOpen(true)}
              >
                <Plus className="h-4 w-4 text-sky-600" />
                Add Lab
              </Button>
              {activeLab?.mapUrl ? (
                <a
                  href={activeLab.mapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "h-9 gap-1.5 px-3.5 text-[13px] text-emerald-700"
                  )}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Open Map
                  <ExternalLink className="h-3 w-3 opacity-70" />
                </a>
              ) : null}
            </div>

            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filteredUnitTotal}
              </strong>{" "}
              {filteredUnitTotal === 1 ? "item" : "items"} in{" "}
              <span className="font-medium text-slate-700">
                {activeLab?.name ?? "Lab"}
              </span>
            </span>
          </>
        }
        filterBar={
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {school.locations.map((lab) => {
                  const active = lab.id === activeLab?.id;
                  const totalInLab = getLabItemCount(lab);
                  return (
                    <button
                      key={lab.id}
                      type="button"
                      onClick={() => handleSelectLab(lab.id)}
                      className={filterPillClassName(active)}
                    >
                      <span>{lab.name}</span>
                      <span
                        className={cn(
                          "font-mono text-xs tabular-nums",
                          active ? "text-sky-100" : "text-slate-400"
                        )}
                      >
                        {totalInLab}
                      </span>
                    </button>
                  );
                })}
              </div>

              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter S/N, item, model, sponsor..."
                className="h-9 w-72 text-[13px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("ALL")}
                className={filterPillClassName(selectedCategory === "ALL")}
              >
                <span>All Categories</span>
                <span
                  className={cn(
                    "font-mono text-xs tabular-nums",
                    selectedCategory === "ALL" ? "text-sky-100" : "text-slate-400"
                  )}
                >
                  {activeLab ? getLabItemCount(activeLab) : 0}
                </span>
              </button>
              {categoryFilters.map((cat) => {
                const count = categoryCounts.get(cat) ?? 0;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={filterPillClassName(active)}
                  >
                    <span>{formatCategoryLabel(cat)}</span>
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
          </div>
        }
      >
        {!activeLab || filteredRows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={List}
              title={
                q || selectedCategory !== "ALL"
                  ? "No items match this filter"
                  : "No items in this lab yet"
              }
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Item / Model</TableHead>
                <TableHead>S/N or Bulk Qty</TableHead>
                <TableHead>Sponsor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Warranty / Service</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((row, idx) => {
                const warranty =
                  row.warrantyEnd
                    ? formatWarrantySummary(new Date(row.warrantyEnd))
                    : null;

                return (
                  <TableRow key={`${row.kind}-${row.id}`}>
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {formatCategoryLabel(row.category)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">
                        {row.name}
                      </div>
                      {row.model ? (
                        <div className="text-xs text-muted-foreground">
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
                        <span className="inline-flex rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                          {row.qtyLabel}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-slate-700">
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
                          <ChevronRight className="h-3.5 w-3.5" />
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
        )}
      </TableSection>
    </div>
  );
}
