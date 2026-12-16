import { z } from "zod";
import {
  DeploymentSegmentType,
  SegmentSlotMatchType,
  StaffRole,
} from "@/generated/prisma/client";
import { unitPriceFieldSchema } from "@/modules/catalog/catalog.schema";

const mapUrlSchema = z
  .string()
  .trim()
  .max(500, "Map URL too long")
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Enter a valid Google Maps URL (https://...)" }
  );

export const createLocationSchema = z.object({
  code: z.string().trim().max(40).optional(),
  name: z.string().trim().min(2, "Name required").max(160),
  type: z.string().trim().min(1, "Type is required").max(60),
  typeLabel: z.string().trim().max(80).optional().nullable(),
  parentId: z.string().trim().optional().nullable(),
  mapUrl: mapUrlSchema,
  province: z.string().trim().max(80).optional().nullable(),
  focalPerson: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  initialLabName: z.string().trim().max(80).optional().nullable(),
});

export const updateLocationSchema = z.object({
  id: z.string().min(1, "Location ID required"),
  code: z.string().trim().min(2, "Code required").max(40).optional(),
  name: z.string().trim().min(2, "Name required").max(160),
  type: z.string().trim().min(1).max(60).optional(),
  typeLabel: z.string().trim().max(80).optional().nullable(),
  mapUrl: mapUrlSchema,
  schoolName: z.string().trim().min(2, "School name required").max(160).optional().nullable(),
  province: z.string().trim().max(80).optional().nullable(),
  focalPerson: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
});

export const deleteLocationSchema = z.object({
  id: z.string().min(1, "Location ID required"),
  force: z.boolean().optional().default(false),
});

export const updateLookupSchema = z.object({
  id: z.string().min(1, "Lookup ID required"),
  label: z.string().trim().min(1, "Name required").max(80),
});

export const deleteLookupSchema = z.object({
  id: z.string().min(1, "Lookup ID required"),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Name required").max(100),
  email: z.string().trim().email("Valid email required"),
  role: z.nativeEnum(StaffRole),
});

export const updateStaffRoleSchema = z.object({
  id: z.string().min(1),
  role: z.nativeEnum(StaffRole),
  active: z.boolean(),
});

const avatarUrlSchema = z
  .string()
  .trim()
  .max(950_000, "Profile photo is too large")
  .optional()
  .nullable()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith("data:image/")) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Upload an image or enter a valid image URL" }
  );

export const updateStaffProfileSchema = z.object({
  id: z.string().min(1, "Staff ID required"),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  avatarUrl: avatarUrlSchema,
});

export const segmentSlotSchema = z.object({
  label: z.string().trim().min(1, "Slot label required").max(80),
  matchType: z
    .nativeEnum(SegmentSlotMatchType)
    .default(SegmentSlotMatchType.ITEM),
  matchValue: z
    .string()
    .trim()
    .min(1, "Select an item or category")
    .max(120),
  quantityPerSet: z.coerce.number().int().min(1).max(100).default(1),
});

export const upsertDeploymentSegmentSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(2, "Segment name required").max(60),
  deliveryTitle: z.string().trim().max(120).optional().nullable(),
  segmentType: z
    .nativeEnum(DeploymentSegmentType)
    .default(DeploymentSegmentType.ITEM),
  defaultSetPrice: unitPriceFieldSchema.optional().nullable(),
  active: z.boolean().optional().default(true),
  slots: z
    .array(segmentSlotSchema)
    .min(1, "Add at least 1 product or category slot")
    .max(10),
});

export const deleteDeploymentSegmentSchema = z.object({
  id: z.string().min(1, "Segment ID required"),
});
