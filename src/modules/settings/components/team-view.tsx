"use client";

import { useMemo, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Pencil, Plus, Search, Users, X } from "lucide-react";
import { toast } from "sonner";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import { EmptyState } from "@/components/shared/empty-state";
import { InitialAvatar } from "@/components/shared/initial-avatar";
import {
  MobileCardList,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import {
  gridTableClassName,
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
  { value: "MANAGER", label: "Manager" },
  { value: "TECHNICIAN", label: "Technician" },
];

const ASSIGNABLE_ROLE_OPTIONS = [
  { value: "ADMIN", label: "Admin" },
  ...STAFF_ROLE_OPTIONS,
  { value: "USER", label: "User (Pending)" },
];

export function TeamView({
  staff,
  ownerEmail,
}: {
  staff: StaffRow[];
  ownerEmail?: string | null;
}) {
  const router = useRouter();
  const { canManageTeam } = useStaffRole();
  const normalizedOwnerEmail = ownerEmail?.trim().toLowerCase() ?? null;
  const isOwnerRow = (member: StaffRow) =>
    Boolean(
      normalizedOwnerEmail &&
        member.email &&
        member.email.trim().toLowerCase() === normalizedOwnerEmail,
    );
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("MANAGER");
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
      toast.error(toFriendlyErrorMessage(err, "Could not process photo"));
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
    if (
      !window.confirm(
        `Change ${row.name}'s role from ${row.role} to ${nextRole}?`,
      )
    ) {
      return;
    }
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
    const actionLabel = row.active ? "Deactivate" : "Activate";
    if (
      !window.confirm(
        `${actionLabel} ${row.name}?${
          row.active ? " They will no longer be able to sign in." : ""
        }`,
      )
    ) {
      return;
    }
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
    <div className="mx-auto w-full max-w-7xl space-y-4">
      <PageHeader
        title="Staff & Roles"
        actions={
          <Button
            type="button"
            size="sm"
            className="h-8.5 rounded-lg px-3.5 text-xs font-medium shadow-xs"
            disabled={!canManageTeam}
            title={!canManageTeam ? "Admin owner access required" : undefined}
            onClick={() => setOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Staff
          </Button>
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">Add Staff</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="add-staff-name" className="text-xs">
                Name *
              </Label>
              <Input
                id="add-staff-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="add-staff-email" className="text-xs">
                Email *
              </Label>
              <Input
                id="add-staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@koompi.com"
                className="h-9 text-xs"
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
                Save Staff
              </Button>
            </div>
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
            <DialogTitle className="text-sm font-semibold">
              Edit Staff Profile
            </DialogTitle>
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
                className="h-9 text-xs"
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
        commandBar={
          <>
            <span className="text-xs font-medium text-slate-600">
              Team Accounts
            </span>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, role..."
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
                {filtered.length === 1 ? "member" : "members"}
              </span>
              <span>{activeCount} active</span>
            </>
          ) : undefined
        }
      >
        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={Users} title="No staff match your search" />
          </div>
        ) : (
          <>
            <MobileCardList>
              {filtered.map((member) => {
                const lockedOwner = isOwnerRow(member);
                return (
                  <MobileRecordCard key={`m-mem-${member.id}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <InitialAvatar
                          name={member.name}
                          src={member.avatarUrl}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[13px] font-semibold text-slate-900">
                              {member.name}
                            </p>
                            {lockedOwner ? (
                              <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                                Owner
                              </span>
                            ) : null}
                          </div>
                          <p className="truncate font-mono text-[11px] text-slate-500">
                            {member.email ??
                              (member.kidNumber ? `ID ${member.kidNumber}` : "—")}
                          </p>
                        </div>
                      </div>
                      <StatusBadge
                        value={member.active ? "ACTIVE" : "RETIRED"}
                        label={member.active ? "Active" : "Inactive"}
                        tone={member.active ? "green" : "gray"}
                        className="shrink-0"
                      />
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 pl-[42px]">
                      <StyledSelect
                        value={member.role}
                        disabled={pending || !canManageTeam || lockedOwner}
                        onValueChange={(nextRole) =>
                          handleRoleChange(member, nextRole)
                        }
                        options={ASSIGNABLE_ROLE_OPTIONS}
                        compact
                        className="w-[122px]"
                      />
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${member.name}`}
                          disabled={pending || !canManageTeam}
                          onClick={() => openEditMember(member)}
                          className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 transition-colors active:bg-slate-100 disabled:opacity-40"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={pending || !canManageTeam || lockedOwner}
                          onClick={() => toggleActive(member)}
                          className="h-7 rounded-lg px-2 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                        >
                          {member.active ? "Off" : "On"}
                        </Button>
                      </div>
                    </div>
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <TableHead className="w-[24%]">Name</TableHead>
                    <TableHead className="w-[26%]">Email</TableHead>
                    <TableHead className="w-[20%]">Role</TableHead>
                    <TableHead className="w-[12%]">Status</TableHead>
                    <TableHead className="w-[18%] text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((member) => {
                    const lockedOwner = isOwnerRow(member);
                    return (
                    <TableRow key={member.id} className="text-xs">
                      <TableCell className="font-medium">
                        <div className="flex min-w-0 items-center justify-start gap-2.5">
                          <InitialAvatar
                            name={member.name}
                            src={member.avatarUrl}
                          />
                          <span className="truncate">{member.name}</span>
                          {lockedOwner ? (
                            <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                              Owner
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="truncate font-mono text-slate-500">
                        {member.email ??
                          (member.kidNumber ? `ID ${member.kidNumber}` : "—")}
                      </TableCell>
                      <TableCell>
                        <StyledSelect
                          value={member.role}
                          disabled={pending || !canManageTeam || lockedOwner}
                          onValueChange={(nextRole) =>
                            handleRoleChange(member, nextRole)
                          }
                          options={ASSIGNABLE_ROLE_OPTIONS}
                          className="!h-7.5 w-fit !rounded-full border border-slate-200/90 bg-slate-50/80 px-3 py-1 text-xs font-medium shadow-none hover:bg-white"
                        />
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          value={member.active ? "ACTIVE" : "RETIRED"}
                          label={member.active ? "Active" : "Inactive"}
                          tone={member.active ? "green" : "gray"}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            className={rowActionClassName}
                            disabled={pending || !canManageTeam}
                            title={!canManageTeam ? "Admin owner access required" : undefined}
                            onClick={() => openEditMember(member)}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <Button
                            variant="ghost"
                            size="xs"
                            disabled={pending || !canManageTeam || lockedOwner}
                            title={
                              lockedOwner
                                ? "The Admin owner account cannot be deactivated"
                                : !canManageTeam
                                  ? "Admin owner access required"
                                  : undefined
                            }
                            onClick={() => toggleActive(member)}
                          >
                            {member.active ? "Deactivate" : "Activate"}
                          </Button>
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
    </div>
  );
}
