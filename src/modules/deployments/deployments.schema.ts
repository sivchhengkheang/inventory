import { z } from "zod";
import { AllocationType } from "@/generated/prisma/client";
import { isValidStoredImageValue } from "@/lib/image-value";
import { unitPriceFieldSchema } from "@/modules/catalog/catalog.schema";

export const MAX_DEPLOYMENT_SETS = 2000;
export const MAX_DEPLOYMENT_UNITS = 10000;

const bulkLineSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.coerce.number().int().min(1),
});

const customSetSelectionSchema = z.object({
  segmentId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  setCount: z.coerce.number().int().min(1).max(MAX_DEPLOYMENT_SETS),
  unitPrice: unitPriceFieldSchema.optional().nullable(),
  serialNumbers: z.array(z.string().trim().min(1)).default([]),
  bulkItems: z.array(bulkLineSchema).default([]),
});

export const createDeploymentSchema = z
  .object({
    allocationType: z.nativeEnum(AllocationType).default(AllocationType.SCHOOL),
    pickMode: z.enum(["UNIQUE", "SET", "SET_AND_UNIQUE"]).default("UNIQUE"),
    setCount: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_DEPLOYMENT_SETS)
      .optional()
      .nullable(),
    setUnitPrice: unitPriceFieldSchema.optional().nullable(),
    serverSetCount: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_DEPLOYMENT_SETS)
      .optional()
      .nullable(),
    serverSetUnitPrice: unitPriceFieldSchema.optional().nullable(),
    discountAmount: unitPriceFieldSchema.optional().nullable(),
    deploymentNo: z.string().trim().max(40).optional(),
    funderId: z.string().optional().nullable(),
    schoolId: z.string().optional().nullable(),
    labLocationId: z.string().optional().nullable(),
    recipientName: z.string().trim().max(120).optional().nullable(),
    recipientPhone: z.string().trim().max(40).optional().nullable(),
    handoverDate: z.string().min(1, "Handover date required"),
    warrantyMonths: z.coerce
      .number()
      .int("Enter a whole number (1–60 months)")
      .min(1, "Warranty must be at least 1 month")
      .max(60, "Warranty must be 60 months or less")
      .default(12),
    stationPrefix: z.string().trim().min(1).max(15).default("LAB1"),
    startNumber: z.coerce.number().int().min(1).max(9999).default(1),
    stationCount: z.coerce.number().int().min(1).max(MAX_DEPLOYMENT_UNITS).default(1),
    unitPrice: z.string().trim().optional().nullable(),
    setMiniPcSerials: z.array(z.string().trim().min(1)).default([]),
    setMonitorSerials: z.array(z.string().trim().min(1)).default([]),
    setBulkItems: z.array(bulkLineSchema).default([]),
    serverSetMiniPcSerials: z.array(z.string().trim().min(1)).default([]),
    serverSetRouterSerials: z.array(z.string().trim().min(1)).default([]),
    serverSetBulkItems: z.array(bulkLineSchema).default([]),
    customSets: z.array(customSetSelectionSchema).default([]),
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
      const targetMiniSets = val.setCount ?? 0;
      const targetServerSets = val.serverSetCount ?? 0;
      const hasStandaloneExtras =
        val.miniPcSerials.length +
          val.monitorSerials.length +
          val.extraSerials.length +
          val.bulkItems.reduce((sum, b) => sum + b.quantity, 0) >
        0;

      if (
        targetMiniSets < 1 &&
        targetServerSets < 1 &&
        val.customSets.length === 0 &&
        !hasStandaloneExtras
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Enter at least 1 Mini Station set, Content Server set, or item",
          path: ["setCount"],
        });
      }

      const miniStationSerials: string[] = [];
      if (targetMiniSets > 0) {
        const setMiniSet = new Set(val.setMiniPcSerials);
        const setMonSet = new Set(val.setMonitorSerials);
        if (setMiniSet.size !== targetMiniSets) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetMiniSets} unique Mini PC S/N for the station sets`,
            path: ["setMiniPcSerials"],
          });
        }
        if (setMonSet.size !== targetMiniSets) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetMiniSets} unique Monitor S/N for the station sets`,
            path: ["setMonitorSerials"],
          });
        }
        const distinctBulkIds = new Set(val.setBulkItems.map((b) => b.itemId));
        if (
          val.setBulkItems.length !== 2 ||
          distinctBulkIds.size !== 2 ||
          val.setBulkItems.some((b) => b.quantity !== targetMiniSets)
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select Keyboard & Mouse Set and Mouse Pad (${targetMiniSets} each) for the station sets`,
            path: ["setBulkItems"],
          });
        }
        miniStationSerials.push(...setMiniSet, ...setMonSet);
      }

      const serverSerials: string[] = [];
      if (targetServerSets > 0) {
        const serverMiniSet = new Set(val.serverSetMiniPcSerials);
        const serverRouterSerialSet = new Set(val.serverSetRouterSerials);
        const serverBulkTotal = val.serverSetBulkItems.reduce(
          (sum, b) => sum + b.quantity,
          0,
        );

        if (serverMiniSet.size !== targetServerSets) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetServerSets} unique Mini unit S/N for KOOMPI Content Server sets`,
            path: ["serverSetMiniPcSerials"],
          });
        }

        const validSerializedRouters =
          serverRouterSerialSet.size === targetServerSets && serverBulkTotal === 0;
        const validBulkRouters =
          val.serverSetBulkItems.length === 1 &&
          serverBulkTotal === targetServerSets &&
          serverRouterSerialSet.size === 0;
        if (!validSerializedRouters && !validBulkRouters) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select ${targetServerSets} Router(s) for KOOMPI Content Server sets`,
            path: ["serverSetRouterSerials"],
          });
        }

        serverSerials.push(...serverMiniSet, ...serverRouterSerialSet);
      }

      const miniStationSerialSet = new Set(miniStationSerials);
      for (const sn of serverSerials) {
        if (miniStationSerialSet.has(sn)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Serial ${sn} cannot be picked in both Mini Station Set and KOOMPI Content Server Set`,
            path: ["serverSetMiniPcSerials"],
          });
          break;
        }
      }

      const customSerials: string[] = [];
      const seenSetSerials = new Set([...miniStationSerials, ...serverSerials]);
      for (const cs of val.customSets) {
        const pickedCount =
          cs.serialNumbers.length +
          cs.bulkItems.reduce((sum, b) => sum + b.quantity, 0);
        if (pickedCount < cs.setCount) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Select items for "${cs.title}" (${cs.setCount} set(s))`,
            path: ["customSets"],
          });
        }
        for (const sn of cs.serialNumbers) {
          if (seenSetSerials.has(sn)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Serial ${sn} cannot be picked across multiple segments`,
              path: ["customSets"],
            });
            break;
          }
          seenSetSerials.add(sn);
          customSerials.push(sn);
        }
      }

      const extraSerialSet = new Set([
        ...val.miniPcSerials,
        ...val.monitorSerials,
        ...val.extraSerials,
      ]);
      for (const sn of [...miniStationSerials, ...serverSerials, ...customSerials]) {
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
      val.serverSetMiniPcSerials.length +
      val.serverSetRouterSerials.length +
      val.serverSetBulkItems.reduce((sum, b) => sum + b.quantity, 0) +
      val.customSets.reduce(
        (sum, cs) =>
          sum +
          cs.serialNumbers.length +
          cs.bulkItems.reduce((bs, b) => bs + b.quantity, 0),
        0,
      ) +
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
      (v) => isValidStoredImageValue(v),
      "Upload a valid reference photo",
    ),
});

export const cancelDeploymentSchema = z.object({
  deploymentId: z.string().min(1, "Deployment ID required"),
  reason: z.string().trim().max(300).optional().nullable(),
});
