"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { Plus, ShieldCheck, UserCog, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import { PageHeader, TableSection } from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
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
  createStaffUserAction,
  updateStaffUserAction,
} from "@/modules/settings/settings.actions";

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

const STAFF_ROLE_OPTIONS = [
  { value: "ADMIN", label: "Admin" },
  { value: "WAREHOUSE", label: "Warehouse" },
  { value: "COORDINATOR", label: "Coordinator" },
  { value: "TECHNICIAN", label: "Technician" },
];

export function TeamView({ staff }: { staff: StaffRow[] }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("WAREHOUSE");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [staff, query]);

  const activeCount = staff.filter((m) => m.active).length;
  const adminCount = staff.filter((m) => m.role === "ADMIN" && m.active).length;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createStaffUserAction({ name, email, role });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Staff member added");
      setName("");
      setEmail("");
      setOpen(false);
    });
  }

  function toggleActive(row: StaffRow) {
    startTransition(async () => {
      const res = await updateStaffUserAction({
        id: row.id,
        role: row.role,
        active: !row.active,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(row.active ? "User deactivated" : "User activated");
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Staff & Roles"
        subtitle="Manage team accounts and access roles"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-9 px-4 text-[13px]"
            onClick={() => setOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Add Staff
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Staff</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
              {staff.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Team accounts
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Users className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Active</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-700">
              {activeCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Enabled logins
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <UserCog className="h-4 w-4" />
          </span>
        </div>

        <div className="clay-surface flex items-start justify-between gap-3 rounded-2xl border border-white/80 px-4 py-3.5">
          <div>
            <p className="text-xs font-medium text-slate-500">Active Admins</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-sky-700">
              {adminCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Full access roles
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <ShieldCheck className="h-4 w-4" />
          </span>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">Add Staff</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Email *</Label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@koompi.com"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Role</Label>
              <StyledSelect
                value={role}
                onValueChange={setRole}
                options={STAFF_ROLE_OPTIONS}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save Staff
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
              placeholder="Search staff name, email, role..."
              className="h-9 w-64 text-[13px] sm:w-80"
            />
            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "member" : "members"}
            </span>
          </div>
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Users} title="No staff match your search" />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="h-9 text-xs">
                <TableHead className="w-12 text-center">No.</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((member, idx) => (
                <TableRow key={member.id} className="h-10 text-xs">
                  <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                    {idx + 1}
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2.5">
                      <InitialAvatar name={member.name} />
                      <span>{member.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-muted-foreground">
                    {member.email}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={member.role} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      value={member.active ? "ACTIVE" : "RETIRED"}
                      label={member.active ? "Active" : "Inactive"}
                      tone={member.active ? "green" : "gray"}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={pending}
                      onClick={() => toggleActive(member)}
                    >
                      {member.active ? "Deactivate" : "Activate"}
                    </Button>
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
