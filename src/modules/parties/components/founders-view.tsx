"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Boxes,
  ChevronRight,
  MoreHorizontal,
  Pencil,
  Plus,
  Send,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import {
  PageHeader,
  rowActionClassName,
  TableSection,
} from "@/components/shared/page-palette";
import {
  SortableTableHead,
  type SortDirection,
} from "@/components/shared/sortable-head";
import { Button } from "@/components/ui/button";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import {
  createFounderAction,
  updateFounderContactsAction,
} from "@/modules/parties/parties.actions";

interface FounderRow {
  id: string;
  name: string;
  organization: string | null;
  phone: string | null;
  email: string | null;
  _count: {
    deployments: number;
    stations: number;
    components: number;
  };
}

export function FoundersView({ founders }: { founders: FounderRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<
    "name" | "orders" | "items" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [editingFounder, setEditingFounder] = useState<FounderRow | null>(null);
  const [editOrg, setEditOrg] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");

  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  function toggleSort(field: "name" | "orders" | "items") {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  }

  function openEditFounder(f: FounderRow) {
    setEditingFounder(f);
    setEditOrg(f.organization ?? "");
    setEditPhone(f.phone ?? "");
    setEditEmail(f.email ?? "");
  }

  function handleSaveFounderEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingFounder) return;
    startTransition(async () => {
      const res = await updateFounderContactsAction({
        founderId: editingFounder.id,
        organization: editOrg,
        phone: editPhone,
        email: editEmail,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated ${editingFounder.name} contacts`);
      setEditingFounder(null);
      router.refresh();
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? founders.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.organization ?? "").toLowerCase().includes(q) ||
            (f.phone ?? "").toLowerCase().includes(q) ||
            (f.email ?? "").toLowerCase().includes(q),
        )
      : [...founders];

    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (sortField === "name") return a.name.localeCompare(b.name) * mult;
      if (sortField === "orders") {
        return (a._count.deployments - b._count.deployments) * mult;
      }
      return (a._count.components - b._count.components) * mult;
    });
  }, [founders, query, sortField, sortDirection]);

  const totalDeployments = founders.reduce(
    (sum, f) => sum + f._count.deployments,
    0,
  );
  const totalItems = founders.reduce((sum, f) => sum + f._count.components, 0);

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createFounderAction({
        name,
        organization,
        phone,
        email,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Funder added");
      setName("");
      setOrganization("");
      setPhone("");
      setEmail("");
      setOpen(false);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Funders"
        subtitle="People and organizations who fund school labs"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-9 px-4 text-[13px]"
            onClick={() => setOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New Funder
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Funders</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {founders.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Registered partners
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Users className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Orders Funded</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {totalDeployments}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Total deployments
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Send className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Items Linked</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {totalItems}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Units across labs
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
            <DialogTitle className="text-sm">New Funder</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Funder or partner name"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Organization</Label>
              <Input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Foundation / company (optional)"
                className="h-9 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="012 345 678"
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.org"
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
              Save Funder
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <TableSection
        filterBar={
          <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search funder, org, contact..."
              className="h-9 w-64 text-[13px] sm:w-80"
            />
            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "funder" : "funders"}
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Users}
              title={
                query.trim()
                  ? "No funders match your search"
                  : "No funders recorded"
              }
              action={
                founders.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setOpen(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Funder
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <Table compact>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-10 text-center">No.</TableHead>
                <SortableTableHead
                  label="Funder / Org"
                  active={sortField === "name"}
                  direction={sortDirection}
                  onSort={() => toggleSort("name")}
                />
                <TableHead>Contact</TableHead>
                <SortableTableHead
                  label="Orders"
                  align="right"
                  active={sortField === "orders"}
                  direction={sortDirection}
                  onSort={() => toggleSort("orders")}
                />
                <SortableTableHead
                  label="Items"
                  align="right"
                  active={sortField === "items"}
                  direction={sortDirection}
                  onSort={() => toggleSort("items")}
                />
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((f, idx) => {
                const contact =
                  [f.phone, f.email].filter(Boolean).join(" · ") || "—";

                return (
                  <TableRow key={f.id} className="h-11 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="max-w-[240px]">
                      <Link
                        href={`/funders/${f.id}`}
                        className="flex items-center gap-2.5 text-slate-900 hover:text-sky-700"
                      >
                        <InitialAvatar name={f.name} />
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{f.name}</div>
                          {f.organization ? (
                            <div className="truncate text-[11px] text-slate-500">
                              {f.organization}
                            </div>
                          ) : null}
                        </div>
                      </Link>
                    </TableCell>
                    <TableCell
                      className="max-w-[220px] truncate text-slate-600"
                      title={contact}
                    >
                      {contact}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-slate-700">
                      {f._count.deployments}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums text-slate-900">
                      {f._count.components}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/funders/${f.id}`}
                          className={rowActionClassName}
                        >
                          View
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={`More actions for ${f.name}`}
                            className="inline-flex h-8 w-7 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-200/70 hover:text-slate-800 group-hover/row:opacity-100 data-popup-open:bg-slate-200/70 data-popup-open:opacity-100"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40">
                            <DropdownMenuItem
                              onClick={() => openEditFounder(f)}
                              className="text-xs"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit Contacts
                            </DropdownMenuItem>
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
        open={Boolean(editingFounder)}
        onOpenChange={(v) => {
          if (!v) setEditingFounder(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Edit Contacts · {editingFounder?.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveFounderEdit} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Organization</Label>
              <Input
                value={editOrg}
                onChange={(e) => setEditOrg(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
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
    </div>
  );
}
