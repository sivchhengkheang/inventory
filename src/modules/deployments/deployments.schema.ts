import { z } from "zod";
import { AllocationType } from "@/generated/prisma/client";
import { unitPriceFieldSchema } from "@/modules/catalog/catalog.schema";

export const createDeploymentSchema = z
  .object({
    allocationType: z.nativeEnum(AllocationType).default(AllocationType.SCHOOL),
    deploymentNo: z.string().trim().max(40).optional(),
    founderId: z.string().optional().nullable(),
    schoolId: z.string().optional().nullable(),
    labLocationId: z.string().optional().nullable(),
    recipientName: z.string().trim().max(120).optional().nullable(),
    recipientPhone: z.string().trim().max(40).optional().nullable(),
    handoverDate: z.string().min(1, "Handover date required"),
    warrantyMonths: z.coerce.number().int().min(1).max(60).default(12),
    stationPrefix: z.string().trim().min(1).max(15).default("LAB1"),
    startNumber: z.coerce.number().int().min(1).max(999).default(1),
    stationCount: z.coerce.number().int().min(1).max(200).default(1),
    unitPrice: z.string().trim().optional().nullable(),
    miniPcSerials: z.array(z.string().trim().min(1)).default([]),
    monitorSerials: z.array(z.string().trim().min(1)).default([]),
    extraSerials: z.array(z.string().trim().min(1)).default([]),
    bulkItems: z
      .array(
        z.object({
          itemId: z.string().min(1),
          quantity: z.coerce.number().int().min(1),
        }),
      )
      .default([]),
    saleCosts: z
      .array(
        z.object({
          itemId: z.string().min(1),
          saleCost: unitPriceFieldSchema,
        }),
      )
      .default([]),
    notes: z.string().trim().max(400).optional(),
    handoverSignedBy: z.string().trim().max(120).optional().nullable(),
    handoverSignature: z.string().trim().max(120).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.allocationType === AllocationType.SCHOOL) {
      if (!val.founderId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select a funder / sponsor",
          path: ["founderId"],
        });
      }
      if (!val.schoolId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select a school",
          path: ["schoolId"],
        });
      }
      if (!val.labLocationId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select a lab",
          path: ["labLocationId"],
        });
      }
      return;
    }

    if (!val.recipientName?.trim() && !val.founderId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Recipient name or partner is required",
        path: ["recipientName"],
      });
    }

    const totalSelected =
      val.miniPcSerials.length +
      val.monitorSerials.length +
      val.extraSerials.length +
      val.bulkItems.reduce((sum, b) => sum + b.quantity, 0);
    if (totalSelected < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select at least one serialized unit or bulk item",
        path: ["miniPcSerials"],
      });
    }
  });

export const confirmDeliverySchema = z.object({
  deploymentId: z.string().min(1, "Deployment ID required"),
  handoverSignedBy: z
    .string()
    .trim()
    .min(2, "Teacher / receiver name is required")
    .max(120),
  handoverSignature: z.string().trim().max(120).optional().nullable(),
});
