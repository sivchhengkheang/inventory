"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function UnauthorizedRoleDialog({
  error,
}: {
  error?: "role_unassigned" | "account_inactive";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(error));

  if (!error) return null;

  function handleClose(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      router.replace("/login");
    }
  }

  const isInactive = error === "account_inactive";

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-200/80">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <DialogTitle>
            {isInactive ? "Account inactive" : "Unauthorized to log in"}
          </DialogTitle>
          <DialogDescription>
            {isInactive
              ? "Your staff account is inactive. Contact an administrator to reactivate your access."
              : "Your account currently has the default User role. Please ask an administrator to assign your staff role before signing in."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            className="h-9 px-4 text-xs"
            onClick={() => handleClose(false)}
          >
            OK
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
