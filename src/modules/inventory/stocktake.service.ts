import type { z } from "zod";
import { MovementType, TrackingMode } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import type { stocktakeSchema } from "@/modules/inventory/inventory.schema";
import { applyStockDelta, recordMovement } from "@/modules/inventory/ledger.service";

export async function getStocktakePageData() {
  const [locations, items, expectedSerials, recentSessions] = await Promise.all([
    prisma.location.findMany({
      where: { type: { in: ["HQ_STOCK", "STAGING", "REFURBISHED"] } },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.itemCatalog.findMany({
      include: {
        balances: {
          where: { quantity: { gt: 0 } },
          select: { locationId: true, quantity: true },
        },
      },
      orderBy: [{ trackingMode: "desc" }, { name: "asc" }],
    }),
    prisma.componentUnit.findMany({
      where: {
        status: { in: ["IN_STOCK", "REFURBISHED"] },
      },
      select: {
        id: true,
        serialNumber: true,
        locationId: true,
        itemId: true,
        item: { select: { name: true } },
      },
      orderBy: { serialNumber: "asc" },
    }),
    prisma.stocktakeSession.findMany({
      take: 15,
      orderBy: { completedAt: "desc" },
      include: {
        location: { select: { name: true, code: true } },
        createdBy: { select: { name: true } },
        entries: {
          include: {
            item: { select: { name: true, trackingMode: true } },
          },
        },
      },
    }),
  ]);

  return {
    locations,
    bulkItems: items
      .filter((i) => i.trackingMode === TrackingMode.BULK)
      .map((i) => ({
        id: i.id,
        name: i.name,
        uom: i.uom,
        balances: i.balances,
      })),
    serializedSkus: items
      .filter((i) => i.trackingMode === TrackingMode.SERIALIZED)
      .map((i) => ({ id: i.id, name: i.name })),
    expectedSerials: expectedSerials.map((u) => ({
      id: u.id,
      serialNumber: u.serialNumber,
      locationId: u.locationId,
      itemId: u.itemId,
      itemName: u.item.name,
    })),
    recentSessions,
  };
}

export async function saveStocktakeSession(
  input: z.infer<typeof stocktakeSchema>,
  performedById: string
) {
  return prisma.$transaction(async (tx) => {
    const location = await tx.location.findUnique({
      where: { id: input.locationId },
    });
    if (!location) throw new Error("Location not found");

    const expectedUnits = await tx.componentUnit.findMany({
      where: {
        locationId: input.locationId,
        status: { in: ["IN_STOCK", "REFURBISHED"] },
      },
      select: { id: true, itemId: true, serialNumber: true },
    });

    const scannedSet = new Set(
      input.scannedSerials.map((s) => s.trim()).filter(Boolean)
    );

    const serializedByItem = new Map<
      string,
      { expected: number; matched: number }
    >();
    for (const u of expectedUnits) {
      const curr = serializedByItem.get(u.itemId) ?? { expected: 0, matched: 0 };
      curr.expected += 1;
      if (scannedSet.has(u.serialNumber)) {
        curr.matched += 1;
      }
      serializedByItem.set(u.itemId, curr);
    }

    const bulkItems = await tx.itemCatalog.findMany({
      where: {
        id: { in: input.bulkCounts.map((b) => b.itemId) },
        trackingMode: TrackingMode.BULK,
      },
      select: { id: true, name: true },
    });
    const bulkItemMap = new Map(bulkItems.map((i) => [i.id, i]));

    const entryRows: Array<{
      itemId: string;
      expectedQty: number;
      countedQty: number;
      variance: number;
      notes: string | null;
    }> = [];

    for (const [itemId, stats] of serializedByItem.entries()) {
      entryRows.push({
        itemId,
        expectedQty: stats.expected,
        countedQty: stats.matched,
        variance: stats.matched - stats.expected,
        notes:
          stats.matched === stats.expected
            ? "All serials verified"
            : `${stats.expected - stats.matched} serial(s) unverified`,
      });
    }

    const bulkAdjustments: Array<{ itemId: string; variance: number }> = [];
    for (const bc of input.bulkCounts) {
      const item = bulkItemMap.get(bc.itemId);
      if (!item) continue;

      const bal = await tx.stockBalance.findUnique({
        where: {
          itemId_locationId: { itemId: bc.itemId, locationId: input.locationId },
        },
        select: { quantity: true },
      });
      const expectedQty = bal?.quantity ?? 0;
      const variance = bc.countedQty - expectedQty;

      entryRows.push({
        itemId: bc.itemId,
        expectedQty,
        countedQty: bc.countedQty,
        variance,
        notes: variance !== 0 ? input.notes : null,
      });

      if (input.applyBulkAdjustments && variance !== 0) {
        bulkAdjustments.push({ itemId: bc.itemId, variance });
      }
    }

    const session = await tx.stocktakeSession.create({
      data: {
        locationId: input.locationId,
        notes: input.notes,
        createdById: performedById,
        entries: {
          create: entryRows,
        },
      },
    });

    for (const adj of bulkAdjustments) {
      await applyStockDelta(tx, {
        itemId: adj.itemId,
        locationId: input.locationId,
        delta: adj.variance,
      });
      await recordMovement(tx, {
        itemId: adj.itemId,
        fromLocationId: adj.variance < 0 ? input.locationId : null,
        toLocationId: adj.variance > 0 ? input.locationId : null,
        movementType: MovementType.ADJUSTMENT,
        quantity: Math.abs(adj.variance),
        referenceType: "STOCKTAKE",
        referenceId: session.id,
        note: input.notes,
        performedById,
      });
    }

    const bulkAdjustmentsCount = bulkAdjustments.length;

    await recordAuditLog(tx, {
      entityType: "StocktakeSession",
      entityId: session.id,
      action: "STOCKTAKE_COMPLETED",
      summary: `Completed stock count at ${location.name} (${scannedSet.size} serial(s) scanned, ${bulkAdjustmentsCount} bulk variance adjustment(s))`,
      afterData: {
        location: location.name,
        scannedSerialCount: scannedSet.size,
        expectedSerialCount: expectedUnits.length,
        bulkAdjustmentsCount,
      },
      reason: input.notes,
      performedById,
    });

    return { locationName: location.name, bulkAdjustmentsCount };
  });
}
