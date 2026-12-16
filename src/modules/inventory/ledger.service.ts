import {
  ComponentStatus,
  ItemCategory,
  LocationType,
  LookupKind,
  MovementType,
  Prisma,
  TrackingMode,
} from "@/generated/prisma/client";
import {
  buildBaseCodeFromName,
  normalizeCategoryCode,
  resolveUniqueCode,
} from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  applyCatalogPriceUpdate,
  normalizeUnitPrice,
} from "@/modules/catalog/catalog.service";
import type {
  batchUpdateUnitsSchema,
  clearBulkStockSchema,
  createInlineLocationSchema,
  createLookupSchema,
  deleteUnitsSchema,
  quickCreateItemSchema,
  stockAdjustSchema,
  stockInSchema,
  updateItemSerialPrefixSchema,
  updateUnitSchema,
} from "@/modules/inventory/inventory.schema";
import type { z } from "zod";

export type DbTx = Prisma.TransactionClient;

const SYSTEM_LOCATION_FALLBACKS: Record<
  string,
  { name: string; type: LocationType }
> = {
  STOCK: { name: "KOOMPI Office", type: LocationType.HQ_STOCK },
  STAGING: { name: "Staging & Assembly", type: LocationType.STAGING },
  BENCH: {
    name: "Inspection & Repair Bench",
    type: LocationType.REPAIR_BENCH,
  },
  REFURB: {
    name: "Refurbished / Tested Stock",
    type: LocationType.REFURBISHED,
  },
  SCRAP: { name: "Broken / Scrap", type: LocationType.SCRAP },
  "TRANSIT-OUT": { name: "In Transit (Outbound)", type: LocationType.TRANSIT },
  "TRANSIT-IN": { name: "In Transit (Inbound)", type: LocationType.TRANSIT },
  "EXTERNAL-ALLOC": {
    name: "Partner / Customer / External",
    type: LocationType.ALLOCATED,
  },
};

export async function getSystemLocation(tx: DbTx, code: string) {
  const loc = await tx.location.findUnique({ where: { code } });
  if (loc) return loc;

  const fallback = SYSTEM_LOCATION_FALLBACKS[code];
  if (!fallback) {
    throw new Error(`System location ${code} not found. Run db:seed first.`);
  }

  const byType = await tx.location.findFirst({
    where: { type: fallback.type },
    orderBy: { createdAt: "asc" },
  });
  if (byType) return byType;

  return tx.location.create({
    data: {
      code,
      name: fallback.name,
      type: fallback.type,
      isSystem: true,
    },
  });
}

export async function applyStockDelta(
  tx: DbTx,
  params: {
    itemId: string;
    locationId: string;
    delta: number;
  },
) {
  const existing = await tx.stockBalance.findUnique({
    where: {
      itemId_locationId: {
        itemId: params.itemId,
        locationId: params.locationId,
      },
    },
  });

  const currentQty = existing?.quantity ?? 0;
  const nextQty = currentQty + params.delta;

  if (nextQty < 0) {
    throw new Error(
      `Insufficient stock at location (available: ${currentQty}, needed: ${Math.abs(params.delta)})`,
    );
  }

  return tx.stockBalance.upsert({
    where: {
      itemId_locationId: {
        itemId: params.itemId,
        locationId: params.locationId,
      },
    },
    update: { quantity: nextQty },
    create: {
      itemId: params.itemId,
      locationId: params.locationId,
      quantity: nextQty,
    },
  });
}

export async function recordMovement(
  tx: DbTx,
  params: {
    itemId: string;
    componentUnitId?: string | null;
    fromLocationId?: string | null;
    toLocationId?: string | null;
    movementType: MovementType;
    quantity: number;
    referenceType?: string | null;
    referenceId?: string | null;
    note?: string | null;
    performedById: string;
  },
) {
  return tx.stockMovement.create({
    data: {
      itemId: params.itemId,
      componentUnitId: params.componentUnitId ?? null,
      fromLocationId: params.fromLocationId ?? null,
      toLocationId: params.toLocationId ?? null,
      movementType: params.movementType,
      quantity: params.quantity,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
      note: params.note ?? null,
      performedById: params.performedById,
    },
  });
}

export async function stockIn(
  input: z.infer<typeof stockInSchema>,
  performedById: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const item = await tx.itemCatalog.findUnique({
        where: { id: input.itemId },
      });
      if (!item) throw new Error("Item SKU not found");

      const unitCost = input.unitCost ? input.unitCost : item.unitCost;
      const hasIncomingPrice =
        input.unitPrice !== undefined &&
        input.unitPrice !== null &&
        input.unitPrice.trim() !== "";
      const incomingBuyPrice = hasIncomingPrice
        ? normalizeUnitPrice(input.unitPrice)
        : item.unitPrice
          ? item.unitPrice.toString()
          : null;

      const hasIncomingSaleCost =
        input.saleCost !== undefined &&
        input.saleCost !== null &&
        input.saleCost.trim() !== "";
      const incomingSaleCost = hasIncomingSaleCost
        ? normalizeUnitPrice(input.saleCost)
        : item.saleCost
          ? item.saleCost.toString()
          : null;

      const catalogPatch: Prisma.ItemCatalogUpdateInput = {};
      if (
        input.unitCost !== undefined &&
        input.unitCost !== null &&
        input.unitCost !== ""
      ) {
        catalogPatch.unitCost = input.unitCost;
      }
      if (input.brand && !item.brand) catalogPatch.brand = input.brand;
      if (input.model && !item.model) catalogPatch.model = input.model;
      if (input.cpu && !item.cpu) catalogPatch.cpu = input.cpu;
      if (input.ram && !item.ram) catalogPatch.ram = input.ram;
      if (input.storage && !item.storage) catalogPatch.storage = input.storage;
      if (input.os && !item.os) catalogPatch.os = input.os;
      if (input.specs) catalogPatch.specs = input.specs;

      if (Object.keys(catalogPatch).length > 0) {
        await tx.itemCatalog.update({
          where: { id: item.id },
          data: catalogPatch,
        });
      }

      if (hasIncomingPrice || hasIncomingSaleCost) {
        await applyCatalogPriceUpdate(tx, {
          item,
          ...(hasIncomingPrice ? { rawNextPrice: incomingBuyPrice } : {}),
          ...(hasIncomingSaleCost ? { rawNextSaleCost: incomingSaleCost } : {}),
          performedById,
          reason: input.note?.trim() || "Updated price/cost on Stock In",
        });
      }

      if (item.trackingMode === TrackingMode.SERIALIZED) {
        const rawEntries =
          input.unitEntries && input.unitEntries.length > 0
            ? input.unitEntries.map((u) => ({
                serialNumber: u.serialNumber.trim(),
                barcode: u.barcode?.trim() || null,
                assetTag: u.assetTag?.trim() || null,
              }))
            : (input.serialNumbers ?? []).map((s) => ({
                serialNumber: s.trim(),
                barcode: null,
                assetTag: null,
              }));

        const seen = new Set<string>();
        const entries = rawEntries.filter((e) => {
          if (!e.serialNumber || seen.has(e.serialNumber)) return false;
          seen.add(e.serialNumber);
          return true;
        });
        const serials = entries.map((e) => e.serialNumber);

        if (serials.length === 0) {
          throw new Error(
            "At least one serial number is required for serialized items",
          );
        }

        const existing = await tx.componentUnit.findMany({
          where: { serialNumber: { in: serials } },
          select: { serialNumber: true },
        });
        if (existing.length > 0) {
          throw new Error(
            `Serial already exists: ${existing.map((e) => e.serialNumber).join(", ")}`,
          );
        }

        const unitRows = entries.map((entry, i) => ({
          itemId: item.id,
          serialNumber: entry.serialNumber,
          assetTag:
            entry.assetTag ||
            (input.assetTag
              ? entries.length === 1
                ? input.assetTag
                : `${input.assetTag}-${String(i + 1).padStart(2, "0")}`
              : null),
          barcode: entry.barcode || input.barcode || null,
          brand: input.brand || item.brand || null,
          model: input.model || item.model || null,
          cpu: input.cpu || item.cpu || null,
          ram: input.ram || item.ram || null,
          storage: input.storage || item.storage || null,
          os: input.os || item.os || null,
          remark: input.remark || null,
          status: ComponentStatus.IN_STOCK,
          locationId: input.locationId,
          unitCost,
          purchasePrice: incomingBuyPrice,
          saleCost: incomingSaleCost,
        }));

        // Insert in 500-row batches to avoid per-item timeouts and stay below Postgres parameter limits
        const BATCH_SIZE = 500;
        for (let start = 0; start < unitRows.length; start += BATCH_SIZE) {
          const batch = unitRows.slice(start, start + BATCH_SIZE);
          const createdUnits = await tx.componentUnit.createManyAndReturn({
            data: batch,
            select: { id: true },
          });

          await tx.stockMovement.createMany({
            data: createdUnits.map((unit) => ({
              itemId: item.id,
              componentUnitId: unit.id,
              fromLocationId: null,
              toLocationId: input.locationId,
              movementType: MovementType.IN,
              quantity: 1,
              referenceType: "STOCK_IN",
              referenceId: input.referenceId || null,
              note: input.note || null,
              performedById,
            })),
          });
        }

        await applyStockDelta(tx, {
          itemId: item.id,
          locationId: input.locationId,
          delta: serials.length,
        });

        await recordAuditLog(tx, {
          entityType: "StockMovement",
          entityId: item.id,
          action: "STOCK_IN_SERIALIZED",
          summary: `Stocked in ${serials.length} unit(s) of ${item.sku}`,
          afterData: {
            sku: item.sku,
            count: serials.length,
            serials,
            locationId: input.locationId,
          },
          reason: input.note || null,
          performedById,
        });

        return { count: serials.length };
      }

      const qty = input.quantity ?? 0;
      if (qty < 1) {
        throw new Error("Quantity must be at least 1 for bulk items");
      }

      const prevBulk = await tx.stockBalance.findUnique({
        where: {
          itemId_locationId: { itemId: item.id, locationId: input.locationId },
        },
        select: { quantity: true },
      });
      const beforeQty = prevBulk?.quantity ?? 0;

      await applyStockDelta(tx, {
        itemId: item.id,
        locationId: input.locationId,
        delta: qty,
      });

      await recordMovement(tx, {
        itemId: item.id,
        toLocationId: input.locationId,
        movementType: MovementType.IN,
        quantity: qty,
        referenceType: "STOCK_IN",
        referenceId: input.referenceId || null,
        note: input.note || null,
        performedById,
      });

      await recordAuditLog(tx, {
        entityType: "StockMovement",
        entityId: item.id,
        action: "STOCK_IN_BULK",
        summary: `Stocked in ${qty} ${item.uom} of ${item.sku}`,
        beforeData: {
          sku: item.sku,
          locationId: input.locationId,
          quantity: beforeQty,
        },
        afterData: {
          sku: item.sku,
          locationId: input.locationId,
          quantity: beforeQty + qty,
        },
        reason: input.note || null,
        performedById,
      });

      return { count: qty };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function adjustBulkStock(
  input: z.infer<typeof stockAdjustSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.itemCatalog.findUnique({
      where: { id: input.itemId },
    });
    if (!item) throw new Error("Item SKU not found");
    if (item.trackingMode !== TrackingMode.BULK) {
      throw new Error("Manual quantity adjustments apply to bulk SKUs only");
    }

    const prevBal = await tx.stockBalance.findUnique({
      where: {
        itemId_locationId: { itemId: item.id, locationId: input.locationId },
      },
      select: { quantity: true },
    });
    const beforeQty = prevBal?.quantity ?? 0;

    await applyStockDelta(tx, {
      itemId: item.id,
      locationId: input.locationId,
      delta: input.quantityDelta,
    });

    await recordMovement(tx, {
      itemId: item.id,
      fromLocationId: input.quantityDelta < 0 ? input.locationId : null,
      toLocationId: input.quantityDelta > 0 ? input.locationId : null,
      movementType: MovementType.ADJUSTMENT,
      quantity: Math.abs(input.quantityDelta),
      referenceType: "ADJUSTMENT",
      note: input.note,
      performedById,
    });

    await recordAuditLog(tx, {
      entityType: "StockBalance",
      entityId: item.id,
      action: "BULK_ADJUSTMENT",
      summary: `Adjusted ${item.sku} by ${input.quantityDelta >= 0 ? "+" : ""}${input.quantityDelta} (${beforeQty} -> ${beforeQty + input.quantityDelta})`,
      beforeData: {
        sku: item.sku,
        locationId: input.locationId,
        quantity: beforeQty,
      },
      afterData: {
        sku: item.sku,
        locationId: input.locationId,
        quantity: beforeQty + input.quantityDelta,
      },
      reason: input.note,
      performedById,
    });
  });
}

export async function getStockLevelsData() {
  const [catalogItems, locations, batchLocations] = await Promise.all([
    prisma.itemCatalog.findMany({
      include: {
        balances: {
          where: { quantity: { gt: 0 } },
          select: {
            quantity: true,
            locationId: true,
            location: { select: { type: true, name: true } },
          },
        },
        components: {
          select: {
            id: true,
            serialNumber: true,
            barcode: true,
            assetTag: true,
            brand: true,
            model: true,
            cpu: true,
            ram: true,
            storage: true,
            os: true,
            purchasePrice: true,
            saleCost: true,
            remark: true,
            notes: true,
            returnedAt: true,
            status: true,
            warrantyEnd: true,
            locationId: true,
            location: {
              select: {
                name: true,
                type: true,
                school: { select: { name: true } },
              },
            },
            deployment: {
              select: {
                deploymentNo: true,
                allocationType: true,
                recipientName: true,
                recipientPhone: true,
                unitPrice: true,
              },
            },
            funder: { select: { name: true } },
            station: { select: { stationCode: true } },
          },
          orderBy: { serialNumber: "asc" },
        },
      },
      orderBy: [{ category: "asc" }, { sku: "asc" }],
    }),
    prisma.location.findMany({
      where: {
        type: { in: ["HQ_STOCK", "STAGING", "REFURBISHED"] },
      },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.location.findMany({
      where: {
        type: {
          in: [
            "HQ_STOCK",
            "STAGING",
            "REPAIR_BENCH",
            "REFURBISHED",
            "SCHOOL_LAB",
            "ALLOCATED",
            "SCRAP",
          ],
        },
      },
      select: { id: true, code: true, name: true, type: true },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    }),
  ]);

  const categoryTotals: Record<string, number> = {};

  const items = catalogItems.map((item) => {
    let hqQuantity = 0;
    let schoolQuantity = 0;
    let repairQuantity = 0;
    let scrappedQuantity = 0;

    for (const b of item.balances) {
      if (b.location.type === "HQ_STOCK" || b.location.type === "REFURBISHED") {
        hqQuantity += b.quantity;
      } else if (
        b.location.type === "SCHOOL_LAB" ||
        b.location.type === "ALLOCATED"
      ) {
        schoolQuantity += b.quantity;
      } else if (b.location.type === "REPAIR_BENCH") {
        repairQuantity += b.quantity;
      }
    }

    if (item.trackingMode === TrackingMode.SERIALIZED) {
      hqQuantity = item.components.filter(
        (c) =>
          c.status === ComponentStatus.IN_STOCK ||
          c.status === ComponentStatus.REFURBISHED,
      ).length;
      schoolQuantity = item.components.filter(
        (c) =>
          c.status === ComponentStatus.DEPLOYED ||
          c.status === ComponentStatus.IN_TRANSIT_OUT,
      ).length;
      repairQuantity = item.components.filter(
        (c) =>
          c.status === ComponentStatus.IN_REPAIR ||
          c.status === ComponentStatus.INSPECTING ||
          c.status === ComponentStatus.QC_TESTING ||
          c.status === ComponentStatus.IN_TRANSIT_IN,
      ).length;
      scrappedQuantity = item.components.filter(
        (c) => c.status === ComponentStatus.SCRAPPED_RMA,
      ).length;
    }

    categoryTotals[item.category] =
      (categoryTotals[item.category] ?? 0) + hqQuantity;

    return {
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      trackingMode: item.trackingMode,
      uom: item.uom,
      minStockLevel: item.minStockLevel,
      unitCost: item.unitCost ? item.unitCost.toString() : null,
      unitPrice: item.unitPrice ? item.unitPrice.toString() : null,
      saleCost: item.saleCost ? item.saleCost.toString() : null,
      model: item.model,
      cpu: item.cpu,
      ram: item.ram,
      storage: item.storage,
      os: item.os,
      specs: item.specs,
      hqQuantity,
      schoolQuantity,
      repairQuantity,
      scrappedQuantity,
      components: item.components.map((c) => {
        const isDeployed =
          c.status === ComponentStatus.DEPLOYED ||
          c.status === ComponentStatus.IN_TRANSIT_OUT;
        const unitBuyPrice = c.purchasePrice
          ? c.purchasePrice.toString()
          : item.unitPrice
            ? item.unitPrice.toString()
            : null;
        const resolvedSaleCost =
          c.saleCost?.toString() ??
          (isDeployed ? c.deployment?.unitPrice?.toString() : null) ??
          item.saleCost?.toString() ??
          null;
        return {
          id: c.id,
          serialNumber: c.serialNumber,
          assetTag: c.assetTag ?? null,
          barcode: c.barcode ?? c.assetTag ?? null,
          brand: c.brand ?? item.brand ?? null,
          model: c.model ?? item.model ?? null,
          cpu: c.cpu ?? item.cpu ?? null,
          ram: c.ram ?? item.ram ?? null,
          storage: c.storage ?? item.storage ?? null,
          os: c.os ?? item.os ?? null,
          unitPrice: unitBuyPrice,
          saleCost: resolvedSaleCost,
          isDeployed,
          allocationType: c.deployment?.allocationType ?? null,
          recipientName:
            c.deployment?.recipientName ??
            c.funder?.name ??
            c.location.school?.name ??
            null,
          recipientPhone: c.deployment?.recipientPhone ?? null,
          deploymentNo: c.deployment?.deploymentNo ?? null,
          remark: c.remark ?? c.notes ?? null,
          returnedAt: c.returnedAt,
          status: c.status,
          warrantyEnd: c.warrantyEnd,
          locationId: c.locationId,
          locationName: c.location.name,
          schoolName: c.location.school?.name ?? null,
          stationCode: c.station?.stationCode ?? null,
        };
      }),
    };
  });

  const reconciled = items.reduce(
    (acc, row) => {
      const price = row.unitPrice ? Number(row.unitPrice) : 0;
      const hqVal = row.hqQuantity * price;
      if (row.trackingMode === TrackingMode.SERIALIZED) {
        acc.serializedHqCount += row.hqQuantity;
        acc.serializedOutCount += row.schoolQuantity;
        acc.serializedRepairCount += row.repairQuantity;
        acc.scrappedCount += row.scrappedQuantity;
        acc.serializedHqValue += hqVal;
        for (const comp of row.components) {
          if (!comp.isDeployed || comp.saleCost === null) continue;
          const buy = comp.unitPrice ? Number(comp.unitPrice) : price;
          const sale = Number(comp.saleCost);
          acc.deployedBuyValue += buy;
          acc.deployedSaleValue += sale;
          acc.deployedProfitLoss += sale - buy;
        }
      } else {
        acc.bulkHqCount += row.hqQuantity;
        acc.bulkOutCount += row.schoolQuantity;
        acc.bulkRepairCount += row.repairQuantity;
        acc.bulkHqValue += hqVal;
        if (row.schoolQuantity > 0 && row.saleCost !== null) {
          const buy = price;
          const sale = Number(row.saleCost);
          acc.deployedBuyValue += row.schoolQuantity * buy;
          acc.deployedSaleValue += row.schoolQuantity * sale;
          acc.deployedProfitLoss += row.schoolQuantity * (sale - buy);
        }
      }
      acc.totalHqValue += hqVal;
      return acc;
    },
    {
      serializedHqCount: 0,
      bulkHqCount: 0,
      serializedOutCount: 0,
      bulkOutCount: 0,
      serializedRepairCount: 0,
      bulkRepairCount: 0,
      scrappedCount: 0,
      serializedHqValue: 0,
      bulkHqValue: 0,
      totalHqValue: 0,
      deployedBuyValue: 0,
      deployedSaleValue: 0,
      deployedProfitLoss: 0,
    },
  );

  return { items, categoryTotals, locations, batchLocations, reconciled };
}

export async function listStockMovements(dateFilter?: {
  gte?: Date;
  lte?: Date;
}) {
  return prisma.stockMovement.findMany({
    where: dateFilter ? { createdAt: dateFilter } : undefined,
    take: 200,
    include: {
      item: { select: { sku: true, name: true } },
      componentUnit: { select: { id: true, serialNumber: true } },
      fromLocation: { select: { name: true, code: true } },
      toLocation: { select: { name: true, code: true } },
      performedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getStockInFormData() {
  const [balances, items, locations, existingSerialRows, lookups] =
    await Promise.all([
      prisma.stockBalance.findMany({
        where: { quantity: { gt: 0 } },
        select: { itemId: true, locationId: true, quantity: true },
      }),
      prisma.itemCatalog.findMany({
        select: {
          id: true,
          sku: true,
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
          type: { in: ["HQ_STOCK", "STAGING", "REFURBISHED"] },
        },
        select: { id: true, code: true, name: true },
        orderBy: [{ isSystem: "desc" }, { name: "asc" }],
      }),
      prisma.componentUnit.findMany({
        select: { serialNumber: true },
      }),
      prisma.catalogLookup.findMany({
        orderBy: { label: "asc" },
      }),
    ]);

  return {
    balances,
    items: items.map((i) => ({
      ...i,
      unitCost: i.unitCost ? i.unitCost.toString() : null,
      unitPrice: i.unitPrice ? i.unitPrice.toString() : null,
      saleCost: i.saleCost ? i.saleCost.toString() : null,
    })),
    locations,
    existingSerials: existingSerialRows.map((u) => u.serialNumber),
    lookups: {
      categories: lookups.filter((l) => l.kind === LookupKind.CATEGORY),
      brands: lookups.filter((l) => l.kind === LookupKind.BRAND),
      units: lookups.filter((l) => l.kind === LookupKind.UNIT),
    },
  };
}

export async function createCatalogLookup(
  input: z.infer<typeof createLookupSchema>,
) {
  const label = input.label.trim();
  const code =
    input.kind === LookupKind.UNIT
      ? label.toLowerCase().replace(/[^a-z0-9_-]+/g, "") || label.toLowerCase()
      : normalizeCategoryCode(label);

  const existing = await prisma.catalogLookup.findFirst({
    where: {
      kind: input.kind,
      OR: [
        { label: { equals: label, mode: "insensitive" } },
        { code: { equals: code, mode: "insensitive" } },
      ],
    },
  });

  if (existing) {
    const kindLabel =
      input.kind === LookupKind.CATEGORY
        ? "Category"
        : input.kind === LookupKind.BRAND
          ? "Brand"
          : input.kind === LookupKind.LOCATION_TYPE
            ? "Location Type"
            : "Unit";
    throw new Error(`${kindLabel} "${existing.label}" already exists`);
  }

  return prisma.catalogLookup.create({
    data: { kind: input.kind, code, label },
  });
}

export async function createInlineLocation(
  input: z.infer<typeof createInlineLocationSchema>,
) {
  const name = input.name.trim();
  const existing = await prisma.location.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) {
    throw new Error(`Location "${existing.name}" already exists`);
  }

  const code = await resolveUniqueCode(
    buildBaseCodeFromName(name, "LOC"),
    async (candidate) => {
      const hit = await prisma.location.findFirst({
        where: { code: { equals: candidate, mode: "insensitive" } },
        select: { id: true },
      });
      return Boolean(hit);
    },
  );

  return prisma.location.create({
    data: {
      code,
      name,
      type: LocationType.HQ_STOCK,
      isSystem: false,
    },
    select: { id: true, code: true, name: true },
  });
}

const KNOWN_ITEM_CATEGORIES = new Set<string>(Object.values(ItemCategory));

export async function createInlineCatalogItem(
  input: z.infer<typeof quickCreateItemSchema>,
) {
  const name = input.name.trim();
  const requestedSku = input.sku?.trim().toUpperCase() || null;

  const existing = await prisma.itemCatalog.findFirst({
    where: {
      OR: [
        { name: { equals: name, mode: "insensitive" } },
        ...(requestedSku
          ? [{ sku: { equals: requestedSku, mode: "insensitive" as const } }]
          : []),
      ],
    },
  });
  if (existing) {
    throw new Error(`Item "${existing.name}" (${existing.sku}) already exists`);
  }

  const baseSku =
    requestedSku ||
    `KMP-${normalizeCategoryCode(name).slice(0, 10)}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

  const mappedCategory = KNOWN_ITEM_CATEGORIES.has(input.categoryCode)
    ? (input.categoryCode as ItemCategory)
    : ItemCategory.OTHER;
  const customLabel = KNOWN_ITEM_CATEGORIES.has(input.categoryCode)
    ? null
    : input.categoryLabel?.trim() || input.categoryCode;

  const created = await prisma.itemCatalog.create({
    data: {
      sku: baseSku,
      name,
      category: mappedCategory,
      categoryLabel: customLabel,
      brand: input.brand || null,
      model: input.model || null,
      specs: input.specs?.trim() || null,
      uom: input.uom || "pcs",
      trackingMode: input.trackingMode,
      minStockLevel: 5,
    },
  });

  return {
    ...created,
    unitCost: created.unitCost ? created.unitCost.toString() : null,
    unitPrice: created.unitPrice ? created.unitPrice.toString() : null,
    saleCost: created.saleCost ? created.saleCost.toString() : null,
  };
}

export async function updateItemSerialPrefix(
  input: z.infer<typeof updateItemSerialPrefixSchema>,
) {
  const prefix = input.serialPrefix?.trim() || null;
  return prisma.itemCatalog.update({
    where: { id: input.itemId },
    data: { serialPrefix: prefix },
    select: { id: true, serialPrefix: true },
  });
}

export async function getAdjustBulkFormData() {
  const [items, locations, balances] = await Promise.all([
    prisma.itemCatalog.findMany({
      where: { trackingMode: TrackingMode.BULK },
      select: { id: true, sku: true, name: true },
      orderBy: { sku: "asc" },
    }),
    prisma.location.findMany({
      where: {
        type: { in: ["HQ_STOCK", "STAGING", "REFURBISHED"] },
      },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.stockBalance.findMany({
      where: { quantity: { gt: 0 }, item: { trackingMode: TrackingMode.BULK } },
      select: { itemId: true, locationId: true, quantity: true },
    }),
  ]);

  return { items, locations, balances };
}

export async function listComponentUnits(filters?: {
  q?: string;
  status?: string;
  category?: string;
}) {
  const q = filters?.q?.trim();
  const status = filters?.status?.trim();
  const category = filters?.category?.trim();

  return prisma.componentUnit.findMany({
    where: {
      ...(status && status !== "ALL"
        ? { status: status as ComponentStatus }
        : {}),
      ...(category && category !== "ALL"
        ? { item: { category: category as ItemCategory } }
        : {}),
      ...(q
        ? {
            OR: [
              { serialNumber: { contains: q, mode: "insensitive" } },
              { barcode: { contains: q, mode: "insensitive" } },
              { assetTag: { contains: q, mode: "insensitive" } },
              { model: { contains: q, mode: "insensitive" } },
              { item: { sku: { contains: q, mode: "insensitive" } } },
              { item: { name: { contains: q, mode: "insensitive" } } },
              { item: { model: { contains: q, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    include: {
      item: {
        select: {
          sku: true,
          name: true,
          category: true,
          uom: true,
          unitPrice: true,
          model: true,
          cpu: true,
          ram: true,
          storage: true,
          os: true,
          specs: true,
        },
      },
      location: {
        select: {
          id: true,
          name: true,
          type: true,
          school: { select: { id: true, name: true } },
        },
      },
      station: { select: { id: true, stationCode: true } },
      funder: { select: { id: true, name: true } },
      deployment: {
        select: {
          id: true,
          deploymentNo: true,
          allocationType: true,
          recipientName: true,
          recipientPhone: true,
          unitPrice: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 150,
  });
}

export async function returnComponentToStock(
  componentUnitId: string,
  note: string | undefined,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const unit = await tx.componentUnit.findUnique({
      where: { id: componentUnitId },
    });
    if (!unit) throw new Error("Component unit not found");
    if (
      unit.status === ComponentStatus.IN_STOCK ||
      unit.status === ComponentStatus.REFURBISHED
    ) {
      throw new Error("Unit is already in stock");
    }

    const hqStock = await getSystemLocation(tx, "STOCK");
    const fromLocationId = unit.locationId;
    const now = new Date();

    const updated = await tx.componentUnit.update({
      where: { id: unit.id },
      data: {
        status: ComponentStatus.IN_STOCK,
        locationId: hqStock.id,
        stationId: null,
        returnedAt: now,
        remark: note?.trim() || unit.remark || "Returned to stock",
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
      referenceId: unit.serialNumber,
      note: note?.trim() || "Returned to stock",
      performedById,
    });

    await recordAuditLog(tx, {
      entityType: "ComponentUnit",
      entityId: unit.id,
      action: "RETURN_TO_STOCK",
      summary: `Returned ${unit.serialNumber} to stock`,
      beforeData: { status: unit.status, locationId: fromLocationId },
      afterData: { status: ComponentStatus.IN_STOCK, locationId: hqStock.id },
      reason: note?.trim() || "Returned to stock",
      performedById,
    });

    return updated;
  });
}

const COMPONENT_DETAIL_INCLUDE = {
  item: true,
  location: { include: { school: true } },
  station: true,
  funder: true,
  deployment: true,
  movements: {
    include: {
      fromLocation: true,
      toLocation: true,
      performedBy: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" as const },
  },
  tickets: {
    include: { school: { select: { name: true } } },
    orderBy: { createdAt: "desc" as const },
  },
  replacedAsOld: {
    include: { newComponent: { select: { id: true, serialNumber: true } } },
  },
  replacedAsNew: {
    include: { oldComponent: { select: { id: true, serialNumber: true } } },
  },
};

export async function batchUpdateUnits(
  input: z.infer<typeof batchUpdateUnitsSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const targetLocation = input.locationId
      ? await tx.location.findUnique({
          where: { id: input.locationId },
          select: { id: true, name: true, type: true },
        })
      : null;

    if (input.locationId && !targetLocation) {
      throw new Error("Target location not found");
    }

    const units = await tx.componentUnit.findMany({
      where: { id: { in: input.unitIds } },
    });
    if (units.length === 0) {
      throw new Error("No matching units found");
    }

    let updatedCount = 0;

    for (const unit of units) {
      const nextStatus = input.status ?? unit.status;
      const nextLocationId = targetLocation?.id ?? unit.locationId;
      const statusChanged = nextStatus !== unit.status;
      const locationChanged = nextLocationId !== unit.locationId;

      if (!statusChanged && !locationChanged) {
        continue;
      }

      const movingOffStation =
        locationChanged ||
        nextStatus === ComponentStatus.IN_STOCK ||
        nextStatus === ComponentStatus.STAGED ||
        nextStatus === ComponentStatus.REFURBISHED ||
        nextStatus === ComponentStatus.SCRAPPED_RMA;

      await tx.componentUnit.update({
        where: { id: unit.id },
        data: {
          status: nextStatus,
          locationId: nextLocationId,
          ...(movingOffStation && unit.stationId ? { stationId: null } : {}),
          ...(input.note?.trim() ? { remark: input.note.trim() } : {}),
        },
      });

      if (locationChanged) {
        const fromBal = await tx.stockBalance.findUnique({
          where: {
            itemId_locationId: {
              itemId: unit.itemId,
              locationId: unit.locationId,
            },
          },
        });
        if (fromBal && fromBal.quantity > 0) {
          await applyStockDelta(tx, {
            itemId: unit.itemId,
            locationId: unit.locationId,
            delta: -1,
          });
        }
        await applyStockDelta(tx, {
          itemId: unit.itemId,
          locationId: nextLocationId,
          delta: 1,
        });
      }

      const movementType =
        nextStatus === ComponentStatus.SCRAPPED_RMA
          ? MovementType.SCRAP
          : locationChanged
            ? MovementType.TRANSFER
            : MovementType.ADJUSTMENT;

      await recordMovement(tx, {
        itemId: unit.itemId,
        componentUnitId: unit.id,
        fromLocationId: unit.locationId,
        toLocationId: nextLocationId,
        movementType,
        quantity: 1,
        referenceType: "BATCH_UPDATE",
        note:
          input.note?.trim() ||
          `Batch update${statusChanged ? ` -> ${nextStatus}` : ""}${
            targetLocation ? ` @ ${targetLocation.name}` : ""
          }`,
        performedById,
      });

      updatedCount += 1;
    }

    if (updatedCount > 0) {
      await recordAuditLog(tx, {
        entityType: "ComponentUnit",
        entityId: units[0].id,
        action: "BATCH_UPDATE",
        summary: `Batch updated ${updatedCount} unit(s)`,
        afterData: {
          unitCount: updatedCount,
          status: input.status ?? null,
          location: targetLocation?.name ?? null,
        },
        reason: input.note?.trim() || "Inventory batch status/location update",
        performedById,
      });
    }

    return { count: updatedCount };
  });
}

export async function updateStockUnit(
  input: z.infer<typeof updateUnitSchema>,
  performedById: string,
) {
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.componentUnit.findUnique({
        where: { id: input.id },
        include: {
          item: {
            select: {
              id: true,
              sku: true,
              name: true,
              model: true,
              unitPrice: true,
              saleCost: true,
            },
          },
        },
      });
      if (!existing) {
        throw new Error("Unit not found");
      }

      const nextSerial = input.serialNumber.trim();
      if (nextSerial !== existing.serialNumber) {
        const duplicate = await tx.componentUnit.findUnique({
          where: { serialNumber: nextSerial },
          select: { id: true },
        });
        if (duplicate) {
          throw new Error(`Serial number "${nextSerial}" already exists`);
        }
      }

      const targetLocation = await tx.location.findUnique({
        where: { id: input.locationId },
        select: { id: true, name: true },
      });
      if (!targetLocation) {
        throw new Error("Target location not found");
      }

      const locationChanged = input.locationId !== existing.locationId;
      const statusChanged = input.status !== existing.status;
      const movingOffStation =
        locationChanged ||
        input.status === ComponentStatus.IN_STOCK ||
        input.status === ComponentStatus.STAGED ||
        input.status === ComponentStatus.REFURBISHED ||
        input.status === ComponentStatus.SCRAPPED_RMA;

      const nextBuyPrice =
        input.unitPrice !== undefined
          ? normalizeUnitPrice(input.unitPrice)
          : undefined;
      const nextSaleCost =
        input.saleCost !== undefined
          ? normalizeUnitPrice(input.saleCost)
          : undefined;

      const updated = await tx.componentUnit.update({
        where: { id: existing.id },
        data: {
          serialNumber: nextSerial,
          model: input.model?.trim() || null,
          brand: input.brand?.trim() || null,
          cpu: input.cpu?.trim() || null,
          ram: input.ram?.trim() || null,
          storage: input.storage?.trim() || null,
          os: input.os?.trim() || null,
          barcode: input.barcode?.trim() || null,
          assetTag: input.assetTag?.trim() || null,
          status: input.status,
          locationId: input.locationId,
          remark: input.remark?.trim() || null,
          ...(nextBuyPrice !== undefined
            ? { purchasePrice: nextBuyPrice }
            : {}),
          ...(nextSaleCost !== undefined ? { saleCost: nextSaleCost } : {}),
          ...(movingOffStation && existing.stationId
            ? { stationId: null }
            : {}),
        },
      });

      if (nextBuyPrice !== undefined || nextSaleCost !== undefined) {
        await applyCatalogPriceUpdate(tx, {
          item: existing.item,
          rawNextPrice: nextBuyPrice,
          rawNextSaleCost: nextSaleCost,
          performedById,
          reason: input.remark?.trim() || null,
        });
      }

      if (locationChanged) {
        const fromBal = await tx.stockBalance.findUnique({
          where: {
            itemId_locationId: {
              itemId: existing.itemId,
              locationId: existing.locationId,
            },
          },
        });
        if (fromBal && fromBal.quantity > 0) {
          await applyStockDelta(tx, {
            itemId: existing.itemId,
            locationId: existing.locationId,
            delta: -1,
          });
        }
        await applyStockDelta(tx, {
          itemId: existing.itemId,
          locationId: input.locationId,
          delta: 1,
        });
      }

      if (statusChanged || locationChanged) {
        const movementType =
          input.status === ComponentStatus.SCRAPPED_RMA
            ? MovementType.SCRAP
            : locationChanged
              ? MovementType.TRANSFER
              : MovementType.ADJUSTMENT;

        await recordMovement(tx, {
          itemId: existing.itemId,
          componentUnitId: existing.id,
          fromLocationId: existing.locationId,
          toLocationId: input.locationId,
          movementType,
          quantity: 1,
          referenceType: "UNIT_EDIT",
          referenceId: nextSerial,
          note:
            input.remark?.trim() ||
            `Edited ${nextSerial}${statusChanged ? ` (${existing.status} -> ${input.status})` : ""}`,
          performedById,
        });
      }

      await recordAuditLog(tx, {
        entityType: "ComponentUnit",
        entityId: existing.id,
        action: "UNIT_UPDATED",
        summary: `Updated unit ${nextSerial} (${existing.item.name})`,
        beforeData: {
          serialNumber: existing.serialNumber,
          model: existing.model,
          status: existing.status,
          locationId: existing.locationId,
        },
        afterData: {
          serialNumber: updated.serialNumber,
          model: updated.model,
          status: updated.status,
          locationId: updated.locationId,
        },
        reason: "Edited unit from Stock Levels",
        performedById,
      });

      return updated;
    },
    { maxWait: 10000, timeout: 15000 },
  );
}

export async function deleteStockUnits(
  input: z.infer<typeof deleteUnitsSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const units = await tx.componentUnit.findMany({
      where: { id: { in: input.unitIds } },
      select: {
        id: true,
        itemId: true,
        locationId: true,
        serialNumber: true,
      },
    });
    if (units.length === 0) {
      throw new Error("No matching units found");
    }

    const unitIds = units.map((u) => u.id);
    const serials = units.map((u) => u.serialNumber);

    const tickets = await tx.serviceTicket.findMany({
      where: { componentUnitId: { in: unitIds } },
      select: { id: true },
    });
    const ticketIds = tickets.map((t) => t.id);

    await tx.replacementRecord.deleteMany({
      where: {
        OR: [
          { oldComponentId: { in: unitIds } },
          { newComponentId: { in: unitIds } },
          ...(ticketIds.length ? [{ serviceTicketId: { in: ticketIds } }] : []),
        ],
      },
    });

    await tx.repairPartUsage.deleteMany({
      where: {
        OR: [
          { componentUnitId: { in: unitIds } },
          ...(ticketIds.length ? [{ serviceTicketId: { in: ticketIds } }] : []),
        ],
      },
    });

    if (ticketIds.length > 0) {
      await tx.serviceTicket.deleteMany({
        where: { id: { in: ticketIds } },
      });
    }

    await tx.stockMovement.deleteMany({
      where: { componentUnitId: { in: unitIds } },
    });

    const decrements = new Map<
      string,
      { itemId: string; locationId: string; count: number }
    >();
    for (const u of units) {
      const key = `${u.itemId}:${u.locationId}`;
      const entry = decrements.get(key) ?? {
        itemId: u.itemId,
        locationId: u.locationId,
        count: 0,
      };
      entry.count += 1;
      decrements.set(key, entry);
    }

    for (const dec of decrements.values()) {
      const bal = await tx.stockBalance.findUnique({
        where: {
          itemId_locationId: { itemId: dec.itemId, locationId: dec.locationId },
        },
        select: { quantity: true },
      });
      if (bal && bal.quantity > 0) {
        await applyStockDelta(tx, {
          itemId: dec.itemId,
          locationId: dec.locationId,
          delta: -Math.min(bal.quantity, dec.count),
        });
      }
    }

    await tx.componentUnit.deleteMany({
      where: { id: { in: unitIds } },
    });

    await recordAuditLog(tx, {
      entityType: "ComponentUnit",
      entityId: units[0].itemId,
      action: "UNIT_DELETED",
      summary: `Deleted ${units.length} unit(s) from stock`,
      beforeData: { count: units.length, serials },
      reason: "Deleted from Stock Levels",
      performedById,
    });

    return { count: units.length };
  });
}

export async function clearBulkStock(
  input: z.infer<typeof clearBulkStockSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.itemCatalog.findUnique({
      where: { id: input.itemId },
      select: {
        id: true,
        sku: true,
        name: true,
        trackingMode: true,
        uom: true,
      },
    });
    if (!item) throw new Error("Item not found");
    if (item.trackingMode !== TrackingMode.BULK) {
      throw new Error("Only bulk items can be cleared here");
    }

    const nonZeroBalances = await tx.stockBalance.findMany({
      where: { itemId: item.id, quantity: { gt: 0 } },
      select: { locationId: true, quantity: true },
    });

    for (const bal of nonZeroBalances) {
      await applyStockDelta(tx, {
        itemId: item.id,
        locationId: bal.locationId,
        delta: -bal.quantity,
      });
      await recordMovement(tx, {
        itemId: item.id,
        fromLocationId: bal.locationId,
        movementType: MovementType.ADJUSTMENT,
        quantity: bal.quantity,
        referenceType: "CLEAR_STOCK",
        note: `Cleared ${bal.quantity} ${item.uom} from Stock Levels`,
        performedById,
      });
    }

    await recordAuditLog(tx, {
      entityType: "StockBalance",
      entityId: item.id,
      action: "BULK_STOCK_CLEARED",
      summary: `Cleared bulk stock for ${item.name} (${item.sku})`,
      beforeData: {
        clearedQty: nonZeroBalances.reduce((s, b) => s + b.quantity, 0),
      },
      reason: "Cleared from Stock Levels",
      performedById,
    });

    return { cleared: nonZeroBalances.reduce((s, b) => s + b.quantity, 0) };
  });
}

export async function getComponentTimeline(id: string) {
  return prisma.componentUnit.findUnique({
    where: { id },
    include: COMPONENT_DETAIL_INCLUDE,
  });
}

export async function getComponentBySerialOrId(serialOrId: string) {
  const decoded = decodeURIComponent(serialOrId).trim();
  return prisma.componentUnit.findFirst({
    where: {
      OR: [{ serialNumber: decoded }, { id: decoded }],
    },
    include: COMPONENT_DETAIL_INCLUDE,
  });
}
