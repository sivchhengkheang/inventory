import { z } from "zod";
import { ReplacementType, ServiceDecision } from "@/generated/prisma/client";

export const collectFaultySchema = z.object({
  componentUnitId: z.string().min(1, "Select faulty component"),
  reportedIssue: z.string().trim().min(3, "Describe the issue").max(500),
});

export const inspectTicketSchema = z.object({
  ticketId: z.string().min(1),
  decision: z.nativeEnum(ServiceDecision).refine((d) => d !== "PENDING", {
    message: "Select Fix, Replace New, or Out of Warranty",
  }),
  warrantyEligible: z.boolean(),
  inspectionNotes: z.string().trim().min(2, "Inspection notes required").max(800),
});

export const notifySchoolSchema = z.object({
  ticketId: z.string().min(1),
  schoolNotificationNote: z
    .string()
    .trim()
    .min(2, "Notification note required")
    .max(500),
});

export const consumeRepairPartSchema = z.object({
  ticketId: z.string().min(1),
  itemId: z.string().min(1, "Select spare part"),
  quantity: z.coerce.number().int().min(1).max(100),
});

export const passQcSchema = z.object({
  ticketId: z.string().min(1),
  qcNotes: z.string().trim().max(400).optional(),
});

export const returnComponentSchema = z.object({
  ticketId: z.string().min(1),
  destination: z.enum(["ORIGINAL_STATION", "REFURBISHED_STOCK"]),
});

export const replaceWithNewSchema = z.object({
  ticketId: z.string().min(1),
  newComponentId: z.string().min(1, "Select replacement unit"),
  replacementType: z.nativeEnum(ReplacementType),
  notes: z.string().trim().max(400).optional(),
});
