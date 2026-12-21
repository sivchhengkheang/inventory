"use client";

import { useMemo, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Pencil, Plus, ShieldCheck, UserCog, Users, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import {
  PageHeader,
  TableSection,
  rowActionClassName,
} from "@/components/shared/page-palette";
import { uploadOrCompressImage } from "@/components/shared/proof-photo-field";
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
import { cn } from "@/lib/utils";
import {
  createStaffUserAction,
  updateStaffProfileAction,
  updateStaffUserAction,
} from "@/modules/settings/settings.actions";

interface StaffRow {
  id: string;
  name: string;
  email: string | null;
  kidNumber?: string | null;
  avatarUrl?: string | null;
  role: string;
  active: boolean;
}

const STAFF_ROLE_OPTIONS = [
  { value: "ADMIN", label: "Admin" },
  { value: "WAREHOUSE", label: "Warehouse" },
  { value: "COORDINATOR", label: "Coordinator" },
  { value: "TECHNICIAN", label: "Technician" },
];

const ASSIGNABLE_ROLE_OPTIONS = [
  ...STAFF_ROLE_OPTIONS,
  { value: "USER", label: "User (Unassigned)" },
];

export function TeamView({ staff }: { staff: StaffRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("WAREHOUSE");
  const [editingMember, setEditingMember] = useState<StaffRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  function openEditMember(member: StaffRow) {
    setEditingMember(member);
    setEditName(member.name);
    setEditAvatarUrl(member.avatarUrl ?? null);
  }

  async function handleAvatarFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const storedUrl = await uploadOrCompressImage(file, "avatars");
      setEditAvatarUrl(storedUrl);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not process photo");
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!editingMember) return;
    startTransition(async () => {
      const res = await updateStaffProfileAction({
        id: editingMember.id,
        name: editName,
        avatarUrl: editAvatarUrl,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Profile updated");
      setEditingMember(null);
      router.refresh();
    });
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.email ?? "").toLowerCase().includes(q) ||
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
      router.refresh();
    });
  }

  function handleRoleChange(row: StaffRow, nextRole: string) {
    if (nextRole === row.role) return;
    startTransition(async () => {
      const res = await updateStaffUserAction({
        id: row.id,
        role: nextRole,
        active: row.active,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Role updated for ${row.name}`);
      router.refresh();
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
      router.refresh();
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

      <Dialog
        open={Boolean(editingMember)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingMember(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">Edit Staff Profile</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Profile Photo (Optional)</Label>
              <div className="flex items-center gap-3">
                <InitialAvatar
                  name={editName || editingMember?.name || "?"}
                  src={editAvatarUrl}
                  className="h-12 w-12 text-sm"
                />
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending || uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="h-8 bg-white px-2.5 text-xs"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-sky-600" />
                    )}
                    {editAvatarUrl ? "Change Photo" : "Upload Photo"}
                  </Button>
                  {editAvatarUrl ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={pending || uploadingAvatar}
                      onClick={() => setEditAvatarUrl(null)}
                      className="h-8 px-2 text-xs text-slate-500 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="edit-staff-name" className="text-xs">
                Name *
              </Label>
              <Input
                id="edit-staff-name"
                required
                minLength={2}
                maxLength={100}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Full name"
                className="h-9 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs"
                disabled={pending}
                onClick={() => setEditingMember(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending || uploadingAvatar || editName.trim().length < 2}
              >
                Save Changes
              </Button>
            </div>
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
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((member) => (
                <TableRow key={member.id} className="h-10 text-xs">
                  <TableCell className="font-medium">
                    <div className="flex items-center justify-start gap-2.5">
                      <InitialAvatar
                        name={member.name}
                        src={member.avatarUrl}
                      />
                      <span>{member.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-muted-foreground">
                    {member.email ?? (member.kidNumber ? `ID ${member.kidNumber}` : "—")}
                  </TableCell>
                  <TableCell>
                    <StyledSelect
                      value={member.role}
                      disabled={pending}
                      onValueChange={(nextRole) =>
                        handleRoleChange(member, nextRole)
                      }
                      options={ASSIGNABLE_ROLE_OPTIONS}
                      className="h-8 w-44 text-xs"
                    />
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      value={member.active ? "ACTIVE" : "RETIRED"}
                      label={member.active ? "Active" : "Inactive"}
                      tone={member.active ? "green" : "gray"}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-start gap-1">
                      <button
                        type="button"
                        className={cn(rowActionClassName, "h-7 px-2.5")}
                        disabled={pending}
                        onClick={() => openEditMember(member)}
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={pending}
                        onClick={() => toggleActive(member)}
                      >
                        {member.active ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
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
