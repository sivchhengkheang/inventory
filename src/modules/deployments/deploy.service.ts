import {
  AllocationType,
  ComponentStatus,
  LocationType,
  MovementType,
  TrackingMode,
} from "@/generated/prisma/client";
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
import type {
  confirmDeliverySchema,
  createDeploymentSchema,
} from "@/modules/deployments/deployments.schema";
import type { z } from "zod";

/** Deploys serialized units + bulk accessories cleanly and tracks per-product Sale Costs. */
async function deploySelectedInventory(
  tx: AuditTx,
  params: {
    deploymentId: string;
    deploymentNo: string;
    targetLocationId: string;
    targetUnitStatus: ComponentStatus;
    founderId: string | null;
    handoverDate: Date;
    warrantyEnd: Date;
    uniqueSerials: string[];
    bulkItems: Array<{ itemId: string; quantity: number }>;
    saleCostByItemId: Map<string, string | null>;
    fallbackSaleCostStr: string | null;
    referenceType: string;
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

      const explicitCost = params.saleCostByItemId.has(unit.item.id)
        ? params.saleCostByItemId.get(unit.item.id)!
        : undefined;
      const resolvedUnitSaleCost =
        explicitCost !== undefined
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
          founderId: params.founderId,
          deploymentId: params.deploymentId,
          warrantyStart: params.handoverDate,
          warrantyEnd: params.warrantyEnd,
          ...(params.clearReturnedAt ? { returnedAt: null } : {}),
          ...(params.unitRemark !== null ? { remark: params.unitRemark } : {}),
          saleCost: resolvedUnitSaleCost,
        },
      });

      if (explicitCost !== undefined || params.fallbackSaleCostStr !== null) {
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
        referenceType: params.referenceType,
        referenceId: params.deploymentNo,
        note: params.movementNote,
        performedById: params.createdById,
      });
    }
  }

  if (params.bulkItems.length > 0) {
    const hqStock = await getSystemLocation(tx, "HQ-STOCK");
    for (const bulk of params.bulkItems) {
      const item = await tx.itemCatalog.findUnique({
        where: { id: bulk.itemId },
      });
      if (!item || item.trackingMode !== TrackingMode.BULK) {
        throw new Error("Invalid bulk item in deployment");
      }

      const explicitCost = params.saleCostByItemId.has(item.id)
        ? params.saleCostByItemId.get(item.id)!
        : undefined;
      const resolvedBulkSaleCost =
        explicitCost !== undefined
          ? explicitCost
          : (params.fallbackSaleCostStr ?? item.saleCost?.toString() ?? null);

      if (resolvedBulkSaleCost !== null) {
        totalSaleSum += Number(resolvedBulkSaleCost) * bulk.quantity;
        pricedUnitCount += bulk.quantity;
      }

      if (explicitCost !== undefined || params.fallbackSaleCostStr !== null) {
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
            `Not enough HQ stock for ${item.name} (in stock: ${totalAvailable}, requested: ${bulk.quantity})`,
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

      await recordMovement(tx, {
        itemId: item.id,
        fromLocationId: primarySourceLocationId,
        toLocationId: params.targetLocationId,
        movementType: MovementType.DEPLOY_OUT,
        quantity: bulk.quantity,
        referenceType: params.referenceType,
        referenceId: params.deploymentNo,
        note: params.movementNote,
        performedById: params.createdById,
      });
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

      const uniqueSerials = Array.from(
        new Set([
          ...input.miniPcSerials,
          ...input.monitorSerials,
          ...input.extraSerials,
        ]),
      );
      const bulkUnitCount = input.bulkItems.reduce((s, b) => s + b.quantity, 0);
      const totalUnitCount = uniqueSerials.length + bulkUnitCount;

      const prefix =
        input.allocationType === AllocationType.SCHOOL
          ? "DEP"
          : input.allocationType.slice(0, 3).toUpperCase();
      const deploymentNo =
        input.deploymentNo?.trim() ||
        `${prefix}-${handoverDate.toISOString().slice(0, 10).replaceAll("-", "")}-${Math.random()
          .toString(36)
          .slice(2, 6)
          .toUpperCase()}`;

      const isSignedOnSave = Boolean(input.handoverSignedBy?.trim());
      const targetUnitStatus = isSignedOnSave
        ? ComponentStatus.DEPLOYED
        : ComponentStatus.IN_TRANSIT_OUT;

      const isSchool = input.allocationType === AllocationType.SCHOOL;

      if (isSchool) {
        if (!input.founderId || !input.schoolId || !input.labLocationId) {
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

        const deployment = await tx.deployment.create({
          data: {
            deploymentNo,
            allocationType: input.allocationType,
            founderId: input.founderId,
            schoolId: input.schoolId,
            labLocationId: input.labLocationId,
            recipientName: input.recipientName || null,
            recipientPhone: input.recipientPhone || null,
            handoverDate,
            warrantyMonths: input.warrantyMonths,
            stationCount: totalUnitCount,
            unitPrice: fallbackSaleCostStr,
            totalAmount:
              parsedUnitPrice !== null
                ? (parsedUnitPrice * Math.max(1, totalUnitCount)).toFixed(2)
                : null,
            notes: input.notes || null,
            handoverSignedBy: input.handoverSignedBy?.trim() || null,
            handoverSignature: input.handoverSignature?.trim() || null,
            handoverSignedAt: input.handoverSignedBy?.trim()
              ? new Date()
              : null,
            createdById,
          },
        });

        const deployedTotals = await deploySelectedInventory(tx, {
          deploymentId: deployment.id,
          deploymentNo: deployment.deploymentNo,
          targetLocationId: input.labLocationId,
          targetUnitStatus,
          founderId: input.founderId,
          handoverDate,
          warrantyEnd,
          uniqueSerials,
          bulkItems: input.bulkItems,
          saleCostByItemId,
          fallbackSaleCostStr,
          referenceType: "DEPLOYMENT",
          movementNote: `Sent to ${lab.name}`,
          unitRemark: null,
          checkBulkAvailability: true,
          createdById,
        });

        const finalDeployment =
          deployedTotals.totalSaleAmount !== null
            ? await tx.deployment.update({
                where: { id: deployment.id },
                data: {
                  totalAmount: deployedTotals.totalSaleAmount.toFixed(2),
                  unitPrice:
                    deployedTotals.pricedUnitCount > 0
                      ? (
                          deployedTotals.totalSaleAmount /
                          deployedTotals.pricedUnitCount
                        ).toFixed(2)
                      : fallbackSaleCostStr,
                },
              })
            : deployment;

        await recordAuditLog(tx, {
          entityType: "Deployment",
          entityId: finalDeployment.id,
          action: "DEPLOYMENT_CREATED",
          summary: `Sent ${totalUnitCount} item(s) (${finalDeployment.deploymentNo}) to ${lab.name}`,
          afterData: {
            deploymentNo: finalDeployment.deploymentNo,
            allocationType: input.allocationType,
            handoverSignedBy: input.handoverSignedBy || null,
            itemCount: totalUnitCount,
          },
          reason: input.notes || null,
          performedById: createdById,
        });

        return finalDeployment;
      }

      // Non-school allocations: Partner, Customer, Donate, Team, Testing
      const externalLoc = await getSystemLocation(tx, "EXTERNAL-ALLOC");
      if (totalUnitCount < 1) {
        throw new Error("Select at least one unit to allocate");
      }

      const founder = input.founderId
        ? await tx.founder.findUnique({
            where: { id: input.founderId },
            select: { name: true, phone: true },
          })
        : null;

      const resolvedRecipient =
        input.recipientName?.trim() || founder?.name || "External Recipient";
      const resolvedPhone =
        input.recipientPhone?.trim() || founder?.phone || null;

      const deployment = await tx.deployment.create({
        data: {
          deploymentNo,
          allocationType: input.allocationType,
          founderId: input.founderId || null,
          schoolId: null,
          labLocationId: externalLoc.id,
          recipientName: resolvedRecipient,
          recipientPhone: resolvedPhone,
          handoverDate,
          warrantyMonths: input.warrantyMonths,
          stationCount: totalUnitCount,
          unitPrice: fallbackSaleCostStr,
          totalAmount:
            parsedUnitPrice !== null
              ? (parsedUnitPrice * totalUnitCount).toFixed(2)
              : null,
          notes: input.notes || null,
          handoverSignedBy: input.handoverSignedBy?.trim() || null,
          handoverSignature: input.handoverSignature?.trim() || null,
          handoverSignedAt: input.handoverSignedBy?.trim() ? new Date() : null,
          createdById,
        },
      });

      const deployedTotals = await deploySelectedInventory(tx, {
        deploymentId: deployment.id,
        deploymentNo: deployment.deploymentNo,
        targetLocationId: externalLoc.id,
        targetUnitStatus,
        founderId: input.founderId || null,
        handoverDate,
        warrantyEnd,
        uniqueSerials,
        bulkItems: input.bulkItems,
        saleCostByItemId,
        fallbackSaleCostStr,
        referenceType: "ALLOCATION",
        movementNote: `${input.allocationType} → ${resolvedRecipient}`,
        unitRemark:
          input.notes || `${input.allocationType} (${resolvedRecipient})`,
        clearReturnedAt: true,
        checkBulkAvailability: false,
        createdById,
      });

      const finalDeployment =
        deployedTotals.totalSaleAmount !== null
          ? await tx.deployment.update({
              where: { id: deployment.id },
              data: {
                totalAmount: deployedTotals.totalSaleAmount.toFixed(2),
                unitPrice:
                  deployedTotals.pricedUnitCount > 0
                    ? (
                        deployedTotals.totalSaleAmount /
                        deployedTotals.pricedUnitCount
                      ).toFixed(2)
                    : fallbackSaleCostStr,
              },
            })
          : deployment;

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: finalDeployment.id,
        action: "DEPLOYMENT_CREATED",
        summary: `Allocated ${finalDeployment.deploymentNo} (${input.allocationType}) to ${resolvedRecipient}`,
        afterData: {
          deploymentNo: finalDeployment.deploymentNo,
          allocationType: input.allocationType,
          recipient: resolvedRecipient,
          units: totalUnitCount,
          handoverSignedBy: input.handoverSignedBy || null,
        },
        reason: input.notes || null,
        performedById: createdById,
      });

      return finalDeployment;
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

/** Confirms delivery at the school/recipient by recording teacher signature and setting units to DEPLOYED. */
export async function confirmDeploymentDelivery(
  input: z.infer<typeof confirmDeliverySchema>,
  performedById: string,
) {
  const signedBy = input.handoverSignedBy.trim();
  const signature = input.handoverSignature?.trim() || signedBy;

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
        },
      });

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: existing.id,
        action: "DEPLOYMENT_SIGNED",
        summary: `Confirmed delivery & signed ${existing.deploymentNo} by ${signedBy}`,
        beforeData: {
          handoverSignedBy: existing.handoverSignedBy,
          inTransitCount: transitIds.length,
        },
        afterData: {
          handoverSignedBy: signedBy,
          status: "DEPLOYED",
          deployedConfirmedCount: transitIds.length,
        },
        performedById,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

export async function markDeploymentReturned(
  deploymentId: string,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const deployment = await tx.deployment.findUnique({
      where: { id: deploymentId },
      include: { components: true },
    });
    if (!deployment) throw new Error("Allocation not found");
    if (deployment.returnedAt) throw new Error("Already marked as returned");

    const hqStock = await getSystemLocation(tx, "HQ-STOCK");
    const now = new Date();

    for (const unit of deployment.components) {
      if (unit.status !== ComponentStatus.DEPLOYED) continue;
      const fromLocationId = unit.locationId;

      await tx.componentUnit.update({
        where: { id: unit.id },
        data: {
          status: ComponentStatus.IN_STOCK,
          locationId: hqStock.id,
          stationId: null,
          returnedAt: now,
          remark: `Returned from ${deployment.deploymentNo}`,
        },
      });

      if (fromLocationId !== hqStock.id) {
        const fromBal = await tx.stockBalance.findUnique({
          where: {
            itemId_locationId: {
              itemId: unit.itemId,
              locationId: fromLocationId,
            },
          },
        });
        if (fromBal && fromBal.quantity > 0) {
          await applyStockDelta(tx, {
            itemId: unit.itemId,
            locationId: fromLocationId,
            delta: -1,
          });
        }
        await applyStockDelta(tx, {
          itemId: unit.itemId,
          locationId: hqStock.id,
          delta: 1,
        });
      }

      await recordMovement(tx, {
        itemId: unit.itemId,
        componentUnitId: unit.id,
        fromLocationId,
        toLocationId: hqStock.id,
        movementType: MovementType.COLLECT_IN,
        quantity: 1,
        referenceType: "RETURN",
        referenceId: deployment.deploymentNo,
        note: `Returned from ${deployment.recipientName ?? deployment.deploymentNo}`,
        performedById,
      });
    }

    const updated = await tx.deployment.update({
      where: { id: deploymentId },
      data: { returnedAt: now },
    });

    await recordAuditLog(tx, {
      entityType: "Deployment",
      entityId: deployment.id,
      action: "DEPLOYMENT_RETURNED",
      summary: `Returned ${deployment.deploymentNo} items to HQ stock`,
      beforeData: { returnedAt: null },
      afterData: { returnedAt: now.toISOString() },
      performedById,
    });

    return updated;
  });
}

export async function listDeployments(dateFilter?: { gte?: Date; lte?: Date }) {
  const rows = await prisma.deployment.findMany({
    where: dateFilter ? { handoverDate: dateFilter } : undefined,
    include: {
      founder: { select: { id: true, name: true, phone: true } },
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
              sku: true,
              name: true,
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
    orderBy: { handoverDate: "desc" },
    take: 150,
  });

  const deploymentNos = rows.map((d) => d.deploymentNo);
  const bulkMoves =
    deploymentNos.length > 0
      ? await prisma.stockMovement.findMany({
          where: {
            movementType: MovementType.DEPLOY_OUT,
            componentUnitId: null,
            referenceId: { in: deploymentNos },
          },
          select: {
            referenceId: true,
            quantity: true,
            item: {
              select: {
                id: true,
                name: true,
                model: true,
                specs: true,
                storage: true,
              },
            },
          },
        })
      : [];

  const bulkByDepNo = new Map<string, typeof bulkMoves>();
  for (const m of bulkMoves) {
    if (!m.referenceId) continue;
    const list = bulkByDepNo.get(m.referenceId) ?? [];
    list.push(m);
    bulkByDepNo.set(m.referenceId, list);
  }

  return rows.map((d) => {
    const activeUnitsOut =
      d.components.length > 0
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

    const noteMap = new Map<
      string,
      { name: string; qty: number; specsSet: Set<string>; serials: string[] }
    >();

    for (const c of d.components) {
      const entry = noteMap.get(c.item.id) ?? {
        name: c.item.name,
        qty: 0,
        specsSet: new Set<string>(),
        serials: [],
      };
      entry.qty += 1;
      entry.serials.push(c.serialNumber);
      if (c.item.model) entry.specsSet.add(c.item.model);
      const cpu = c.cpu ?? c.item.cpu;
      const ram = c.ram ?? c.item.ram;
      const storage = c.storage ?? c.item.storage;
      if (cpu) entry.specsSet.add(`CPU: ${cpu}`);
      if (ram) entry.specsSet.add(`RAM: ${ram}`);
      if (storage) entry.specsSet.add(`Storage: ${storage}`);
      if (c.item.specs) entry.specsSet.add(c.item.specs);
      noteMap.set(c.item.id, entry);
    }

    for (const bm of bulkByDepNo.get(d.deploymentNo) ?? []) {
      const entry = noteMap.get(bm.item.id) ?? {
        name: bm.item.name,
        qty: 0,
        specsSet: new Set<string>(),
        serials: [],
      };
      entry.qty += bm.quantity;
      if (bm.item.model) entry.specsSet.add(bm.item.model);
      if (bm.item.storage) entry.specsSet.add(bm.item.storage);
      if (bm.item.specs) entry.specsSet.add(bm.item.specs);
      noteMap.set(bm.item.id, entry);
    }

    const deliveryItems = Array.from(noteMap.values()).map((row) => ({
      name: row.name,
      qty: row.qty,
      remarkLines: Array.from(row.specsSet),
    }));

    return {
      ...d,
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
  const [founders, schools, availableComponents, bulkItems] = await Promise.all(
    [
      prisma.founder.findMany({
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
              sku: true,
              name: true,
              model: true,
              category: true,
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
    ],
  );

  return {
    founders,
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
      sku: i.sku,
      name: i.name,
      model: i.model,
      category: i.category,
      uom: i.uom,
      unitPrice: i.unitPrice ? i.unitPrice.toString() : null,
      saleCost: i.saleCost ? i.saleCost.toString() : null,
      specs: i.specs,
      storage: i.storage,
      hqQuantity: i.balances.reduce((sum, b) => sum + b.quantity, 0),
    })),
  };
}
