"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createInlineSupplierAction,
  updateSupplierAction,
} from "@/modules/purchasing/purchasing.actions";

export interface SupplierRow {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  rmaTerms: string | null;
  notes: string | null;
  _count: {
    purchaseOrders: number;
    catalogItems: number;
    components: number;
  };
}

interface SupplierDialogProps {
  open: boolean;
  supplier: SupplierRow | null;
  initialName?: string;
  onOpenChange: (open: boolean) => void;
  onSaved: (supplier: SupplierRow, mode: "created" | "updated") => void;
}

export function SupplierDialog({
  open,
  supplier,
  initialName,
  onOpenChange,
  onSaved,
}: SupplierDialogProps) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(supplier?.name ?? initialName ?? "");
  const [contactName, setContactName] = useState(supplier?.contactName ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [rmaTerms, setRmaTerms] = useState(supplier?.rmaTerms ?? "");
  const [notes, setNotes] = useState(supplier?.notes ?? "");

  const isEdit = Boolean(supplier);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Supplier name must be at least 2 characters");
      return;
    }

    startTransition(async () => {
      const payload = {
        name: name.trim(),
        contactName,
        phone,
        email,
        rmaTerms,
        notes,
      };
      const res = supplier
        ? await updateSupplierAction({ id: supplier.id, ...payload })
        : await createInlineSupplierAction(payload);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        isEdit
          ? `Updated supplier "${res.data.name}"`
          : `Added supplier "${res.data.name}"`,
      );
      onSaved(res.data, isEdit ? "updated" : "created");
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold">
            {isEdit ? `Edit Supplier` : "Add Supplier"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="supplier-name" className="text-xs">
              Supplier Name <span className="text-rose-500">*</span>
            </Label>
            <Input
              id="supplier-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Smart Cam, Tech Source Cambodia"
              className="h-9 text-xs"
              required
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="supplier-contact" className="text-xs">
                Contact Person
              </Label>
              <Input
                id="supplier-contact"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Sales rep or account owner"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="supplier-phone" className="text-xs">
                Phone
              </Label>
              <Input
                id="supplier-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 012 345 678"
                className="h-9 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="supplier-email" className="text-xs">
              Email
            </Label>
            <Input
              id="supplier-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sales@supplier.com"
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="supplier-rma" className="text-xs">
              Warranty / RMA Terms
            </Label>
            <Input
              id="supplier-rma"
              value={rmaTerms}
              onChange={(e) => setRmaTerms(e.target.value)}
              placeholder="e.g. 12 months warranty, 7-day replacement"
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="supplier-notes" className="text-xs">
              Notes / Address
            </Label>
            <Textarea
              id="supplier-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shop address, Telegram handle, payment terms, delivery lead time..."
              className="min-h-20 resize-y text-xs"
              maxLength={600}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-8 px-4 text-xs font-medium"
              disabled={pending || name.trim().length < 2}
            >
              {pending
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Add Supplier"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
