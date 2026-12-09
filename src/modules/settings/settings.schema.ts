import { z } from "zod";
import { LocationType, StaffRole } from "@/generated/prisma/client";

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
  code: z.string().trim().min(2, "Code required").max(40),
  name: z.string().trim().min(2, "Name required").max(100),
  type: z.nativeEnum(LocationType),
  parentId: z.string().trim().optional().nullable(),
  mapUrl: mapUrlSchema,
});

export const updateLocationSchema = z.object({
  id: z.string().min(1, "Location ID required"),
  code: z.string().trim().min(2, "Code required").max(40).optional(),
  name: z.string().trim().min(2, "Name required").max(100),
  type: z.nativeEnum(LocationType).optional(),
  mapUrl: mapUrlSchema,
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
