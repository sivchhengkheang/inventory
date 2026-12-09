import { z } from "zod";
import { TrackingMode } from "@/generated/prisma/client";

export const createCatalogItemSchema = z.object({
  sku: z.string().trim().max(50).optional().nullable(),
  name: z.string().trim().min(2, "Item name required").max(120),
  category: z.string().trim().min(1, "Category required").max(80).default("OTHER"),
  categoryLabel: z.string().trim().max(80).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  trackingMode: z.nativeEnum(TrackingMode),
  uom: z.string().trim().min(1).max(20).default("pcs"),
  minStockLevel: z.coerce.number().int().min(0).max(10000).default(5),
  unitCost: z.string().trim().optional().nullable(),
  unitPrice: z.string().trim().optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  cpu: z.string().trim().max(100).optional().nullable(),
  ram: z.string().trim().max(60).optional().nullable(),
  storage: z.string().trim().max(60).optional().nullable(),
  os: z.string().trim().max(60).optional().nullable(),
  specs: z.string().trim().max(300).optional().nullable(),
  serialPrefix: z.string().trim().max(40).optional().nullable(),
});

export const updateCatalogItemSchema = createCatalogItemSchema.extend({
  id: z.string().min(1, "Item ID required"),
});

export const deleteCatalogItemSchema = z.object({
  id: z.string().min(1, "Item ID required"),
  force: z.boolean().optional().default(false),
});
