import { z } from "zod";

export const createFunderSchema = z.object({
  name: z.string().trim().min(2, "Funder name required").max(120),
  organization: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email("Invalid email").optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional(),
});

export const createSchoolSchema = z.object({
  name: z.string().trim().min(2, "School name required").max(160),
  locationId: z.string().trim().optional().nullable(),
  province: z.string().trim().max(80).optional(),
  address: z.string().trim().max(240).optional(),
  focalPerson: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  initialLabName: z.string().trim().max(80).optional(),
});

export const createSchoolLabSchema = z.object({
  schoolId: z.string().min(1),
  name: z.string().trim().min(2, "Lab name required").max(80),
});

export const updateStationNotesSchema = z.object({
  stationId: z.string().min(1),
  schoolId: z.string().min(1),
  notes: z.string().trim().max(1000),
});

export const attachComponentToStationSchema = z.object({
  stationId: z.string().min(1),
  schoolId: z.string().min(1),
  componentUnitId: z.string().min(1, "Select a component"),
});

export const updateFunderContactsSchema = z.object({
  funderId: z.string().min(1),
  name: z.string().trim().min(2, "Funder name required").max(120).optional(),
  organization: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Invalid email")
    .optional()
    .or(z.literal(""))
    .nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export const updateSchoolContactsSchema = z.object({
  schoolId: z.string().min(1),
  province: z.string().trim().max(80).optional().nullable(),
  focalPerson: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
});
