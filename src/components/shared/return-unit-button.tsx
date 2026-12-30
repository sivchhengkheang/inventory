"use client";

import { useTransition } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { returnComponentToStockAction } from "@/modules/inventory/inventory.actions";

export function ReturnUnitButton({
  componentUnitId,
  serialNumber,
  className,
}: {
  componentUnitId: string;
  serialNumber: string;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();

  function handleReturn() {
    if (
      !window.confirm(
        `Return ${serialNumber} back to available stock?`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await returnComponentToStockAction(componentUnitId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`${serialNumber} returned to stock`);
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("h-8 text-xs", className)}
      disabled={pending}
      onClick={handleReturn}
    >
      <RotateCcw className="h-3.5 w-3.5" />
      Return to Stock
    </Button>
  );
}
