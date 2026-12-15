import { z } from "zod";
import { AllocationType } from "@/generated/prisma/client";
import { unitPriceFieldSchema } from "@/modules/catalog/catalog.schema";

const bulkLineSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.coerce.number().int().min(1),
});

export const createDeploymentSchema = z
  .object({
    allocationType: z.nativeEnum(AllocationType).default(AllocationType.SCHOOL),
    pickMode: z.enum(["UNIQUE", "SET", "SET_AND_UNIQUE"]).default("UNIQUE"),
    setCount: z.coerce.number().int().min(1).max(200).optional().nullable(),
    setUnitPrice: unitPriceFieldSchema.optional().nullable(),
    discountAmount: unitPriceFieldSchema.optional().nullable(),
    deploymentNo: z.string().trim().max(40).optional(),
    funderId: z.string().optional().nullable(),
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
    setMiniPcSerials: z.array(z.string().trim().min(1)).default([]),
    setMonitorSerials: z.array(z.string().trim().min(1)).default([]),
    setBulkItems: z.array(bulkLineSchema).default([]),
    miniPcSerials: z.array(z.string().trim().min(1)).default([]),
    monitorSerials: z.array(z.string().trim().min(1)).default([]),
    extraSerials: z.array(z.string().trim().min(1)).default([]),
    bulkItems: z.array(bulkLineSchema).default([]),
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
    if (val.pickMode !== "UNIQUE") {
      const targetSets = val.setCount ?? 0;
      if (targetSets < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter at least 1 KOOMPI Mini Station set",
          path: ["setCount"],
        });
      } else {
        const setMiniSet = new Set(val.setMiniPcSerials);
        const setMonSet = new Set(val.setMonitorSerials);
        if (setMiniSet.size !== targetSets) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetSets} unique Mini PC S/N for the station sets`,
            path: ["setMiniPcSerials"],
          });
        }
        if (setMonSet.size !== targetSets) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetSets} unique Monitor S/N for the station sets`,
            path: ["setMonitorSerials"],
          });
        }
        const distinctBulkIds = new Set(val.setBulkItems.map((b) => b.itemId));
        if (
          val.setBulkItems.length !== 2 ||
          distinctBulkIds.size !== 2 ||
          val.setBulkItems.some((b) => b.quantity !== targetSets)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select Keyboard & Mouse Set and Mouse Pad (${targetSets} each) for the station sets`,
            path: ["setBulkItems"],
          });
        }

        const extraSerialSet = new Set([
          ...val.miniPcSerials,
          ...val.monitorSerials,
          ...val.extraSerials,
        ]);
        for (const sn of [...setMiniSet, ...setMonSet]) {
          if (extraSerialSet.has(sn)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Serial ${sn} cannot be picked in both Set and Extra Unique items`,
              path: ["extraSerials"],
            });
            break;
          }
        }
      }
    }

    if (val.allocationType === AllocationType.SCHOOL) {
      if (!val.funderId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select a funder / sponsor",
          path: ["funderId"],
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

    if (!val.recipientName?.trim() && !val.funderId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Recipient name or partner is required",
        path: ["recipientName"],
      });
    }

    const totalSelected =
      val.setMiniPcSerials.length +
      val.setMonitorSerials.length +
      val.setBulkItems.reduce((sum, b) => sum + b.quantity, 0) +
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
  recipientPhone: z
    .string({ error: "Contact number is required" })
    .trim()
    .min(5, "Contact number is required")
    .max(40),
  handoverSignature: z.string().trim().max(120).optional().nullable(),
  handoverProofImage: z
    .string({ error: "Reference photo is required" })
    .trim()
    .min(1, "Reference photo is required")
    .max(900_000, "Reference photo must be under 900 KB")
    .refine(
      (v) => v.startsWith("data:image/"),
      "Upload a valid reference photo",
    ),
});

export const cancelDeploymentSchema = z.object({
  deploymentId: z.string().min(1, "Deployment ID required"),
  reason: z.string().trim().max(300).optional().nullable(),
});
