"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import {
  Boxes,
  Building2,
  ChevronRight,
  Plus,
  School,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import {
  CodePill,
  filterPillClassName,
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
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
import { cn } from "@/lib/utils";
import { createSchoolAction } from "@/modules/parties/parties.actions";

interface SchoolSummaryRow {
  id: string;
  name: string;
  code: string | null;
  province: string | null;
  focalPerson: string | null;
  phone: string | null;
  labCount: number;
  totalItems: number;
  inRepairCount: number;
  deploymentsCount: number;
  ticketsCount: number;
}

type SchoolStatusFilter = "ALL" | "GOOD" | "REPAIR" | "EMPTY";

function getSchoolStatusKey(s: SchoolSummaryRow): SchoolStatusFilter {
  if (s.totalItems === 0) return "EMPTY";
  if (s.inRepairCount > 0) return "REPAIR";
  return "GOOD";
}

export function SchoolsView({ schools }: { schools: SchoolSummaryRow[] }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SchoolStatusFilter>("ALL");

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [province, setProvince] = useState("");
  const [focalPerson, setFocalPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [initialLabName, setInitialLabName] = useState("Computer Lab 1");

  const statusCounts = useMemo(() => {
    const counts: Record<SchoolStatusFilter, number> = {
      ALL: schools.length,
      GOOD: 0,
      REPAIR: 0,
      EMPTY: 0,
    };
    for (const s of schools) {
      counts[getSchoolStatusKey(s)] += 1;
    }
    return counts;
  }, [schools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return schools.filter((s) => {
      if (statusFilter !== "ALL" && getSchoolStatusKey(s) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.code ?? "").toLowerCase().includes(q) ||
        (s.province ?? "").toLowerCase().includes(q) ||
        (s.focalPerson ?? "").toLowerCase().includes(q) ||
        (s.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [schools, query, statusFilter]);

  const totalLabs = schools.reduce((sum, s) => sum + s.labCount, 0);
  const totalItemsInLabs = schools.reduce((sum, s) => sum + s.totalItems, 0);

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createSchoolAction({
        name,
        code,
        province,
        focalPerson,
        phone,
        initialLabName,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("School & initial lab created");
      setName("");
      setCode("");
      setProvince("");
      setFocalPerson("");
      setPhone("");
      setOpen(false);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Schools & Labs"
        subtitle="Partner schools, labs, and deployed items"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-9 px-4 text-[13px]"
            onClick={() => setOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New School
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Schools</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {schools.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Partner campuses
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <School className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Labs</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
              {totalLabs}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Active lab rooms
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Building2 className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Items in Labs</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
              {totalItemsInLabs}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Deployed across schools
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Boxes className="h-4 w-4" />
          </span>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">New School</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1">
                <Label className="text-xs">School Name *</Label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Kampong Cham High School"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Code</Label>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="KCH-HS"
                  className="h-9 font-mono text-xs uppercase"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Province</Label>
                <Input
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  placeholder="Kampong Cham"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">First Lab Name</Label>
                <Input
                  value={initialLabName}
                  onChange={(e) => setInitialLabName(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Focal Person</Label>
                <Input
                  value={focalPerson}
                  onChange={(e) => setFocalPerson(e.target.value)}
                  placeholder="IT Teacher / Principal"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="012 345 678"
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save School
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <TableSection
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search school, code, province, contact..."
                className="h-9 w-64 text-[13px] sm:w-72"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { value: "ALL", label: "All" },
                    { value: "GOOD", label: "All Good" },
                    { value: "REPAIR", label: "In Repair" },
                    { value: "EMPTY", label: "No Items" },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      className={filterPillClassName(active)}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={cn(
                          "font-mono text-xs tabular-nums",
                          active ? "text-sky-100" : "text-slate-400"
                        )}
                      >
                        {statusCounts[opt.value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "school" : "schools"}
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={School}
              title={
                query.trim() || statusFilter !== "ALL"
                  ? "No schools match this filter"
                  : "No schools added"
              }
              action={
                schools.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New School
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>School</TableHead>
                <TableHead>Province</TableHead>
                <TableHead>Focal Contact</TableHead>
                <TableHead className="text-right">Labs</TableHead>
                <TableHead className="text-right">Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((s, idx) => (
                <TableRow key={s.id} className="h-10 text-xs">
                  <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link
                      href={`/schools/${s.id}`}
                      className="inline-flex items-center gap-2.5 text-slate-900 hover:text-sky-700"
                    >
                      <InitialAvatar name={s.name} />
                      <div className="min-w-0">
                        <div className="truncate">{s.name}</div>
                        {s.code ? (
                          <div className="mt-0.5">
                            <CodePill className="px-1.5 py-0 text-[10px]">
                              {s.code}
                            </CodePill>
                          </div>
                        ) : null}
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {s.province ?? "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {[s.focalPerson, s.phone].filter(Boolean).join(" · ") || "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {s.labCount}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {s.totalItems}
                  </TableCell>
                  <TableCell>
                    {s.totalItems === 0 ? (
                      <StatusBadge value="NONE" label="No Items" tone="gray" />
                    ) : s.inRepairCount > 0 ? (
                      <StatusBadge
                        value="IN_REPAIR"
                        label={`${s.inRepairCount} In Repair`}
                        tone="red"
                      />
                    ) : (
                      <StatusBadge value="ACTIVE" label="All Good" tone="green" />
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Link href={`/schools/${s.id}`} className={rowActionClassName}>
                      View
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TableSection>
    </div>
  );
}
