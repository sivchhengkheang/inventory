import {
  AllocationType,
  ComponentStatus,
  LocationType,
  LookupKind,
  MovementType,
  TrackingMode,
  type Prisma,
} from "@/generated/prisma/client";
import { listDeploymentSegments } from "@/modules/settings/settings.service";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, type AuditTx } from "@/modules/audit/audit.service";
import {
  applyCatalogPriceUpdate,
  normalizeUnitPrice,
} from "@/modules/catalog/catalog.service";
import { calculateWarrantyEnd } from "@/lib/warranty";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import { formatModelSpec } from "@/lib/spec-lines";
import {
  buildDeliveryNoteDataFromDeployment,
  buildDeliveryNoteItems,
  computeNextYearlyDeploymentNo,
  getDeploymentYearPrefix,
  type DeliveryNoteData,
} from "@/modules/deployments/delivery-note-items";
import {
  computeDeploymentTotals,
  DEFAULT_SET_UNIT_PRICE,
} from "@/modules/deployments/set-pricing";
import type {
  cancelDeploymentSchema,
  confirmDeliverySchema,
  createDeploymentSchema,
} from "@/modules/deployments/deployments.schema";
import type { z } from "zod";

function parseCustomSetRefId(refType: string | null | undefined): string | null {
  if (!refType) return null;
  if (refType.startsWith("DEPLOYMENT_CUSTOM:")) {
    return refType.slice("DEPLOYMENT_CUSTOM:".length) || null;
  }
  if (refType.startsWith("ALLOCATION_CUSTOM:")) {
    return refType.slice("ALLOCATION_CUSTOM:".length) || null;
  }
  return null;
}

/** Deploys serialized units + bulk accessories cleanly and tracks per-product Sale Costs. */
async function deploySelectedInventory(
  tx: AuditTx,
  params: {
    deploymentId: string;
    deploymentNo: string;
    targetLocationId: string;
    targetUnitStatus: ComponentStatus;
    funderId: string | null;
    handoverDate: Date;
    warrantyEnd: Date;
    uniqueSerials: string[];
    setSerialSet?: Set<string>;
    serverSetSerialSet?: Set<string>;
    customSerialRefBySn?: Map<string, string>;
    bulkItems: Array<{ itemId: string; quantity: number }>;
    setBulkQtyByItemId?: Map<string, number> | null;
    serverSetBulkQtyByItemId?: Map<string, number> | null;
    customBulkQtyByRef?: Map<string, Map<string, number>> | null;
    saleCostByItemId: Map<string, string | null>;
    fallbackSaleCostStr: string | null;
    referenceType: string;
    setReferenceType?: string;
    serverSetReferenceType?: string;
    movementNote: string;
    unitRemark: string | null;
    clearReturnedAt?: boolean;
    checkBulkAvailability?: boolean;
    createdById: string;
  },
): Promise<{ totalSaleAmount: number | null; pricedUnitCount: number }> {
  const loggedCatalogCosts = new Map<
    string,
    {
      item: {
        id: string;
        name: string;
        model: string | null;
        unitPrice: { toString(): string } | string | null;
        saleCost: { toString(): string } | string | null;
      };
      nextSaleCost: string | null;
    }
  >();

  let totalSaleSum = 0;
  let pricedUnitCount = 0;

  if (params.uniqueSerials.length > 0) {
    const units = await tx.componentUnit.findMany({
      where: { serialNumber: { in: params.uniqueSerials } },
      include: {
        item: {
          select: {
            id: true,
            name: true,
            model: true,
            unitPrice: true,
            saleCost: true,
          },
        },
      },
    });
    const bySerial = new Map(units.map((u) => [u.serialNumber, u]));

    for (const sn of params.uniqueSerials) {
      const unit = bySerial.get(sn);
      if (!unit) {
        throw new Error(`Serial not found in stock: ${sn}`);
      }
      if (
        unit.status !== ComponentStatus.IN_STOCK &&
        unit.status !== ComponentStatus.REFURBISHED
      ) {
        throw new Error(
          `${sn} is not available (current status: ${unit.status})`,
        );
      }

      const isMiniSetUnit = Boolean(params.setSerialSet?.has(sn));
      const isServerSetUnit = Boolean(params.serverSetSerialSet?.has(sn));
      const customUnitRef = params.customSerialRefBySn?.get(sn);
      const isSetUnit =
        isMiniSetUnit || isServerSetUnit || Boolean(customUnitRef);
      const explicitCost = params.saleCostByItemId.has(unit.item.id)
        ? params.saleCostByItemId.get(unit.item.id)!
        : undefined;
      const resolvedUnitSaleCost = isSetUnit
        ? null
        : explicitCost !== undefined
          ? explicitCost
          : (params.fallbackSaleCostStr ??
            unit.saleCost?.toString() ??
            unit.item.saleCost?.toString() ??
            null);

      if (resolvedUnitSaleCost !== null) {
        totalSaleSum += Number(resolvedUnitSaleCost);
        pricedUnitCount += 1;
      }

      const fromLocationId = unit.locationId;
      await tx.componentUnit.update({
        where: { id: unit.id },
        data: {
          status: params.targetUnitStatus,
          locationId: params.targetLocationId,
          stationId: null,
          funderId: params.funderId,
          deploymentId: params.deploymentId,
          warrantyStart: params.handoverDate,
          warrantyEnd: params.warrantyEnd,
          ...(params.clearReturnedAt ? { returnedAt: null } : {}),
          ...(params.unitRemark !== null ? { remark: params.unitRemark } : {}),
          ...(isSetUnit ? {} : { saleCost: resolvedUnitSaleCost }),
        },
      });

      if (
        !isSetUnit &&
        (explicitCost !== undefined || params.fallbackSaleCostStr !== null)
      ) {
        loggedCatalogCosts.set(unit.item.id, {
          item: unit.item,
          nextSaleCost:
            explicitCost !== undefined
              ? explicitCost
              : params.fallbackSaleCostStr,
        });
      }

      await applyStockDelta(tx, {
        itemId: unit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: unit.itemId,
        locationId: params.targetLocationId,
        delta: 1,
      });

      await recordMovement(tx, {
        itemId: unit.itemId,
        componentUnitId: unit.id,
        fromLocationId,
        toLocationId: params.targetLocationId,
        movementType: MovementType.DEPLOY_OUT,
        quantity: 1,
        referenceType:
          customUnitRef ??
          (isServerSetUnit && params.serverSetReferenceType
            ? params.serverSetReferenceType
            : isMiniSetUnit && params.setReferenceType
              ? params.setReferenceType
              : params.referenceType),
        referenceId: params.deploymentNo,
        note: params.movementNote,
        performedById: params.createdById,
      });
    }
  }

  if (params.bulkItems.length > 0) {
    const hqStock = await getSystemLocation(tx, "STOCK");
    for (const bulk of params.bulkItems) {
      const item = await tx.itemCatalog.findUnique({
        where: { id: bulk.itemId },
      });
      if (!item || item.trackingMode !== TrackingMode.BULK) {
        throw new Error("Invalid bulk item in deployment");
      }

      const miniSetBulkQty = params.setBulkQtyByItemId?.get(item.id) ?? 0;
      const serverSetBulkQty =
        params.serverSetBulkQtyByItemId?.get(item.id) ?? 0;
      const customBulkMapForItem = params.customBulkQtyByRef?.get(item.id);
      let customSetBulkTotal = 0;
      customBulkMapForItem?.forEach((qty) => {
        customSetBulkTotal += qty;
      });
      const extraBulkQty = Math.max(
        0,
        bulk.quantity - miniSetBulkQty - serverSetBulkQty - customSetBulkTotal,
      );
      const pricedBulkQty = extraBulkQty;
      const explicitCost = params.saleCostByItemId.has(item.id)
        ? params.saleCostByItemId.get(item.id)!
        : undefined;
      const resolvedBulkSaleCost =
        pricedBulkQty > 0
          ? explicitCost !== undefined
            ? explicitCost
            : (params.fallbackSaleCostStr ?? item.saleCost?.toString() ?? null)
          : null;

      if (resolvedBulkSaleCost !== null && pricedBulkQty > 0) {
        totalSaleSum += Number(resolvedBulkSaleCost) * pricedBulkQty;
        pricedUnitCount += pricedBulkQty;
      }

      if (
        pricedBulkQty > 0 &&
        (explicitCost !== undefined || params.fallbackSaleCostStr !== null)
      ) {
        loggedCatalogCosts.set(item.id, {
          item,
          nextSaleCost:
            explicitCost !== undefined
              ? explicitCost
              : params.fallbackSaleCostStr,
        });
      }

      let primarySourceLocationId = hqStock.id;
      if (params.checkBulkAvailability) {
        const availableBalances = await tx.stockBalance.findMany({
          where: {
            itemId: item.id,
            quantity: { gt: 0 },
            location: {
              type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] },
            },
          },
          orderBy: { quantity: "desc" },
        });
        const totalAvailable = availableBalances.reduce(
          (sum, bal) => sum + bal.quantity,
          0,
        );
        if (totalAvailable < bulk.quantity) {
          throw new Error(
            `Not enough stock for ${item.name} (in stock: ${totalAvailable}, requested: ${bulk.quantity})`,
          );
        }
        primarySourceLocationId =
          availableBalances[0]?.locationId ?? hqStock.id;
        let remaining = bulk.quantity;
        for (const bal of availableBalances) {
          if (remaining <= 0) break;
          const take = Math.min(bal.quantity, remaining);
          await applyStockDelta(tx, {
            itemId: item.id,
            locationId: bal.locationId,
            delta: -take,
          });
          remaining -= take;
        }
      } else {
        await applyStockDelta(tx, {
          itemId: item.id,
          locationId: hqStock.id,
          delta: -bulk.quantity,
        });
      }

      await applyStockDelta(tx, {
        itemId: item.id,
        locationId: params.targetLocationId,
        delta: bulk.quantity,
      });

      if (miniSetBulkQty > 0) {
        await recordMovement(tx, {
          itemId: item.id,
          fromLocationId: primarySourceLocationId,
          toLocationId: params.targetLocationId,
          movementType: MovementType.DEPLOY_OUT,
          quantity: miniSetBulkQty,
          referenceType: params.setReferenceType ?? params.referenceType,
          referenceId: params.deploymentNo,
          note: params.movementNote,
          performedById: params.createdById,
        });
      }
      if (serverSetBulkQty > 0) {
        await recordMovement(tx, {
          itemId: item.id,
          fromLocationId: primarySourceLocationId,
          toLocationId: params.targetLocationId,
          movementType: MovementType.DEPLOY_OUT,
          quantity: serverSetBulkQty,
          referenceType:
            params.serverSetReferenceType ?? params.referenceType,
          referenceId: params.deploymentNo,
          note: params.movementNote,
          performedById: params.createdById,
        });
      }
      if (customBulkMapForItem) {
        for (const [customRefType, customQty] of customBulkMapForItem.entries()) {
          if (customQty <= 0) continue;
          await recordMovement(tx, {
            itemId: item.id,
            fromLocationId: primarySourceLocationId,
            toLocationId: params.targetLocationId,
            movementType: MovementType.DEPLOY_OUT,
            quantity: customQty,
            referenceType: customRefType,
            referenceId: params.deploymentNo,
            note: params.movementNote,
            performedById: params.createdById,
          });
        }
      }
      if (extraBulkQty > 0) {
        await recordMovement(tx, {
          itemId: item.id,
          fromLocationId: primarySourceLocationId,
          toLocationId: params.targetLocationId,
          movementType: MovementType.DEPLOY_OUT,
          quantity: extraBulkQty,
          referenceType: params.referenceType,
          referenceId: params.deploymentNo,
          note: params.movementNote,
          performedById: params.createdById,
        });
      }
    }
  }

  for (const entry of loggedCatalogCosts.values()) {
    await applyCatalogPriceUpdate(tx, {
      item: entry.item,
      rawNextSaleCost: entry.nextSaleCost,
      performedById: params.createdById,
      reason: `Set sale cost on deployment ${params.deploymentNo}`,
    });
  }

  return {
    totalSaleAmount: pricedUnitCount > 0 ? totalSaleSum : null,
    pricedUnitCount,
  };
}

async function generateNextDeploymentNo(
  tx: Prisma.TransactionClient,
  handoverDate: Date,
): Promise<string> {
  const prefix = getDeploymentYearPrefix(handoverDate);
  // Serialize concurrent yearly sequence reads inside the transaction
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
  const existing = await tx.deployment.findMany({
    where: { deploymentNo: { startsWith: prefix } },
    select: { deploymentNo: true },
  });
  return computeNextYearlyDeploymentNo(
    prefix,
    existing.map((row) => row.deploymentNo),
  );
}

export async function createDeployment(
  input: z.infer<typeof createDeploymentSchema>,
  createdById: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const handoverDate = new Date(input.handoverDate);
      if (Number.isNaN(handoverDate.getTime())) {
        throw new Error("Invalid handover date");
      }
      const warrantyEnd = calculateWarrantyEnd(
        handoverDate,
        input.warrantyMonths,
      );

      const parsedUnitPrice =
        input.unitPrice !== undefined &&
        input.unitPrice !== null &&
        String(input.unitPrice).trim() !== ""
          ? Number(input.unitPrice)
          : null;
      if (parsedUnitPrice !== null && !Number.isFinite(parsedUnitPrice)) {
        throw new Error("Invalid unit price");
      }
      const fallbackSaleCostStr =
        parsedUnitPrice !== null ? parsedUnitPrice.toFixed(2) : null;

      const saleCostByItemId = new Map<string, string | null>();
      for (const row of input.saleCosts ?? []) {
        saleCostByItemId.set(row.itemId, normalizeUnitPrice(row.saleCost));
      }

      const hasMiniSet =
        input.pickMode !== "UNIQUE" &&
        Boolean(input.setCount && input.setCount > 0);
      const hasServerSet =
        input.pickMode !== "UNIQUE" &&
        Boolean(input.serverSetCount && input.serverSetCount > 0);
      const activeCustomSets =
        input.pickMode !== "UNIQUE" ? (input.customSets ?? []) : [];
      const hasCustomSets = activeCustomSets.length > 0;
      const isSetMode = hasMiniSet || hasServerSet || hasCustomSets;
      const setCountValue = hasMiniSet ? (input.setCount ?? 0) : null;
      const resolvedSetUnitPriceStr = hasMiniSet
        ? (normalizeUnitPrice(input.setUnitPrice ?? DEFAULT_SET_UNIT_PRICE) ??
          DEFAULT_SET_UNIT_PRICE)
        : null;
      const resolvedSetUnitPriceNum =
        resolvedSetUnitPriceStr !== null
          ? Number(resolvedSetUnitPriceStr)
          : null;

      const serverSetCountValue = hasServerSet
        ? (input.serverSetCount ?? 0)
        : null;
      const resolvedServerSetUnitPriceStr = hasServerSet
        ? normalizeUnitPrice(input.serverSetUnitPrice)
        : null;
      const resolvedServerSetUnitPriceNum =
        resolvedServerSetUnitPriceStr !== null
          ? Number(resolvedServerSetUnitPriceStr)
          : null;

      const rawDiscountStr = normalizeUnitPrice(input.discountAmount);
      const requestedDiscountNum =
        rawDiscountStr !== null ? Number(rawDiscountStr) : 0;

      const miniSetSerialList = hasMiniSet
        ? [...input.setMiniPcSerials, ...input.setMonitorSerials]
        : [];
      const setSerialSet = new Set(miniSetSerialList);
      const serverSetSerialList = hasServerSet
        ? [...input.serverSetMiniPcSerials, ...input.serverSetRouterSerials]
        : [];
      const serverSetSerialSet = new Set(serverSetSerialList);
      const customSetSerialList = activeCustomSets.flatMap(
        (cs) => cs.serialNumbers,
      );
      const extraSerialList = [
        ...input.miniPcSerials,
        ...input.monitorSerials,
        ...input.extraSerials,
      ];
      const uniqueSerials = Array.from(
        new Set([
          ...miniSetSerialList,
          ...serverSetSerialList,
          ...customSetSerialList,
          ...extraSerialList,
        ]),
      );

      const mergedBulkMap = new Map<string, number>();
      const setBulkQtyByItemId = hasMiniSet ? new Map<string, number>() : null;
      const serverSetBulkQtyByItemId = hasServerSet
        ? new Map<string, number>()
        : null;
      if (hasMiniSet) {
        for (const b of input.setBulkItems) {
          mergedBulkMap.set(
            b.itemId,
            (mergedBulkMap.get(b.itemId) ?? 0) + b.quantity,
          );
          setBulkQtyByItemId?.set(
            b.itemId,
            (setBulkQtyByItemId.get(b.itemId) ?? 0) + b.quantity,
          );
        }
      }
      if (hasServerSet) {
        for (const b of input.serverSetBulkItems) {
          mergedBulkMap.set(
            b.itemId,
            (mergedBulkMap.get(b.itemId) ?? 0) + b.quantity,
          );
          serverSetBulkQtyByItemId?.set(
            b.itemId,
            (serverSetBulkQtyByItemId.get(b.itemId) ?? 0) + b.quantity,
          );
        }
      }
      for (const cs of activeCustomSets) {
        for (const b of cs.bulkItems) {
          mergedBulkMap.set(
            b.itemId,
            (mergedBulkMap.get(b.itemId) ?? 0) + b.quantity,
          );
        }
      }
      for (const b of input.bulkItems) {
        mergedBulkMap.set(
          b.itemId,
          (mergedBulkMap.get(b.itemId) ?? 0) + b.quantity,
        );
      }
      const mergedBulkItems = Array.from(mergedBulkMap.entries()).map(
        ([itemId, quantity]) => ({ itemId, quantity }),
      );

      const bulkUnitCount = mergedBulkItems.reduce((s, b) => s + b.quantity, 0);
      const totalUnitCount = uniqueSerials.length + bulkUnitCount;

      const deploymentNo =
        input.deploymentNo?.trim() ||
        (await generateNextDeploymentNo(tx, handoverDate));

      const isSignedOnSave = Boolean(input.handoverSignedBy?.trim());
      const targetUnitStatus = isSignedOnSave
        ? ComponentStatus.DEPLOYED
        : ComponentStatus.IN_TRANSIT_OUT;

      const isSchool = input.allocationType === AllocationType.SCHOOL;
      let targetLocationId: string;
      let resolvedRecipient: string | null = input.recipientName || null;
      let resolvedPhone: string | null = input.recipientPhone || null;
      let targetLabName = "";

      if (isSchool) {
        if (!input.funderId || !input.schoolId || !input.labLocationId) {
          throw new Error(
            "Sponsor, school, and lab are required for school deployments",
          );
        }

        const lab = await tx.location.findUnique({
          where: { id: input.labLocationId },
        });
        if (!lab || lab.type !== LocationType.SCHOOL_LAB) {
          throw new Error("Selected location is not a valid school lab");
        }
        if (lab.schoolId !== input.schoolId) {
          throw new Error("Selected lab does not belong to selected school");
        }
        if (totalUnitCount === 0) {
          throw new Error("Select at least one item or accessory to send");
        }

        targetLocationId = input.labLocationId;
        targetLabName = lab.name;
      } else {
        const externalLoc = await getSystemLocation(tx, "EXTERNAL-ALLOC");
        if (totalUnitCount < 1) {
          throw new Error("Select at least one unit to allocate");
        }

        const funder = input.funderId
          ? await tx.funder.findUnique({
              where: { id: input.funderId },
              select: { name: true, phone: true },
            })
          : null;

        resolvedRecipient =
          input.recipientName?.trim() || funder?.name || "External Recipient";
        resolvedPhone = input.recipientPhone?.trim() || funder?.phone || null;
        targetLocationId = externalLoc.id;
      }

      const deployment = await tx.deployment.create({
        data: {
          deploymentNo,
          allocationType: input.allocationType,
          funderId: input.funderId || null,
          schoolId: isSchool ? input.schoolId : null,
          labLocationId: targetLocationId,
          recipientName: resolvedRecipient,
          recipientPhone: resolvedPhone,
          handoverDate,
          warrantyMonths: input.warrantyMonths,
          stationCount: totalUnitCount,
          setCount: setCountValue,
          setUnitPrice: resolvedSetUnitPriceStr,
          serverSetCount: serverSetCountValue,
          serverSetUnitPrice: resolvedServerSetUnitPriceStr,
          discountAmount:
            requestedDiscountNum > 0 ? requestedDiscountNum.toFixed(2) : null,
          unitPrice: fallbackSaleCostStr,
          totalAmount:
            parsedUnitPrice !== null
              ? (parsedUnitPrice * Math.max(1, totalUnitCount)).toFixed(2)
              : null,
          notes: input.notes || null,
          handoverSignedBy: input.handoverSignedBy?.trim() || null,
          handoverSignature: input.handoverSignature?.trim() || null,
          handoverSignedAt: input.handoverSignedBy?.trim() ? new Date() : null,
          createdById,
        },
      });

      const customSerialRefBySn = new Map<string, string>();
      const customBulkQtyByRef = new Map<string, Map<string, number>>();
      const createdCustomPricing: Array<{
        setCount: number;
        setUnitPrice: number | null;
      }> = [];
      const customRefPrefix = isSchool
        ? "DEPLOYMENT_CUSTOM"
        : "ALLOCATION_CUSTOM";

      for (const cs of activeCustomSets) {
        const unitPriceStr = normalizeUnitPrice(cs.unitPrice);
        const createdCustom = await tx.deploymentCustomSegment.create({
          data: {
            deploymentId: deployment.id,
            segmentId: cs.segmentId,
            title: cs.title,
            setCount: cs.setCount,
            unitPrice: unitPriceStr,
          },
        });
        const customRef = `${customRefPrefix}:${createdCustom.id}`;
        for (const sn of cs.serialNumbers) {
          customSerialRefBySn.set(sn, customRef);
        }
        for (const b of cs.bulkItems) {
          const itemMap =
            customBulkQtyByRef.get(b.itemId) ?? new Map<string, number>();
          itemMap.set(customRef, (itemMap.get(customRef) ?? 0) + b.quantity);
          customBulkQtyByRef.set(b.itemId, itemMap);
        }
        createdCustomPricing.push({
          setCount: cs.setCount,
          setUnitPrice: unitPriceStr !== null ? Number(unitPriceStr) : null,
        });
      }

      const deployedTotals = await deploySelectedInventory(tx, {
        deploymentId: deployment.id,
        deploymentNo: deployment.deploymentNo,
        targetLocationId,
        targetUnitStatus,
        funderId: input.funderId || null,
        handoverDate,
        warrantyEnd,
        uniqueSerials,
        setSerialSet: hasMiniSet ? setSerialSet : undefined,
        serverSetSerialSet: hasServerSet ? serverSetSerialSet : undefined,
        customSerialRefBySn:
          customSerialRefBySn.size > 0 ? customSerialRefBySn : undefined,
        bulkItems: mergedBulkItems,
        setBulkQtyByItemId,
        serverSetBulkQtyByItemId,
        customBulkQtyByRef:
          customBulkQtyByRef.size > 0 ? customBulkQtyByRef : undefined,
        saleCostByItemId,
        fallbackSaleCostStr: isSetMode ? null : fallbackSaleCostStr,
        referenceType: isSchool ? "DEPLOYMENT" : "ALLOCATION",
        setReferenceType: isSchool ? "DEPLOYMENT_SET" : "ALLOCATION_SET",
        serverSetReferenceType: isSchool
          ? "DEPLOYMENT_SERVER_SET"
          : "ALLOCATION_SERVER_SET",
        movementNote: isSchool
          ? `Sent to ${targetLabName}`
          : `${input.allocationType} → ${resolvedRecipient}`,
        unitRemark: isSchool
          ? null
          : input.notes || `${input.allocationType} (${resolvedRecipient})`,
        clearReturnedAt: !isSchool,
        checkBulkAvailability: isSchool,
        createdById,
      });

      let finalTotalStr: string | null = null;
      let finalUnitPriceStr: string | null = fallbackSaleCostStr;
      let finalDiscountStr: string | null = null;

      if (isSetMode) {
        const totals = computeDeploymentTotals({
          setCount: setCountValue ?? 0,
          setUnitPrice: resolvedSetUnitPriceNum,
          serverSetCount: serverSetCountValue ?? 0,
          serverSetUnitPrice: resolvedServerSetUnitPriceNum,
          customSets: createdCustomPricing,
          extraSaleSubtotal: deployedTotals.totalSaleAmount ?? 0,
          discountAmount: requestedDiscountNum,
        });
        const hasSetPrice =
          (hasMiniSet && resolvedSetUnitPriceNum !== null) ||
          (hasServerSet && resolvedServerSetUnitPriceNum !== null) ||
          createdCustomPricing.some((c) => c.setUnitPrice !== null) ||
          deployedTotals.totalSaleAmount !== null;
        finalTotalStr = hasSetPrice ? totals.netTotal.toFixed(2) : null;
        finalDiscountStr =
          totals.appliedDiscount > 0 ? totals.appliedDiscount.toFixed(2) : null;
        finalUnitPriceStr =
          resolvedSetUnitPriceStr ?? resolvedServerSetUnitPriceStr;
      } else {
        const baseTotal =
          deployedTotals.totalSaleAmount !== null
            ? deployedTotals.totalSaleAmount
            : parsedUnitPrice !== null
              ? parsedUnitPrice * Math.max(1, totalUnitCount)
              : null;

        if (baseTotal !== null) {
          const totals = computeDeploymentTotals({
            setCount: 0,
            setUnitPrice: null,
            extraSaleSubtotal: baseTotal,
            discountAmount: requestedDiscountNum,
          });
          finalTotalStr = totals.netTotal.toFixed(2);
          finalDiscountStr =
            totals.appliedDiscount > 0
              ? totals.appliedDiscount.toFixed(2)
              : null;
          finalUnitPriceStr =
            deployedTotals.pricedUnitCount > 0
              ? (totals.netTotal / deployedTotals.pricedUnitCount).toFixed(2)
              : fallbackSaleCostStr;
        }
      }

      const finalDeployment =
        finalTotalStr !== null || finalDiscountStr !== null
          ? await tx.deployment.update({
              where: { id: deployment.id },
              data: {
                totalAmount: finalTotalStr,
                unitPrice: finalUnitPriceStr,
                discountAmount: finalDiscountStr,
              },
            })
          : deployment;

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: finalDeployment.id,
        action: "DEPLOYMENT_CREATED",
        summary: isSchool
          ? `Sent ${totalUnitCount} item(s) (${finalDeployment.deploymentNo}) to ${targetLabName}`
          : `Allocated ${finalDeployment.deploymentNo} (${input.allocationType}) to ${resolvedRecipient}`,
        afterData: {
          deploymentNo: finalDeployment.deploymentNo,
          allocationType: input.allocationType,
          pickMode: input.pickMode,
          setCount: setCountValue,
          setUnitPrice: resolvedSetUnitPriceStr,
          serverSetCount: serverSetCountValue,
          serverSetUnitPrice: resolvedServerSetUnitPriceStr,
          discountAmount: finalDiscountStr,
          totalAmount: finalTotalStr,
          recipient: resolvedRecipient,
          handoverSignedBy: input.handoverSignedBy || null,
          itemCount: totalUnitCount,
        },
        reason: input.notes || null,
        performedById: createdById,
      });

      return finalDeployment;
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

/** Confirms delivery at the school/recipient by recording teacher signature and setting units to DEPLOYED. */
export async function confirmDeploymentDelivery(
  input: z.infer<typeof confirmDeliverySchema>,
  performedById: string,
) {
  const signedBy = input.handoverSignedBy.trim();
  const signature = input.handoverSignature?.trim() || signedBy;
  const contactPhone = input.recipientPhone.trim();
  const proofImage = input.handoverProofImage.trim();

  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.deployment.findUnique({
        where: { id: input.deploymentId },
        include: {
          school: { select: { name: true } },
          components: { select: { id: true, status: true } },
        },
      });
      if (!existing) {
        throw new Error("Deployment not found");
      }
      if (existing.cancelledAt) {
        throw new Error("Cancelled deployments cannot be signed");
      }
      if (existing.returnedAt) {
        throw new Error("Returned deployments cannot be signed");
      }

      const transitIds = existing.components
        .filter((c) => c.status === ComponentStatus.IN_TRANSIT_OUT)
        .map((c) => c.id);

      if (transitIds.length > 0) {
        await tx.componentUnit.updateMany({
          where: { id: { in: transitIds } },
          data: { status: ComponentStatus.DEPLOYED },
        });
      }

      const signedAt = new Date();
      const updated = await tx.deployment.update({
        where: { id: existing.id },
        data: {
          handoverSignedBy: signedBy,
          handoverSignature: signature,
          handoverSignedAt: signedAt,
          ...(contactPhone ? { recipientPhone: contactPhone } : {}),
          ...(proofImage ? { handoverProofImage: proofImage } : {}),
        },
      });

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: existing.id,
        action: "DEPLOYMENT_SIGNED",
        summary: `Confirmed delivery & signed ${existing.deploymentNo} by ${signedBy}`,
        beforeData: {
          handoverSignedBy: existing.handoverSignedBy,
          recipientPhone: existing.recipientPhone,
          inTransitCount: transitIds.length,
        },
        afterData: {
          handoverSignedBy: signedBy,
          recipientPhone: updated.recipientPhone,
          status: "DEPLOYED",
          deployedConfirmedCount: transitIds.length,
          hasProofPhoto: Boolean(updated.handoverProofImage),
        },
        performedById,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

/** Restores serialized units and bulk balances for a returned or cancelled deployment. */
async function restoreDeploymentInventory(
  tx: AuditTx,
  params: {
    deployment: {
      id: string;
      deploymentNo: string;
      recipientName: string | null;
      components: Array<{
        id: string;
        itemId: string;
        locationId: string;
        status: ComponentStatus;
      }>;
    };
    eligibleStatuses: ComponentStatus[];
    clearDeploymentLink: boolean;
    referenceType: "CANCEL" | "RETURN";
    unitRemark: string;
    movementNote: string;
    performedById: string;
    now: Date;
  },
) {
  const hqStock = await getSystemLocation(tx, "STOCK");
  const eligibleUnits = params.deployment.components.filter((u) =>
    params.eligibleStatuses.includes(u.status),
  );

  const [unitDeployMovements, bulkDeployMovements] = await Promise.all([
    eligibleUnits.length > 0
      ? tx.stockMovement.findMany({
          where: {
            movementType: MovementType.DEPLOY_OUT,
            referenceId: params.deployment.deploymentNo,
            componentUnitId: { in: eligibleUnits.map((u) => u.id) },
          },
          select: {
            componentUnitId: true,
            fromLocationId: true,
            fromLocation: { select: { type: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    tx.stockMovement.findMany({
      where: {
        movementType: MovementType.DEPLOY_OUT,
        componentUnitId: null,
        referenceId: params.deployment.deploymentNo,
      },
      select: {
        itemId: true,
        fromLocationId: true,
        toLocationId: true,
        quantity: true,
      },
    }),
  ]);

  const sourceByUnitId = new Map<
    string,
    { locationId: string; isRefurbished: boolean }
  >();
  for (const m of unitDeployMovements) {
    if (!m.componentUnitId || !m.fromLocationId) continue;
    if (sourceByUnitId.has(m.componentUnitId)) continue;
    sourceByUnitId.set(m.componentUnitId, {
      locationId: m.fromLocationId,
      isRefurbished: m.fromLocation?.type === LocationType.REFURBISHED,
    });
  }

  const unitGroups = new Map<
    string,
    {
      restoreLocationId: string;
      restoreStatus: ComponentStatus;
      ids: string[];
    }
  >();
  const decreaseMap = new Map<string, number>();
  const increaseMap = new Map<string, number>();
  const itemIdsSet = new Set<string>();
  const locationIdsSet = new Set<string>();

  const addDelta = (
    target: Map<string, number>,
    itemId: string,
    locationId: string,
    qty: number,
  ) => {
    const key = `${itemId}::${locationId}`;
    target.set(key, (target.get(key) ?? 0) + qty);
    itemIdsSet.add(itemId);
    locationIdsSet.add(locationId);
  };

  const movementRows: Array<{
    itemId: string;
    componentUnitId?: string | null;
    fromLocationId?: string | null;
    toLocationId?: string | null;
    movementType: MovementType;
    quantity: number;
    referenceType: string;
    referenceId: string;
    note: string;
    performedById: string;
  }> = [];

  for (const unit of eligibleUnits) {
    const fromLocationId = unit.locationId;
    const source = sourceByUnitId.get(unit.id);
    const restoreLocationId =
      params.clearDeploymentLink && source?.isRefurbished
        ? source.locationId
        : hqStock.id;
    const restoreStatus =
      params.clearDeploymentLink && source?.isRefurbished
        ? ComponentStatus.REFURBISHED
        : ComponentStatus.IN_STOCK;

    const groupKey = `${restoreLocationId}::${restoreStatus}`;
    const group = unitGroups.get(groupKey) ?? {
      restoreLocationId,
      restoreStatus,
      ids: [],
    };
    group.ids.push(unit.id);
    unitGroups.set(groupKey, group);

    if (fromLocationId !== restoreLocationId) {
      addDelta(decreaseMap, unit.itemId, fromLocationId, 1);
      addDelta(increaseMap, unit.itemId, restoreLocationId, 1);
    }

    movementRows.push({
      itemId: unit.itemId,
      componentUnitId: unit.id,
      fromLocationId,
      toLocationId: restoreLocationId,
      movementType: MovementType.COLLECT_IN,
      quantity: 1,
      referenceType: params.referenceType,
      referenceId: params.deployment.deploymentNo,
      note: params.movementNote,
      performedById: params.performedById,
    });
  }

  for (const group of unitGroups.values()) {
    await tx.componentUnit.updateMany({
      where: { id: { in: group.ids } },
      data: {
        status: group.restoreStatus,
        locationId: group.restoreLocationId,
        stationId: null,
        ...(params.clearDeploymentLink
          ? {
              deploymentId: null,
              funderId: null,
              warrantyStart: null,
              warrantyEnd: null,
              returnedAt: null,
            }
          : { returnedAt: params.now }),
        remark: params.unitRemark,
      },
    });
  }

  let restoredBulkCount = 0;
  for (const bm of bulkDeployMovements) {
    if (bm.quantity <= 0) continue;
    const restoreLocationId = bm.fromLocationId ?? hqStock.id;

    if (bm.toLocationId && bm.toLocationId !== restoreLocationId) {
      addDelta(decreaseMap, bm.itemId, bm.toLocationId, bm.quantity);
    }
    addDelta(increaseMap, bm.itemId, restoreLocationId, bm.quantity);

    movementRows.push({
      itemId: bm.itemId,
      componentUnitId: null,
      fromLocationId: bm.toLocationId,
      toLocationId: restoreLocationId,
      movementType: MovementType.COLLECT_IN,
      quantity: bm.quantity,
      referenceType: params.referenceType,
      referenceId: params.deployment.deploymentNo,
      note: params.movementNote,
      performedById: params.performedById,
    });
    restoredBulkCount += bm.quantity;
  }

  if (itemIdsSet.size > 0 && locationIdsSet.size > 0) {
    const existingBalances = await tx.stockBalance.findMany({
      where: {
        itemId: { in: Array.from(itemIdsSet) },
        locationId: { in: Array.from(locationIdsSet) },
      },
      select: { itemId: true, locationId: true, quantity: true },
    });
    const balanceMap = new Map(
      existingBalances.map((b) => [`${b.itemId}::${b.locationId}`, b.quantity]),
    );
    const allKeys = new Set([...decreaseMap.keys(), ...increaseMap.keys()]);

    for (const key of allKeys) {
      const [itemId, locationId] = key.split("::");
      const currentQty = balanceMap.get(key) ?? 0;
      const dec = decreaseMap.get(key) ?? 0;
      const inc = increaseMap.get(key) ?? 0;
      const nextQty = Math.max(0, currentQty - dec) + inc;

      if (nextQty === currentQty && balanceMap.has(key)) continue;

      await tx.stockBalance.upsert({
        where: { itemId_locationId: { itemId, locationId } },
        update: { quantity: nextQty },
        create: { itemId, locationId, quantity: nextQty },
      });
    }
  }

  if (movementRows.length > 0) {
    await tx.stockMovement.createMany({ data: movementRows });
  }

  return { restoredUnitCount: eligibleUnits.length, restoredBulkCount };
}

/** Cancels an unsigned deployment and returns all serialized and bulk items back to stock. */
export async function cancelDeployment(
  input: z.infer<typeof cancelDeploymentSchema>,
  performedById: string,
) {
  const reason = input.reason?.trim() || null;

  return prisma.$transaction(
    async (tx) => {
      const deployment = await tx.deployment.findUnique({
        where: { id: input.deploymentId },
        include: { components: true },
      });
      if (!deployment) throw new Error("Deployment not found");
      if (deployment.cancelledAt) {
        throw new Error("Deployment is already cancelled");
      }
      if (deployment.returnedAt) {
        throw new Error("Returned deployments cannot be cancelled");
      }
      if (deployment.handoverSignedBy || deployment.handoverSignedAt) {
        throw new Error(
          "Signed deliveries cannot be cancelled; mark as returned instead",
        );
      }

      const now = new Date();
      const restored = await restoreDeploymentInventory(tx, {
        deployment,
        eligibleStatuses: [
          ComponentStatus.IN_TRANSIT_OUT,
          ComponentStatus.DEPLOYED,
        ],
        clearDeploymentLink: true,
        referenceType: "CANCEL",
        unitRemark: reason
          ? `Cancelled (${deployment.deploymentNo}): ${reason}`
          : `Cancelled ${deployment.deploymentNo}`,
        movementNote: reason
          ? `Cancelled ${deployment.deploymentNo}: ${reason}`
          : `Cancelled ${deployment.deploymentNo}`,
        performedById,
        now,
      });

      const updated = await tx.deployment.update({
        where: { id: deployment.id },
        data: {
          cancelledAt: now,
          cancelReason: reason,
        },
      });

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: deployment.id,
        action: "DEPLOYMENT_CANCELLED",
        summary: `Cancelled ${deployment.deploymentNo} and returned ${restored.restoredUnitCount + restored.restoredBulkCount} item(s) to stock`,
        beforeData: {
          cancelledAt: null,
          unitsCount: deployment.components.length,
        },
        afterData: {
          cancelledAt: now.toISOString(),
          cancelReason: reason,
          restoredUnitCount: restored.restoredUnitCount,
          restoredBulkCount: restored.restoredBulkCount,
        },
        reason,
        performedById,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function markDeploymentReturned(
  deploymentId: string,
  performedById: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const deployment = await tx.deployment.findUnique({
        where: { id: deploymentId },
        include: { components: true },
      });
      if (!deployment) throw new Error("Allocation not found");
      if (deployment.cancelledAt) {
        throw new Error("Cancelled deployments cannot be marked as returned");
      }
      if (deployment.returnedAt) throw new Error("Already marked as returned");

      const now = new Date();
      const restored = await restoreDeploymentInventory(tx, {
        deployment,
        eligibleStatuses: [ComponentStatus.DEPLOYED],
        clearDeploymentLink: false,
        referenceType: "RETURN",
        unitRemark: `Returned from ${deployment.deploymentNo}`,
        movementNote: `Returned from ${deployment.recipientName ?? deployment.deploymentNo}`,
        performedById,
        now,
      });

      const updated = await tx.deployment.update({
        where: { id: deploymentId },
        data: { returnedAt: now },
      });

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: deployment.id,
        action: "DEPLOYMENT_RETURNED",
        summary: `Returned ${deployment.deploymentNo} items to stock`,
        beforeData: { returnedAt: null },
        afterData: {
          returnedAt: now.toISOString(),
          restoredUnitCount: restored.restoredUnitCount,
          restoredBulkCount: restored.restoredBulkCount,
        },
        performedById,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function listDeployments(dateFilter?: { gte?: Date; lte?: Date }) {
  return queryDeploymentRows(dateFilter ? { handoverDate: dateFilter } : undefined, 150);
}

export async function getDeploymentDeliveryNoteData(
  deploymentId: string,
): Promise<DeliveryNoteData | null> {
  const rows = await queryDeploymentRows({ id: deploymentId }, 1);
  if (!rows[0]) return null;
  return buildDeliveryNoteDataFromDeployment(rows[0]);
}

async function queryDeploymentRows(
  where?: Prisma.DeploymentWhereInput,
  take = 150,
) {
  const rows = await prisma.deployment.findMany({
    where,
    include: {
      funder: { select: { id: true, name: true, phone: true } },
      school: {
        select: {
          id: true,
          name: true,
          province: true,
          address: true,
          focalPerson: true,
          phone: true,
        },
      },
      labLocation: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      customSegments: {
        select: {
          id: true,
          segmentId: true,
          title: true,
          setCount: true,
          unitPrice: true,
        },
        orderBy: { id: "asc" },
      },
      components: {
        select: {
          id: true,
          serialNumber: true,
          status: true,
          returnedAt: true,
          cpu: true,
          ram: true,
          storage: true,
          item: {
            select: {
              id: true,
              name: true,
              category: true,
              model: true,
              cpu: true,
              ram: true,
              storage: true,
              specs: true,
            },
          },
        },
      },
      _count: { select: { stations: true, components: true } },
    },
    orderBy: [{ createdAt: "desc" }, { handoverDate: "desc" }],
    take,
  });

  const deploymentNos = rows.map((d) => d.deploymentNo);
  const setDepNos = rows
    .filter(
      (d) =>
        !d.cancelledAt &&
        ((d.setCount && d.setCount > 0) ||
          (d.serverSetCount && d.serverSetCount > 0) ||
          d.customSegments.length > 0),
    )
    .map((d) => d.deploymentNo);
  const [bulkMoves, unitSetMoves] = await Promise.all([
    deploymentNos.length > 0
      ? prisma.stockMovement.findMany({
          where: {
            movementType: MovementType.DEPLOY_OUT,
            componentUnitId: null,
            referenceId: { in: deploymentNos },
          },
          select: {
            referenceId: true,
            referenceType: true,
            quantity: true,
            item: {
              select: {
                id: true,
                name: true,
                category: true,
                model: true,
                specs: true,
                storage: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    setDepNos.length > 0
      ? prisma.stockMovement.findMany({
          where: {
            movementType: MovementType.DEPLOY_OUT,
            componentUnitId: { not: null },
            referenceId: { in: setDepNos },
            OR: [
              {
                referenceType: {
                  in: [
                    "DEPLOYMENT_SET",
                    "ALLOCATION_SET",
                    "DEPLOYMENT_SERVER_SET",
                    "ALLOCATION_SERVER_SET",
                  ],
                },
              },
              { referenceType: { startsWith: "DEPLOYMENT_CUSTOM:" } },
              { referenceType: { startsWith: "ALLOCATION_CUSTOM:" } },
            ],
          },
          select: {
            referenceId: true,
            referenceType: true,
            componentUnitId: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const bulkByDepNo = new Map<string, typeof bulkMoves>();
  for (const m of bulkMoves) {
    if (!m.referenceId) continue;
    const list = bulkByDepNo.get(m.referenceId) ?? [];
    list.push(m);
    bulkByDepNo.set(m.referenceId, list);
  }

  const unitMiniSetIdsByDepNo = new Map<string, Set<string>>();
  const unitServerSetIdsByDepNo = new Map<string, Set<string>>();
  const unitCustomSetIdByDepNoUnit = new Map<string, Map<string, string>>();
  for (const m of unitSetMoves) {
    if (!m.referenceId || !m.componentUnitId) continue;
    const customRowId = parseCustomSetRefId(m.referenceType);
    if (customRowId) {
      const unitMap =
        unitCustomSetIdByDepNoUnit.get(m.referenceId) ??
        new Map<string, string>();
      unitMap.set(m.componentUnitId, customRowId);
      unitCustomSetIdByDepNoUnit.set(m.referenceId, unitMap);
      continue;
    }
    const targetMap = m.referenceType?.endsWith("_SERVER_SET")
      ? unitServerSetIdsByDepNo
      : unitMiniSetIdsByDepNo;
    const set = targetMap.get(m.referenceId) ?? new Set<string>();
    set.add(m.componentUnitId);
    targetMap.set(m.referenceId, set);
  }

  return rows.map((d) => {
    const activeUnitsOut = d.cancelledAt
      ? 0
      : d.components.length > 0
        ? d.components.filter(
            (c) =>
              c.status === ComponentStatus.DEPLOYED ||
              c.status === ComponentStatus.IN_TRANSIT_OUT,
          ).length
        : d.returnedAt
          ? 0
          : d.stationCount;
    const inTransitCount = d.components.filter(
      (c) => c.status === ComponentStatus.IN_TRANSIT_OUT,
    ).length;
    const scrappedUnits = d.components.filter(
      (c) => c.status === ComponentStatus.SCRAPPED_RMA,
    ).length;

    type NoteEntry = {
      name: string;
      category: string;
      qty: number;
      specsSet: Set<string>;
      serials: string[];
    };
    const setNoteMap = new Map<string, NoteEntry>();
    const serverSetNoteMap = new Map<string, NoteEntry>();
    const customSetNoteMaps = new Map<string, Map<string, NoteEntry>>();
    const extraNoteMap = new Map<string, NoteEntry>();

    const appendUnit = (
      target: Map<string, NoteEntry>,
      c: (typeof d.components)[number],
    ) => {
      const entry = target.get(c.item.id) ?? {
        name: c.item.name,
        category: c.item.category,
        qty: 0,
        specsSet: new Set<string>(),
        serials: [],
      };
      entry.qty += 1;
      entry.serials.push(c.serialNumber);
      const modelSpec = formatModelSpec(c.item.model);
      if (modelSpec) entry.specsSet.add(modelSpec);
      const cpu = c.cpu ?? c.item.cpu;
      const ram = c.ram ?? c.item.ram;
      const storage = c.storage ?? c.item.storage;
      if (cpu) entry.specsSet.add(`CPU: ${cpu}`);
      if (ram) entry.specsSet.add(`RAM: ${ram}`);
      if (storage) entry.specsSet.add(`Storage: ${storage}`);
      if (c.item.specs) entry.specsSet.add(c.item.specs);
      target.set(c.item.id, entry);
    };

    const appendBulk = (
      target: Map<string, NoteEntry>,
      bm: (typeof bulkMoves)[number],
      qty: number,
    ) => {
      if (qty <= 0) return;
      const entry = target.get(bm.item.id) ?? {
        name: bm.item.name,
        category: bm.item.category,
        qty: 0,
        specsSet: new Set<string>(),
        serials: [],
      };
      entry.qty += qty;
      const modelSpec = formatModelSpec(bm.item.model);
      if (modelSpec) entry.specsSet.add(modelSpec);
      if (bm.item.storage) entry.specsSet.add(bm.item.storage);
      if (bm.item.specs) entry.specsSet.add(bm.item.specs);
      target.set(bm.item.id, entry);
    };

    if (!d.cancelledAt) {
      const depBulkMoves = bulkByDepNo.get(d.deploymentNo) ?? [];
      const depMiniSetUnitIds = unitMiniSetIdsByDepNo.get(d.deploymentNo);
      const depServerSetUnitIds = unitServerSetIdsByDepNo.get(d.deploymentNo);
      const depCustomUnitMap = unitCustomSetIdByDepNoUnit.get(d.deploymentNo);
      const hasTaggedSet =
        Boolean(depMiniSetUnitIds && depMiniSetUnitIds.size > 0) ||
        Boolean(depServerSetUnitIds && depServerSetUnitIds.size > 0) ||
        Boolean(depCustomUnitMap && depCustomUnitMap.size > 0) ||
        depBulkMoves.some(
          (bm) =>
            Boolean(parseCustomSetRefId(bm.referenceType)) ||
            bm.referenceType?.endsWith("_SERVER_SET") ||
            bm.referenceType?.endsWith("_SET"),
        );

      if (
        ((d.setCount && d.setCount > 0) ||
          (d.serverSetCount && d.serverSetCount > 0) ||
          d.customSegments.length > 0) &&
        hasTaggedSet
      ) {
        for (const c of d.components) {
          const customId = depCustomUnitMap?.get(c.id);
          let targetMap = extraNoteMap;
          if (customId) {
            targetMap =
              customSetNoteMaps.get(customId) ?? new Map<string, NoteEntry>();
            customSetNoteMaps.set(customId, targetMap);
          } else if (depServerSetUnitIds?.has(c.id)) {
            targetMap = serverSetNoteMap;
          } else if (depMiniSetUnitIds?.has(c.id)) {
            targetMap = setNoteMap;
          }
          appendUnit(targetMap, c);
        }
        for (const bm of depBulkMoves) {
          const customId = parseCustomSetRefId(bm.referenceType);
          let targetMap = extraNoteMap;
          if (customId) {
            targetMap =
              customSetNoteMaps.get(customId) ?? new Map<string, NoteEntry>();
            customSetNoteMaps.set(customId, targetMap);
          } else if (bm.referenceType?.endsWith("_SERVER_SET")) {
            targetMap = serverSetNoteMap;
          } else if (bm.referenceType?.endsWith("_SET")) {
            targetMap = setNoteMap;
          }
          appendBulk(targetMap, bm, bm.quantity);
        }
      } else if (d.setCount && d.setCount > 0) {
        const remainingByCat = new Map<string, number>([
          ["MINI_PC", d.setCount],
          ["MONITOR", d.setCount],
          ["KEYBOARD", d.setCount],
          ["MOUSE_PAD", d.setCount],
        ]);
        for (const c of d.components) {
          const rem = remainingByCat.get(c.item.category) ?? 0;
          if (rem > 0) {
            appendUnit(setNoteMap, c);
            remainingByCat.set(c.item.category, rem - 1);
          } else {
            appendUnit(extraNoteMap, c);
          }
        }
        for (const bm of depBulkMoves) {
          const rem = remainingByCat.get(bm.item.category) ?? 0;
          const toSet = Math.min(rem, bm.quantity);
          if (toSet > 0) {
            appendBulk(setNoteMap, bm, toSet);
            remainingByCat.set(bm.item.category, rem - toSet);
          }
          if (bm.quantity - toSet > 0) {
            appendBulk(extraNoteMap, bm, bm.quantity - toSet);
          }
        }
      } else {
        for (const c of d.components) {
          appendUnit(extraNoteMap, c);
        }
        for (const bm of depBulkMoves) {
          appendBulk(extraNoteMap, bm, bm.quantity);
        }
      }
    }

    const deliveryItems = buildDeliveryNoteItems({
      setCount: d.setCount,
      setComponents: Array.from(setNoteMap.values()).map((row) => ({
        name: row.name,
        category: row.category,
        remarkLines: Array.from(row.specsSet),
      })),
      serverSetCount: d.serverSetCount,
      serverSetComponents: Array.from(serverSetNoteMap.values()).map((row) => ({
        name: row.name,
        category: row.category,
        remarkLines: Array.from(row.specsSet),
      })),
      customSets: d.customSegments.map((cs) => ({
        title: cs.title,
        setCount: cs.setCount,
        components: Array.from(
          customSetNoteMaps.get(cs.id)?.values() ?? [],
        ).map((row) => ({
          name: row.name,
          category: row.category,
          remarkLines: Array.from(row.specsSet),
        })),
      })),
      extraItems: Array.from(extraNoteMap.values()).map((row) => ({
        name: row.name,
        qty: row.qty,
        remarkLines: Array.from(row.specsSet),
      })),
    });

    return {
      ...d,
      setUnitPrice: d.setUnitPrice ? d.setUnitPrice.toString() : null,
      serverSetUnitPrice: d.serverSetUnitPrice
        ? d.serverSetUnitPrice.toString()
        : null,
      customSegments: d.customSegments.map((cs) => ({
        ...cs,
        unitPrice: cs.unitPrice ? cs.unitPrice.toString() : null,
      })),
      discountAmount: d.discountAmount ? d.discountAmount.toString() : null,
      unitPrice: d.unitPrice ? d.unitPrice.toString() : null,
      totalAmount: d.totalAmount ? d.totalAmount.toString() : null,
      activeUnitsOut,
      inTransitCount,
      scrappedUnits,
      deliveryItems,
    };
  });
}

export async function getNewDeploymentFormData() {
  const [
    funders,
    schools,
    availableComponents,
    bulkItems,
    customSegments,
    lookups,
    catalogItems,
    stockLocations,
    existingSerialRows,
  ] = await Promise.all([
    prisma.funder.findMany({
      select: { id: true, name: true, organization: true },
      orderBy: { name: "asc" },
    }),
    prisma.school.findMany({
      include: {
        locations: {
          where: { type: LocationType.SCHOOL_LAB },
          select: {
            id: true,
            name: true,
            _count: {
              select: {
                components: {
                  where: { status: { not: ComponentStatus.SCRAPPED_RMA } },
                },
              },
            },
            balances: {
              where: {
                quantity: { gt: 0 },
                item: { trackingMode: TrackingMode.BULK },
              },
              select: { quantity: true },
            },
          },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.componentUnit.findMany({
      where: {
        status: {
          in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED],
        },
      },
      select: {
        id: true,
        serialNumber: true,
        status: true,
        purchasePrice: true,
        cpu: true,
        ram: true,
        storage: true,
        location: { select: { name: true } },
        item: {
          select: {
            id: true,
            name: true,
            model: true,
            category: true,
            categoryLabel: true,
            unitPrice: true,
            saleCost: true,
            cpu: true,
            ram: true,
            storage: true,
            specs: true,
          },
        },
      },
      orderBy: { serialNumber: "asc" },
      take: 1000,
    }),
    prisma.itemCatalog.findMany({
      where: { trackingMode: TrackingMode.BULK },
      include: {
        balances: {
          where: {
            quantity: { gt: 0 },
            location: {
              type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] },
            },
          },
          select: { quantity: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    listDeploymentSegments(true),
    prisma.catalogLookup.findMany({
      where: { kind: { in: [LookupKind.CATEGORY, LookupKind.BRAND] } },
      select: { kind: true, code: true, label: true },
      orderBy: { label: "asc" },
    }),
    prisma.itemCatalog.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        categoryLabel: true,
        brand: true,
        trackingMode: true,
        uom: true,
        minStockLevel: true,
        unitCost: true,
        unitPrice: true,
        saleCost: true,
        model: true,
        cpu: true,
        ram: true,
        storage: true,
        os: true,
        specs: true,
        serialPrefix: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.location.findMany({
      where: {
        type: {
          in: [
            LocationType.HQ_STOCK,
            LocationType.STAGING,
            LocationType.REFURBISHED,
          ],
        },
      },
      select: { id: true, code: true, name: true },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    }),
    prisma.componentUnit.findMany({
      select: { serialNumber: true },
    }),
  ]);

  const categories = lookups
    .filter((l) => l.kind === LookupKind.CATEGORY)
    .map(({ code, label }) => ({ code, label }));
  const brands = lookups
    .filter((l) => l.kind === LookupKind.BRAND)
    .map(({ code, label }) => ({ code, label }));

  return {
    funders,
    schools: schools.map((s) => ({
      id: s.id,
      name: s.name,
      province: s.province,
      address: s.address,
      focalPerson: s.focalPerson,
      phone: s.phone,
      locations: s.locations.map((loc) => ({
        id: loc.id,
        name: loc.name,
        itemCount:
          loc._count.components +
          loc.balances.reduce((sum, b) => sum + b.quantity, 0),
      })),
    })),
    availableComponents: availableComponents.map(({ purchasePrice, ...c }) => ({
      ...c,
      locationName: c.location.name,
      item: {
        ...c.item,
        unitPrice: purchasePrice
          ? purchasePrice.toString()
          : c.item.unitPrice
            ? c.item.unitPrice.toString()
            : null,
        saleCost: c.item.saleCost ? c.item.saleCost.toString() : null,
        cpu: c.cpu ?? c.item.cpu ?? null,
        ram: c.ram ?? c.item.ram ?? null,
        storage: c.storage ?? c.item.storage ?? null,
      },
    })),
    bulkItems: bulkItems.map((i) => ({
      id: i.id,
      name: i.name,
      model: i.model,
      category: i.category,
      categoryLabel: i.categoryLabel,
      uom: i.uom,
      unitPrice: i.unitPrice ? i.unitPrice.toString() : null,
      saleCost: i.saleCost ? i.saleCost.toString() : null,
      specs: i.specs,
      storage: i.storage,
      hqQuantity: i.balances.reduce((sum, b) => sum + b.quantity, 0),
    })),
    customSegments,
    categories,
    brands,
    catalogItems: catalogItems.map((i) => ({
      ...i,
      unitCost: i.unitCost ? i.unitCost.toString() : null,
      unitPrice: i.unitPrice ? i.unitPrice.toString() : null,
      saleCost: i.saleCost ? i.saleCost.toString() : null,
    })),
    stockLocations,
    existingSerials: existingSerialRows.map((u) => u.serialNumber),
  };
}
