import {
  AllocationType,
  ComponentStatus,
  LocationType,
  MovementType,
  TrackingMode,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { calculateWarrantyEnd } from "@/lib/warranty";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import type { createDeploymentSchema } from "@/modules/deployments/deployments.schema";
import type { z } from "zod";

export async function createDeployment(
  input: z.infer<typeof createDeploymentSchema>,
  createdById: string
) {
  return prisma.$transaction(async (tx) => {
    const handoverDate = new Date(input.handoverDate);
    if (Number.isNaN(handoverDate.getTime())) {
      throw new Error("Invalid handover date");
    }
    const warrantyEnd = calculateWarrantyEnd(handoverDate, input.warrantyMonths);

    const parsedUnitPrice =
      input.unitPrice !== undefined &&
      input.unitPrice !== null &&
      String(input.unitPrice).trim() !== ""
        ? Number(input.unitPrice)
        : null;
    if (parsedUnitPrice !== null && !Number.isFinite(parsedUnitPrice)) {
      throw new Error("Invalid unit price");
    }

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

    const isSchool = input.allocationType === AllocationType.SCHOOL;

    if (isSchool) {
      if (!input.founderId || !input.schoolId || !input.labLocationId) {
        throw new Error("Sponsor, school, and lab are required for school deployments");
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

      const uniqueSerials = Array.from(
        new Set([
          ...input.miniPcSerials,
          ...input.monitorSerials,
          ...input.extraSerials,
        ])
      );
      const bulkUnitCount = input.bulkItems.reduce((s, b) => s + b.quantity, 0);
      const totalUnitCount = uniqueSerials.length + bulkUnitCount;

      if (totalUnitCount === 0) {
        throw new Error("Select at least one item or accessory to send");
      }

      const totalAmount =
        parsedUnitPrice !== null
          ? (parsedUnitPrice * Math.max(1, totalUnitCount)).toFixed(2)
          : null;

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
          unitPrice: parsedUnitPrice !== null ? parsedUnitPrice.toFixed(2) : null,
          totalAmount,
          notes: input.notes || null,
          handoverSignedBy: input.handoverSignedBy?.trim() || null,
          handoverSignature: input.handoverSignature?.trim() || null,
          handoverSignedAt: input.handoverSignedBy?.trim() ? new Date() : null,
          createdById,
        },
      });

      if (uniqueSerials.length > 0) {
        const units = await tx.componentUnit.findMany({
          where: { serialNumber: { in: uniqueSerials } },
        });
        const bySerial = new Map(units.map((u) => [u.serialNumber, u]));

        for (const sn of uniqueSerials) {
          const unit = bySerial.get(sn);
          if (!unit) {
            throw new Error(`Serial not found in stock: ${sn}`);
          }
          if (
            unit.status !== ComponentStatus.IN_STOCK &&
            unit.status !== ComponentStatus.REFURBISHED
          ) {
            throw new Error(
              `${sn} is not available (current status: ${unit.status})`
            );
          }

          const fromLocationId = unit.locationId;
          await tx.componentUnit.update({
            where: { id: unit.id },
            data: {
              status: ComponentStatus.DEPLOYED,
              locationId: input.labLocationId!,
              stationId: null,
              founderId: input.founderId!,
              deploymentId: deployment.id,
              warrantyStart: handoverDate,
              warrantyEnd,
            },
          });

          await applyStockDelta(tx, {
            itemId: unit.itemId,
            locationId: fromLocationId,
            delta: -1,
          });
          await applyStockDelta(tx, {
            itemId: unit.itemId,
            locationId: input.labLocationId!,
            delta: 1,
          });

          await recordMovement(tx, {
            itemId: unit.itemId,
            componentUnitId: unit.id,
            fromLocationId,
            toLocationId: input.labLocationId!,
            movementType: MovementType.DEPLOY_OUT,
            quantity: 1,
            referenceType: "DEPLOYMENT",
            referenceId: deployment.deploymentNo,
            note: `Sent to ${lab.name}`,
            performedById: createdById,
          });
        }
      }

      if (input.bulkItems.length > 0) {
        const hqStock = await getSystemLocation(tx, "HQ-STOCK");
        for (const bulk of input.bulkItems) {
          const item = await tx.itemCatalog.findUnique({
            where: { id: bulk.itemId },
          });
          if (!item || item.trackingMode !== TrackingMode.BULK) {
            throw new Error("Invalid bulk item in deployment");
          }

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
            0
          );
          if (totalAvailable < bulk.quantity) {
            throw new Error(
              `Not enough HQ stock for ${item.name} (in stock: ${totalAvailable}, requested: ${bulk.quantity})`
            );
          }

          let remaining = bulk.quantity;
          let primarySourceLocationId = availableBalances[0]?.locationId ?? hqStock.id;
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

          await applyStockDelta(tx, {
            itemId: item.id,
            locationId: input.labLocationId,
            delta: bulk.quantity,
          });

          await recordMovement(tx, {
            itemId: item.id,
            fromLocationId: primarySourceLocationId,
            toLocationId: input.labLocationId,
            movementType: MovementType.DEPLOY_OUT,
            quantity: bulk.quantity,
            referenceType: "DEPLOYMENT",
            referenceId: deployment.deploymentNo,
            note: `Sent to ${lab.name}`,
            performedById: createdById,
          });
        }
      }

      await recordAuditLog(tx, {
        entityType: "Deployment",
        entityId: deployment.id,
        action: "DEPLOYMENT_CREATED",
        summary: `Sent ${totalUnitCount} item(s) (${deployment.deploymentNo}) to ${lab.name}`,
        afterData: {
          deploymentNo: deployment.deploymentNo,
          allocationType: input.allocationType,
          handoverSignedBy: input.handoverSignedBy || null,
          itemCount: totalUnitCount,
        },
        reason: input.notes || null,
        performedById: createdById,
      });

      return deployment;
    }

    // Non-school allocations: Partner, Customer, Donate, Team, Testing
    const externalLoc = await getSystemLocation(tx, "EXTERNAL-ALLOC");
    const uniqueSerials = Array.from(
      new Set([
        ...input.miniPcSerials,
        ...input.monitorSerials,
        ...input.extraSerials,
      ])
    );
    const totalBulkQty = input.bulkItems.reduce((sum, b) => sum + b.quantity, 0);
    const unitCount = uniqueSerials.length + totalBulkQty;
    if (unitCount < 1) {
      throw new Error("Select at least one unit to allocate");
    }

    const totalAmount =
      parsedUnitPrice !== null
        ? (parsedUnitPrice * unitCount).toFixed(2)
        : null;

    const founder = input.founderId
      ? await tx.founder.findUnique({
          where: { id: input.founderId },
          select: { name: true, phone: true },
        })
      : null;

    const resolvedRecipient =
      input.recipientName?.trim() || founder?.name || "External Recipient";
    const resolvedPhone = input.recipientPhone?.trim() || founder?.phone || null;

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
        stationCount: unitCount,
        unitPrice: parsedUnitPrice !== null ? parsedUnitPrice.toFixed(2) : null,
        totalAmount,
        notes: input.notes || null,
        handoverSignedBy: input.handoverSignedBy?.trim() || null,
        handoverSignature: input.handoverSignature?.trim() || null,
        handoverSignedAt: input.handoverSignedBy?.trim() ? new Date() : null,
        createdById,
      },
    });

    if (uniqueSerials.length > 0) {
      const units = await tx.componentUnit.findMany({
        where: { serialNumber: { in: uniqueSerials } },
      });
      const bySerial = new Map(units.map((u) => [u.serialNumber, u]));

      for (const sn of uniqueSerials) {
        const unit = bySerial.get(sn);
        if (!unit) {
          throw new Error(`Serial not found in stock: ${sn}`);
        }
        if (
          unit.status !== ComponentStatus.IN_STOCK &&
          unit.status !== ComponentStatus.REFURBISHED
        ) {
          throw new Error(
            `${sn} is not available (current status: ${unit.status})`
          );
        }

        const fromLocationId = unit.locationId;
        await tx.componentUnit.update({
          where: { id: unit.id },
          data: {
            status: ComponentStatus.DEPLOYED,
            locationId: externalLoc.id,
            stationId: null,
            founderId: input.founderId || null,
            deploymentId: deployment.id,
            warrantyStart: handoverDate,
            warrantyEnd,
            returnedAt: null,
            remark: input.notes || `${input.allocationType} (${resolvedRecipient})`,
          },
        });

        await applyStockDelta(tx, {
          itemId: unit.itemId,
          locationId: fromLocationId,
          delta: -1,
        });
        await applyStockDelta(tx, {
          itemId: unit.itemId,
          locationId: externalLoc.id,
          delta: 1,
        });

        await recordMovement(tx, {
          itemId: unit.itemId,
          componentUnitId: unit.id,
          fromLocationId,
          toLocationId: externalLoc.id,
          movementType: MovementType.DEPLOY_OUT,
          quantity: 1,
          referenceType: "ALLOCATION",
          referenceId: deployment.deploymentNo,
          note: `${input.allocationType} → ${resolvedRecipient}`,
          performedById: createdById,
        });
      }
    }

    if (input.bulkItems.length > 0) {
      const hqStock = await getSystemLocation(tx, "HQ-STOCK");
      for (const bulk of input.bulkItems) {
        const item = await tx.itemCatalog.findUnique({
          where: { id: bulk.itemId },
        });
        if (!item || item.trackingMode !== TrackingMode.BULK) {
          throw new Error("Invalid bulk item in allocation");
        }

        await applyStockDelta(tx, {
          itemId: item.id,
          locationId: hqStock.id,
          delta: -bulk.quantity,
        });
        await applyStockDelta(tx, {
          itemId: item.id,
          locationId: externalLoc.id,
          delta: bulk.quantity,
        });

        await recordMovement(tx, {
          itemId: item.id,
          fromLocationId: hqStock.id,
          toLocationId: externalLoc.id,
          movementType: MovementType.DEPLOY_OUT,
          quantity: bulk.quantity,
          referenceType: "ALLOCATION",
          referenceId: deployment.deploymentNo,
          note: `${input.allocationType} → ${resolvedRecipient}`,
          performedById: createdById,
        });
      }
    }

    await recordAuditLog(tx, {
      entityType: "Deployment",
      entityId: deployment.id,
      action: "DEPLOYMENT_CREATED",
      summary: `Allocated ${deployment.deploymentNo} (${input.allocationType}) to ${resolvedRecipient}`,
      afterData: {
        deploymentNo: deployment.deploymentNo,
        allocationType: input.allocationType,
        recipient: resolvedRecipient,
        units: unitCount,
        handoverSignedBy: input.handoverSignedBy || null,
      },
      reason: input.notes || null,
      performedById: createdById,
    });

    return deployment;
  });
}

export async function markDeploymentReturned(
  deploymentId: string,
  performedById: string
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
            itemId_locationId: { itemId: unit.itemId, locationId: fromLocationId },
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
      school: { select: { id: true, name: true } },
      labLocation: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      components: {
        select: {
          id: true,
          serialNumber: true,
          status: true,
          returnedAt: true,
          item: { select: { sku: true, name: true } },
        },
      },
      _count: { select: { stations: true, components: true } },
    },
    orderBy: { handoverDate: "desc" },
    take: 150,
  });

  return rows.map((d) => {
    const activeUnitsOut =
      d.components.length > 0
        ? d.components.filter(
            (c) =>
              c.status === ComponentStatus.DEPLOYED ||
              c.status === ComponentStatus.IN_TRANSIT_OUT
          ).length
        : d.returnedAt
          ? 0
          : d.stationCount;
    const scrappedUnits = d.components.filter(
      (c) => c.status === ComponentStatus.SCRAPPED_RMA
    ).length;

    return {
      ...d,
      unitPrice: d.unitPrice ? d.unitPrice.toString() : null,
      totalAmount: d.totalAmount ? d.totalAmount.toString() : null,
      activeUnitsOut,
      scrappedUnits,
    };
  });
}

export async function getNewDeploymentFormData() {
  const [founders, schools, availableComponents, bulkItems] = await Promise.all([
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
        status: { in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED] },
      },
      select: {
        id: true,
        serialNumber: true,
        status: true,
        location: { select: { name: true } },
        item: {
          select: {
            sku: true,
            name: true,
            model: true,
            category: true,
            unitPrice: true,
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
  ]);

  return {
    founders,
    schools: schools.map((s) => ({
      id: s.id,
      name: s.name,
      locations: s.locations.map((loc) => ({
        id: loc.id,
        name: loc.name,
        itemCount:
          loc._count.components +
          loc.balances.reduce((sum, b) => sum + b.quantity, 0),
      })),
    })),
    availableComponents: availableComponents.map((c) => ({
      ...c,
      locationName: c.location.name,
      item: {
        ...c.item,
        unitPrice: c.item.unitPrice ? c.item.unitPrice.toString() : null,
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
      hqQuantity: i.balances.reduce((sum, b) => sum + b.quantity, 0),
    })),
  };
}
