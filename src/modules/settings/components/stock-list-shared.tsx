"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Check, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useStaffRole } from "@/components/layout/staff-role-provider";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MobileCardActions,
  MobileCardList,
  MobileCardMeta,
  MobileRecordCard,
} from "@/components/shared/mobile-record-card";
import {
  gridTableClassName,
  TableSection,
  rowActionClassName,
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
import { cn } from "@/lib/utils";
import { createLookupOptionAction } from "@/modules/inventory/inventory.actions";
import {
  deleteLookupAction,
  updateLookupAction,
} from "@/modules/settings/settings.actions";

export interface StockListLookupRow {
  id: string;
  kind: "CATEGORY" | "BRAND" | "UNIT" | "LOCATION_TYPE";
  code: string;
  label: string;
  usedCount: number;
  isCore: boolean;
  canDelete: boolean;
}

export interface StockListLocationRow {
  id: string;
  code: string;
  name: string;
  type: string;
  typeLabel: string | null;
  isSystem: boolean;
  school?: {
    id: string;
    name: string;
    province: string | null;
    focalPerson: string | null;
    phone: string | null;
  } | null;
  mapUrl: string | null;
  stockQuantity: number;
  canDelete: boolean;
}

/** Shared destructive confirmation modal for removing an item or location. */
export function ConfirmDeleteDialog({
  open,
  title,
  targetName,
  targetCode,
  warning,
  confirmLabel,
  pending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  targetName: string;
  targetCode?: string;
  warning?: string;
  confirmLabel: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-xs text-slate-600">
          <p>
            Remove{" "}
            <strong className="font-semibold text-slate-900">
              {targetName}
            </strong>
            {targetCode ? (
              <>
                {" "}(<span className="font-mono">{targetCode}</span>)
              </>
            ) : null}
            ?
          </p>
          {warning ? (
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/80 px-3 py-2.5 text-rose-700">
              {warning}
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-9 px-4 text-xs"
              onClick={onConfirm}
              disabled={pending}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Shared lookup table panel for Categories, Brands, Units, and Location Types. */
export function LookupTabPanel({
  kind,
  singularLabel,
  placeholder,
  usageColumnLabel = "Used By Items",
  rows,
  onMutated,
}: {
  kind: "CATEGORY" | "BRAND" | "UNIT" | "LOCATION_TYPE";
  singularLabel: string;
  placeholder: string;
  usageColumnLabel?: string;
  rows: StockListLookupRow[];
  onMutated: () => void;
}) {
  const { canManageInventory } = useStaffRole();
  const [pending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  const filteredRows = rows.filter((row) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      row.label.toLowerCase().includes(q) ||
      row.code.toLowerCase().includes(q)
    );
  });

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      toast.error(`Please enter a ${singularLabel.toLowerCase()} name`);
      return;
    }
    startTransition(async () => {
      const res = await createLookupOptionAction({ kind, label: trimmed });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} "${res.data.label}" added`);
      setNewLabel("");
      setAddOpen(false);
      onMutated();
    });
  }

  function handleSaveEdit(id: string) {
    const trimmed = editingLabel.trim();
    if (!trimmed) {
      toast.error(`Please enter a ${singularLabel.toLowerCase()} name`);
      return;
    }
    startTransition(async () => {
      const res = await updateLookupAction({ id, label: trimmed });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} updated`);
      setEditingId(null);
      setEditingLabel("");
      onMutated();
    });
  }

  function handleDelete(row: StockListLookupRow) {
    startTransition(async () => {
      const res = await deleteLookupAction({ id: row.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${singularLabel} "${row.label}" removed`);
      onMutated();
    });
  }

  return (
    <>
      <TableSection
        commandBar={
          <>
            <Button
              type="button"
              size="sm"
              className="h-8 rounded-lg px-3 text-xs font-medium shadow-xs"
              disabled={!canManageInventory}
              title={
                !canManageInventory
                  ? "Manager or Admin access required"
                  : undefined
              }
              onClick={() => {
                setNewLabel("");
                setAddOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              New {singularLabel}
            </Button>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${singularLabel.toLowerCase()}...`}
                className="h-8 w-full rounded-lg border-slate-200/80 bg-slate-50/70 pl-8 text-xs placeholder:text-slate-400 focus-visible:bg-white"
              />
            </div>
          </>
        }
        footer={
          filteredRows.length > 0 ? (
            <>
              <span>
                Showing{" "}
                <strong className="font-medium text-slate-700">
                  {filteredRows.length}
                </strong>{" "}
                total
              </span>
              <span>{singularLabel} list</span>
            </>
          ) : undefined
        }
      >
        {filteredRows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Tag}
              title={`No ${singularLabel.toLowerCase()} options found`}
            />
          </div>
        ) : (
          <>
            <MobileCardList>
              {filteredRows.map((row) => {
                const isEditing = editingId === row.id;
                return (
                  <MobileRecordCard key={`m-lkp-${row.id}`}>
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <Input
                          autoFocus
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSaveEdit(row.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          disabled={pending || !editingLabel.trim()}
                          onClick={() => handleSaveEdit(row.id)}
                          aria-label="Save name"
                        >
                          <Check className="h-4 w-4 text-emerald-600" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                          aria-label="Cancel edit"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <p className="truncate text-[13px] font-semibold text-slate-900">
                              {row.label}
                            </p>
                            {row.isCore ? (
                              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                Core
                              </span>
                            ) : null}
                          </div>
                          <span className="shrink-0 font-mono text-xs text-slate-600 tabular-nums">
                            {row.usedCount} used
                          </span>
                        </div>
                        <MobileCardMeta>
                          <span>{usageColumnLabel}</span>
                        </MobileCardMeta>
                        <MobileCardActions>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={pending || !canManageInventory}
                            onClick={() => {
                              setEditingId(row.id);
                              setEditingLabel(row.label);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            disabled={
                              pending || !canManageInventory || !row.canDelete
                            }
                            onClick={() => {
                              if (!row.canDelete) return;
                              if (
                                window.confirm(
                                  `Delete "${row.label}"? This cannot be undone.`,
                                )
                              ) {
                                handleDelete(row);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </Button>
                        </MobileCardActions>
                      </>
                    )}
                  </MobileRecordCard>
                );
              })}
            </MobileCardList>
            <div className="hidden md:block">
            <Table compact className={gridTableClassName}>
                <TableHeader>
                  <TableRow className="h-8.5 bg-transparent">
                    <TableHead className="w-[55%]">Name</TableHead>
                    <TableHead className="w-[25%]">{usageColumnLabel}</TableHead>
                    <TableHead className="w-[20%] text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => {
                    const isEditing = editingId === row.id;
                    return (
                      <TableRow key={row.id} className="h-11 text-xs">
                        <TableCell className="font-medium text-slate-900">
                          {isEditing ? (
                            <div className="flex items-center justify-start gap-1.5">
                              <Input
                                autoFocus
                                value={editingLabel}
                                onChange={(e) => setEditingLabel(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSaveEdit(row.id);
                                  } else if (e.key === "Escape") {
                                    setEditingId(null);
                                  }
                                }}
                                className="h-8 max-w-[220px] text-left text-xs"
                              />
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="outline"
                                disabled={pending || !editingLabel.trim()}
                                onClick={() => handleSaveEdit(row.id)}
                                aria-label="Save name"
                              >
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              </Button>
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                onClick={() => setEditingId(null)}
                                aria-label="Cancel edit"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-start gap-2">
                              <span>{row.label}</span>
                              {row.isCore ? (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                  Core
                                </span>
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums text-slate-600">
                          {row.usedCount}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              className={rowActionClassName}
                              disabled={pending || !canManageInventory}
                              title={
                                !canManageInventory
                                  ? "Manager or Admin access required"
                                  : undefined
                              }
                              onClick={() => {
                                setEditingId(row.id);
                                setEditingLabel(row.label);
                              }}
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              className={cn(
                                "h-8 w-8 rounded-full",
                                row.canDelete
                                  ? "text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  : "text-slate-300 hover:bg-slate-100 hover:text-slate-500",
                              )}
                              disabled={
                                pending || !canManageInventory || !row.canDelete
                              }
                              onClick={() => {
                                if (!row.canDelete) return;
                                if (
                                  window.confirm(
                                    `Delete "${row.label}"? This cannot be undone.`,
                                  )
                                ) {
                                  handleDelete(row);
                                }
                              }}
                              aria-label={`Delete ${row.label}`}
                              title={
                                !canManageInventory
                                  ? "Manager or Admin access required"
                                  : row.isCore
                                    ? "Core category"
                                    : row.usedCount > 0
                                      ? `Used by ${row.usedCount} item(s)`
                                      : `Delete ${row.label}`
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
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

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              New {singularLabel}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor={`new-lookup-${kind}`} className="text-xs">
                {singularLabel} Name *
              </Label>
              <Input
                id={`new-lookup-${kind}`}
                autoFocus
                required
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder={placeholder}
                className="h-9 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-4 text-xs"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-9 px-4 text-xs"
                disabled={pending}
              >
                Add {singularLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
