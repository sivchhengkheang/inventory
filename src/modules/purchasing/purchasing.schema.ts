import { z } from "zod";

export const createPurchaseOrderSchema = z.object({
  poNumber: z.string().trim().max(40).optional(),
  expectedDate: z.string().optional().nullable(),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1, "Select SKU"),
        orderedQty: z.coerce.number().int().min(1, "Qty must be >= 1"),
        unitCost: z.coerce.number().min(0, "Cost must be >= 0"),
      })
    )
    .min(1, "Add at least one line item"),
});

export const receivePurchaseOrderSchema = z.object({
  poId: z.string().min(1),
  poItemId: z.string().min(1),
  locationId: z.string().min(1, "Select destination location"),
  receivedQty: z.coerce.number().int().min(1).optional(),
  serialNumbers: z.array(z.string().trim().min(1)).optional(),
  note: z.string().trim().max(240).optional(),
});
