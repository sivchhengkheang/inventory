import { z } from "zod";
import { ReplacementType, ServiceDecision } from "@/generated/prisma/client";
import { isValidStoredImageValue } from "@/lib/image-value";
import { ISSUE_CATEGORIES } from "@/modules/service/service-workflow";

const optionalPhotoSchema = z
  .string()
  .trim()
  .max(900_000, "Photo must be under 900 KB")
  .refine((v) => isValidStoredImageValue(v), "Upload a valid image file")
  .optional()
  .nullable();

export { ISSUE_CATEGORIES };

export const collectFaultySchema = z.object({
  componentUnitId: z.string().min(1, "Select faulty component"),
  collectedAt: z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || !Number.isNaN(new Date(v).getTime()),
      "Enter a valid receive date",
    ),
  issueCategory: z.enum(ISSUE_CATEGORIES, {
    error: "Select an issue category",
  }),
  reportedIssue: z
    .string()
    .trim()
    .min(10, "Describe the issue (at least 10 characters)")
    .max(500),
  technicianId: z.string().trim().optional().nullable(),
  intakePhoto: optionalPhotoSchema,
});

export const assignTechnicianSchema = z.object({
  ticketId: z.string().min(1),
  technicianId: z.string().trim().optional().nullable(),
});

export const inspectTicketSchema = z.object({
  ticketId: z.string().min(1),
  decision: z.nativeEnum(ServiceDecision).refine((d) => d !== "PENDING", {
    message: "Select Fix, Replace New, or Out of Warranty",
  }),
  warrantyEligible: z.boolean(),
  inspectionNotes: z.string().trim().min(2, "Inspection notes required").max(800),
  technicianId: z.string().trim().optional().nullable(),
});

const optionalFeeSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine(
    (v) => !v || /^\d+(\.\d{1,2})?$/.test(v),
    "Cost / fee must be a valid amount (e.g. 25.00)",
  );

export const notifySchoolSchema = z.object({
  ticketId: z.string().min(1),
  schoolNotificationNote: z
    .string()
    .trim()
    .min(2, "Notification note required")
    .max(500),
  nextAction: z
    .enum(["PROCEED_REPAIR", "PROCEED_REPLACE", "RETURN_UNREPAIRED", "SCRAP"])
    .optional(),
  repairFee: optionalFeeSchema,
});

export const startOutOfWarrantyRepairSchema = z.object({
  ticketId: z.string().min(1),
  repairFee: optionalFeeSchema,
  notes: z.string().trim().max(400).optional(),
});

export const consumeRepairPartSchema = z.object({
  ticketId: z.string().min(1),
  itemId: z.string().min(1, "Select spare part"),
  componentUnitId: z.string().trim().optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(100),
});

export const removeRepairPartSchema = z.object({
  ticketId: z.string().min(1),
  partUsageId: z.string().min(1),
});

export const passQcSchema = z.object({
  ticketId: z.string().min(1),
  outcome: z.enum(["PASS", "FAIL"]).default("PASS"),
  qcNotes: z.string().trim().max(400).optional(),
  repairFee: optionalFeeSchema,
});

export const returnComponentSchema = z
  .object({
    ticketId: z.string().min(1),
    destination: z.enum([
      "ORIGINAL_STATION",
      "REFURBISHED_STOCK",
      "SCRAP",
    ]),
    returnSignedBy: z.string().trim().max(120).optional().nullable(),
    returnContactPhone: z.string().trim().max(40).optional().nullable(),
    returnProofImage: z
      .string()
      .trim()
      .max(900_000, "Reference photo must be under 900 KB")
      .refine(
        (v) => !v || isValidStoredImageValue(v),
        "Upload a valid reference photo",
      )
      .optional()
      .nullable(),
    repairFee: optionalFeeSchema,
    restoreParts: z.boolean().optional(),
    notes: z.string().trim().max(400).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.destination !== "ORIGINAL_STATION") return;
    if (!val.returnSignedBy || val.returnSignedBy.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Receiver / teacher name is required",
        path: ["returnSignedBy"],
      });
    }
    if (!val.returnContactPhone || val.returnContactPhone.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Contact number is required",
        path: ["returnContactPhone"],
      });
    }
    if (
      !val.returnProofImage ||
      !isValidStoredImageValue(val.returnProofImage)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Reference photo is required",
        path: ["returnProofImage"],
      });
    }
  });

export const replaceWithNewSchema = z.object({
  ticketId: z.string().min(1),
  newComponentId: z.string().min(1, "Select replacement unit"),
  replacementType: z.nativeEnum(ReplacementType),
  returnSignedBy: z
    .string()
    .trim()
    .min(2, "Receiver / teacher name is required")
    .max(120),
  returnContactPhone: z
    .string({ error: "Contact number is required" })
    .trim()
    .min(5, "Contact number is required")
    .max(40),
  returnProofImage: z
    .string({ error: "Reference photo is required" })
    .trim()
    .min(1, "Reference photo is required")
    .max(900_000, "Reference photo must be under 900 KB")
    .refine(
      (v) => isValidStoredImageValue(v),
      "Upload a valid reference photo",
    ),
  repairFee: optionalFeeSchema,
  restoreParts: z.boolean().optional(),
  notes: z.string().trim().max(400).optional(),
});

export const cancelServiceTicketSchema = z.object({
  ticketId: z.string().min(1),
  reason: z
    .string({ error: "Cancel reason is required" })
    .trim()
    .min(5, "Cancel reason is required (at least 5 characters)")
    .max(300),
});
