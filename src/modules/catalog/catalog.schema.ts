import { z } from "zod";
import { TrackingMode } from "@/generated/prisma/client";

export const unitPriceFieldSchema = z
  .string()
  .trim()
  .nullable()
  .transform((val) => (val === "" ? null : val))
  .refine(
    (val) => val === null || /^\d+(\.\d{1,2})?$/.test(val),
    "Amount must be valid (e.g. 199.00)"
  );

export const createCatalogItemSchema = z.object({
  name: z.string().trim().min(2, "Item name required").max(120),
  category: z.string().trim().min(1, "Category required").max(80).default("OTHER"),
  categoryLabel: z.string().trim().max(80).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  trackingMode: z.nativeEnum(TrackingMode),
  uom: z.string().trim().min(1).max(20).default("pcs"),
  minStockLevel: z.coerce.number().int().min(0).max(10000).default(5),
  unitCost: z.string().trim().optional().nullable(),
  unitPrice: z.string().trim().optional().nullable(),
  saleCost: unitPriceFieldSchema.optional(),
  supplierId: z.string().trim().max(64).optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  cpu: z.string().trim().max(100).optional().nullable(),
  ram: z.string().trim().max(60).optional().nullable(),
  storage: z.string().trim().max(60).optional().nullable(),
  os: z.string().trim().max(60).optional().nullable(),
  specs: z.string().trim().max(2000).optional().nullable(),
  serialPrefix: z.string().trim().max(40).optional().nullable(),
});

export const updateCatalogItemSchema = createCatalogItemSchema.extend({
  id: z.string().min(1, "Item ID required"),
});

export const deleteCatalogItemSchema = z.object({
  id: z.string().min(1, "Item ID required"),
  force: z.boolean().optional().default(false),
});

export const catalogPriceEntrySchema = z.object({
  id: z.string().min(1, "Product ID required"),
  unitPrice: unitPriceFieldSchema.optional(),
  saleCost: unitPriceFieldSchema.optional(),
});

export const updateCatalogPricesSchema = z.object({
  items: z
    .array(catalogPriceEntrySchema)
    .min(1, "Select at least one product"),
  reason: z.string().trim().max(240).optional().nullable(),
});
