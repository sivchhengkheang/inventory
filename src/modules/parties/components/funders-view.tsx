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
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardList,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  gridTableClassName,
  OverviewStrip,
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
  createFunderAction,
  updateFunderContactsAction,
} from "@/modules/parties/parties.actions";

interface FunderRow {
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

export function FundersView({ funders }: { funders: FunderRow[] }) {
  const router = useRouter();
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortField, setSortField] = useState<
    "name" | "orders" | "items" | null
  >(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [editingFunder, setEditingFunder] = useState<FunderRow | null>(null);
  const [editName, setEditName] = useState("");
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

  function openEditFunder(f: FunderRow) {
    setEditingFunder(f);
    setEditName(f.name);
    setEditOrg(f.organization ?? "");
    setEditPhone(f.phone ?? "");
    setEditEmail(f.email ?? "");
  }

  function handleSaveFunderEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingFunder) return;
    if (editName.trim().length < 2) {
      toast.error("Funder name must be at least 2 characters");
      return;
    }
    startTransition(async () => {
      const res = await updateFunderContactsAction({
        funderId: editingFunder.id,
        name: editName.trim(),
        organization: editOrg,
        phone: editPhone,
        email: editEmail,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated ${editName.trim()} contacts`);
      setEditingFunder(null);
      router.refresh();
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? funders.filter(
          (f) =>
            f.name.toLowerCase().includes(q) ||
            (f.organization ?? "").toLowerCase().includes(q) ||
            (f.phone ?? "").toLowerCase().includes(q) ||
            (f.email ?? "").toLowerCase().includes(q),
        )
      : [...funders];

    if (!sortField) return list;
    const mult = sortDirection === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (sortField === "name") return a.name.localeCompare(b.name) * mult;
      if (sortField === "orders") {
        return (a._count.deployments - b._count.deployments) * mult;
      }
      return (a._count.components - b._count.components) * mult;
    });
  }, [funders, query, sortField, sortDirection]);

  const totalDeployments = funders.reduce(
    (sum, f) => sum + f._count.deployments,
    0,
  );
  const totalItems = funders.reduce((sum, f) => sum + f._count.components, 0);

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createFunderAction({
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
        actions={
          <Button
            type="button"
            size="sm"
            className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
            disabled={!canManageInventory}
            title={
              !canManageInventory
                ? "Manager or Admin access required"
                : undefined
            }
            onClick={() => setOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            New Funder
          </Button>
        }
      />

      <OverviewStrip
        columns={3}
        items={[
          {
            label: "Funders",
            value: funders.length,
            sublabel: "partners",
            icon: <Users className="h-3.5 w-3.5" />,
            tone: "slate",
          },
          {
            label: "Orders Funded",
            value: totalDeployments,
            sublabel: "deployments",
            icon: <Send className="h-3.5 w-3.5" />,
            tone: "sky",
          },
          {
            label: "Items Linked",
            value: totalItems,
            sublabel: "across labs",
            icon: <Boxes className="h-3.5 w-3.5" />,
            tone: "emerald",
          },
        ]}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">New Funder</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Funder or partner name"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Organization</Label>
              <Input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Foundation / company (optional)"
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.org"
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                Save Funder
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <TableSection
        commandBar={
          <>
            <span className="text-xs font-medium text-slate-600">
              Funder Directory
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search funder, org, contact..."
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
          filtered.length > 0 ? (
            <>
              <span>
                Showing{" "}
                <strong className="font-medium text-slate-700">
                  {filtered.length}
                </strong>{" "}
                {filtered.length === 1 ? "funder" : "funders"}
              </span>
              <span>{totalItems} items linked</span>
            </>
          ) : undefined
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
                funders.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!canManageInventory}
                    title={
                      !canManageInventory
                        ? "Manager or Admin access required"
                        : undefined
                    }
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
          <>
            <MobileCardList>
              {filtered.map((f) => {
                const contact =
                  [f.phone, f.email].filter(Boolean).join(" · ") || null;
                return (
                  <MobileRecordCard
                    key={`m-${f.id}`}
                    href={`/funders/${f.id}`}
                    showChevron
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-[13px] font-semibold text-slate-900">
                          {f.name}
                        </p>
                        {f.organization ? (
                          <p className="truncate text-[10.5px] text-slate-400">
                            {f.organization}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-x-2 text-[10.5px] text-slate-500">
                          <span className="tabular-nums">
                            {f._count.deployments}{" "}
                            {f._count.deployments === 1 ? "order" : "orders"}
                          </span>
                          <span className="font-medium text-slate-700 tabular-nums">
                            {f._count.components}{" "}
                            {f._count.components === 1 ? "item" : "items"}
                          </span>
                          {contact ? (
                            <span className="truncate text-slate-400">{contact}</span>
                          ) : null}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Edit ${f.name} contacts`}
                        disabled={!canManageInventory}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openEditFunder(f);
                        }}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 transition-colors active:bg-slate-100 disabled:opacity-40"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>

            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <SortableTableHead
                      label="Funder / Org"
                      active={sortField === "name"}
                      direction={sortDirection}
                      onSort={() => toggleSort("name")}
                      className="w-[32%]"
                    />
                    <TableHead className="w-[32%]">Contact</TableHead>
                    <SortableTableHead
                      label="Orders"
                      active={sortField === "orders"}
                      direction={sortDirection}
                      onSort={() => toggleSort("orders")}
                      className="w-[11%]"
                    />
                    <SortableTableHead
                      label="Items"
                      active={sortField === "items"}
                      direction={sortDirection}
                      onSort={() => toggleSort("items")}
                      className="w-[11%]"
                    />
                    <TableHead className="w-[14%] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((f) => {
                    const contact =
                      [f.phone, f.email].filter(Boolean).join(" · ") || "—";

                    return (
                      <TableRow key={f.id} className="text-xs">
                        <TableCell>
                          <Link
                            href={`/funders/${f.id}`}
                            className="block min-w-0 text-slate-800 hover:text-sky-700"
                          >
                            <div className="truncate font-semibold">
                              {f.name}
                            </div>
                            {f.organization ? (
                              <div className="truncate text-[11px] text-slate-400">
                                {f.organization}
                              </div>
                            ) : null}
                          </Link>
                        </TableCell>
                        <TableCell
                          className="truncate text-slate-600"
                          title={contact}
                        >
                          {contact}
                        </TableCell>
                        <TableCell className="tabular-nums text-slate-700">
                          {f._count.deployments}
                        </TableCell>
                        <TableCell className="font-medium tabular-nums text-slate-900">
                          {f._count.components}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/funders/${f.id}`}
                              className={rowActionClassName}
                            >
                              View
                              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                            </Link>
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                aria-label={`More actions for ${f.name}`}
                                className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-full text-slate-400 opacity-75 transition-all hover:bg-slate-100 hover:text-slate-700 group-hover/row:opacity-100 data-popup-open:bg-slate-100 data-popup-open:opacity-100"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem
                                  disabled={!canManageInventory}
                                  title={
                                    !canManageInventory
                                      ? "Manager or Admin access required"
                                      : undefined
                                  }
                                  onClick={() => openEditFunder(f)}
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
            </div>
          </>
        )}
      </TableSection>

      <Dialog
        open={Boolean(editingFunder)}
        onOpenChange={(v) => {
          if (!v) setEditingFunder(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              Edit Contacts · {editingFunder?.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveFunderEdit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="edit-funder-name" className="text-xs">
                Name *
              </Label>
              <Input
                id="edit-funder-name"
                required
                minLength={2}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-funder-org" className="text-xs">
                Organization
              </Label>
              <Input
                id="edit-funder-org"
                value={editOrg}
                onChange={(e) => setEditOrg(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="edit-funder-phone" className="text-xs">
                  Phone
                </Label>
                <Input
                  id="edit-funder-phone"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-funder-email" className="text-xs">
                  Email
                </Label>
                <Input
                  id="edit-funder-email"
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setEditingFunder(null)}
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
    </div>
  );
}
