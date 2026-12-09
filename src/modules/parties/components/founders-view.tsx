"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import {
  Boxes,
  ChevronRight,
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
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return founders;
    return founders.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.organization ?? "").toLowerCase().includes(q) ||
        (f.phone ?? "").toLowerCase().includes(q) ||
        (f.email ?? "").toLowerCase().includes(q)
    );
  }, [founders, query]);

  const totalDeployments = founders.reduce(
    (sum, f) => sum + f._count.deployments,
    0
  );
  const totalItems = founders.reduce(
    (sum, f) => sum + f._count.components,
    0
  );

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
      toast.success("Founder added");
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
        title="Founders"
        subtitle="People and organizations who fund school labs"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-9 px-4 text-[13px]"
            onClick={() => setOpen(true)}
          >
            <Plus className="h-4 w-4" />
            New Founder
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Founders</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700">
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
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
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
            <DialogTitle className="text-sm">New Founder</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Founder or partner name"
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
              Save Founder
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
              placeholder="Search founder, org, contact..."
              className="h-9 w-64 text-[13px] sm:w-80"
            />
            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "founder" : "founders"}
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
                  ? "No founders match your search"
                  : "No founders recorded"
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
                    New Founder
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
                <TableHead>Founder</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead className="text-right">Orders</TableHead>
                <TableHead className="text-right">Items</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((f, idx) => {
                const contact =
                  [f.phone, f.email].filter(Boolean).join(" · ") || "—";

                return (
                  <TableRow key={f.id} className="h-10 text-xs">
                    <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                      {idx + 1}
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link
                        href={`/founders/${f.id}`}
                        className="flex items-center gap-2.5 text-slate-900 hover:text-sky-700"
                      >
                        <InitialAvatar name={f.name} />
                        <span>{f.name}</span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {f.organization ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {contact}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {f._count.deployments}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {f._count.components}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-2">
                        <EditFounderContactButton founder={f} />
                        <Link
                          href={`/founders/${f.id}`}
                          className={rowActionClassName}
                        >
                          View
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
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

function EditFounderContactButton({ founder }: { founder: FounderRow }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [organization, setOrganization] = useState(founder.organization ?? "");
  const [phone, setPhone] = useState(founder.phone ?? "");
  const [email, setEmail] = useState(founder.email ?? "");

  function handleSave(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateFounderContactsAction({
        founderId: founder.id,
        organization,
        phone,
        email,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated ${founder.name} contacts`);
      setOpen(false);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <Pencil className="h-3 w-3" />
        Edit
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">
              Edit Contacts · {founder.name}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Organization</Label>
              <Input
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
    </>
  );
}
