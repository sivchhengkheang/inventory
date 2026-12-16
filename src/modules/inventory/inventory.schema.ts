import { z } from "zod";
import { ComponentStatus, LookupKind, TrackingMode } from "@/generated/prisma/client";
import { unitPriceFieldSchema } from "@/modules/catalog/catalog.schema";

export const stockInSchema = z.object({
  itemId: z.string().min(1, "Select an item"),
  locationId: z.string().min(1, "Select target location"),
  unitCost: z.string().trim().optional().nullable(),
  unitPrice: z.string().trim().optional().nullable(),
  saleCost: unitPriceFieldSchema.optional(),
  referenceId: z.string().trim().max(80).optional(),
  note: z.string().trim().max(300).optional(),
  quantity: z.coerce.number().int().min(1).max(10000).optional(),
  serialNumbers: z
    .array(z.string().trim().min(1))
    .max(5000, "Maximum 5,000 serial numbers per save")
    .optional(),
  unitEntries: z
    .array(
      z.object({
        serialNumber: z.string().trim().min(1),
        barcode: z.string().trim().max(100).optional().nullable(),
        assetTag: z.string().trim().max(80).optional().nullable(),
      })
    )
    .max(5000, "Maximum 5,000 serial numbers per save")
    .optional(),
  assetTag: z.string().trim().max(80).optional().nullable(),
  barcode: z.string().trim().max(100).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  cpu: z.string().trim().max(100).optional().nullable(),
  ram: z.string().trim().max(60).optional().nullable(),
  storage: z.string().trim().max(60).optional().nullable(),
  os: z.string().trim().max(60).optional().nullable(),
  specs: z.string().trim().max(2000).optional().nullable(),
  remark: z.string().trim().max(300).optional().nullable(),
});

export const stockAdjustSchema = z.object({
  itemId: z.string().min(1, "Select an item"),
  locationId: z.string().min(1, "Select location"),
  quantityDelta: z.coerce
    .number()
    .int()
    .refine((v) => v !== 0, "Quantity change cannot be 0"),
  note: z.string().trim().min(2, "Reason required").max(300),
});

export const createLookupSchema = z.object({
  kind: z.nativeEnum(LookupKind),
  label: z.string().trim().min(1, "Name is required").max(60),
});

export const createInlineLocationSchema = z.object({
  name: z.string().trim().min(2, "Location name is required").max(100),
});

export const quickCreateItemSchema = z.object({
  name: z.string().trim().min(2, "Item name is required").max(120),
  sku: z.string().trim().max(50).optional().nullable(),
  categoryCode: z.string().trim().min(1, "Select a category").max(60),
  categoryLabel: z.string().trim().max(80).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  model: z.string().trim().max(100).optional().nullable(),
  specs: z.string().trim().max(2000).optional().nullable(),
  uom: z.string().trim().min(1, "Unit is required").max(20).default("pcs"),
  trackingMode: z.nativeEnum(TrackingMode).default(TrackingMode.BULK),
});

export const updateItemSerialPrefixSchema = z.object({
  itemId: z.string().min(1, "Select an item"),
  serialPrefix: z.string().trim().max(40).optional().nullable(),
});

export const batchUpdateUnitsSchema = z
  .object({
    unitIds: z.array(z.string().min(1)).min(1, "Select at least one unit"),
    status: z.nativeEnum(ComponentStatus).optional().nullable(),
    locationId: z.string().trim().optional().nullable(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((data) => Boolean(data.status || data.locationId), {
    message: "Select a status or location to update",
  });

export const updateUnitSchema = z.object({
  id: z.string().min(1, "Unit ID required"),
  serialNumber: z.string().trim().min(1, "Serial number required").max(80),
  model: z.string().trim().max(100).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  cpu: z.string().trim().max(100).optional().nullable(),
  ram: z.string().trim().max(60).optional().nullable(),
  storage: z.string().trim().max(60).optional().nullable(),
  os: z.string().trim().max(60).optional().nullable(),
  barcode: z.string().trim().max(100).optional().nullable(),
  assetTag: z.string().trim().max(80).optional().nullable(),
  status: z.nativeEnum(ComponentStatus),
  locationId: z.string().min(1, "Location required"),
  remark: z.string().trim().max(300).optional().nullable(),
  unitPrice: unitPriceFieldSchema.optional(),
  saleCost: unitPriceFieldSchema.optional(),
});

export const deleteUnitsSchema = z.object({
  unitIds: z.array(z.string().min(1)).min(1, "Select at least one unit"),
});

export const clearBulkStockSchema = z.object({
  itemId: z.string().min(1, "Item ID required"),
});

export const stocktakeSchema = z.object({
  locationId: z.string().min(1, "Select stockroom location"),
  notes: z.string().trim().min(2, "Enter count note / reason").max(300),
  scannedSerials: z.array(z.string().trim()).default([]),
  bulkCounts: z
    .array(
      z.object({
        itemId: z.string().min(1),
        countedQty: z.coerce.number().int().min(0),
      })
    )
    .default([]),
  applyBulkAdjustments: z.boolean().default(true),
});
