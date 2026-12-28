import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().nullable();

const optionalEmail = z
  .string()
  .trim()
  .max(160)
  .refine((val) => val === "" || z.string().email().safeParse(val).success, {
    message: "Enter a valid email address",
  })
  .optional()
  .nullable();

export const createPurchaseOrderSchema = z.object({
  poNumber: z.string().trim().max(40).optional(),
  supplierId: z.string().trim().max(64).optional().nullable(),
  orderDate: z.string().trim().optional().nullable(),
  expectedDate: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(300).optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().min(1, "Select an item"),
        orderedQty: z.coerce.number().int().min(1, "Qty must be >= 1"),
        unitCost: z.coerce.number().min(0, "Price must be >= 0"),
      }),
    )
    .min(1, "Add at least one line item"),
});

export const supplierFieldsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Supplier name must be at least 2 characters")
    .max(120),
  contactName: optionalText(120),
  phone: optionalText(60),
  email: optionalEmail,
  rmaTerms: optionalText(300),
  notes: optionalText(600),
});

export const createInlineSupplierSchema = supplierFieldsSchema;

export const updateSupplierSchema = supplierFieldsSchema.extend({
  id: z.string().trim().min(1, "Supplier ID is required"),
});

export const deleteSupplierSchema = z.object({
  id: z.string().trim().min(1, "Supplier ID is required"),
});

export const receivePurchaseOrderSchema = z.object({
  poId: z.string().min(1),
  poItemId: z.string().min(1),
  locationId: z.string().min(1, "Select destination location"),
  receivedQty: z.coerce.number().int().min(1).optional(),
  serialNumbers: z.array(z.string().trim().min(1)).optional(),
  note: z.string().trim().max(240).optional(),
});

export const cancelPurchaseOrderSchema = z.object({
  poId: z.string().min(1),
  reason: z.string().trim().max(240).optional(),
});
