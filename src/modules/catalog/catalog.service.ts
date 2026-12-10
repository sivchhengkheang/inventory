import { ComponentStatus, ItemCategory, TrackingMode } from "@/generated/prisma/client";
import { formatCategoryLabel, normalizeCategoryCode } from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import type {
  createCatalogItemSchema,
  updateCatalogItemSchema,
} from "@/modules/catalog/catalog.schema";
import type { z } from "zod";

const KNOWN_ITEM_CATEGORIES = new Set<string>(Object.values(ItemCategory));

/** Maps any category code (built-in enum or custom lookup) to ItemCategory + categoryLabel. */
export function resolveCatalogCategory(
  categoryCode: string,
  categoryLabel?: string | null
): { category: ItemCategory; categoryLabel: string | null } {
  const normalized = normalizeCategoryCode(categoryCode);
  if (KNOWN_ITEM_CATEGORIES.has(normalized)) {
    return {
      category: normalized as ItemCategory,
      categoryLabel: null,
    };
  }
  return {
    category: ItemCategory.OTHER,
    categoryLabel: categoryLabel?.trim() || formatCategoryLabel(categoryCode),
  };
}

export async function listCatalogItems() {
  const items = await prisma.itemCatalog.findMany({
    include: {
      balances: {
        select: { quantity: true, location: { select: { type: true } } },
      },
      components: {
        where: {
          status: {
            in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED],
          },
        },
        select: { id: true },
      },
      _count: {
        select: {
          components: true,
          movements: true,
          partUsages: true,
          purchaseOrderItems: true,
          stocktakeEntries: true,
        },
      },
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return {
    items: items.map((item) => {
      const bulkHqQuantity = item.balances
        .filter(
          (b) =>
            b.location.type === "HQ_STOCK" || b.location.type === "REFURBISHED"
        )
        .reduce((sum, b) => sum + b.quantity, 0);
      const hqQuantity =
        item.trackingMode === TrackingMode.SERIALIZED
          ? item.components.length
          : bulkHqQuantity;
      const totalBalance = item.balances.reduce((sum, b) => sum + b.quantity, 0);
      const hasHistory =
        (item.trackingMode === TrackingMode.BULK && totalBalance > 0) ||
        item._count.components > 0 ||
        item._count.movements > 0 ||
        item._count.partUsages > 0 ||
        item._count.purchaseOrderItems > 0 ||
        item._count.stocktakeEntries > 0;

      return {
        id: item.id,
        sku: item.sku,
        name: item.name,
        category: item.category,
        categoryLabel: item.categoryLabel,
        brand: item.brand,
        trackingMode: item.trackingMode,
        uom: item.uom,
        minStockLevel: item.minStockLevel,
        unitCost: item.unitCost ? item.unitCost.toString() : null,
        unitPrice: item.unitPrice ? item.unitPrice.toString() : null,
        model: item.model,
        cpu: item.cpu,
        ram: item.ram,
        storage: item.storage,
        os: item.os,
        specs: item.specs,
        serialPrefix: item.serialPrefix,
        hqQuantity,
        hasSerialUnits: item._count.components > 0,
        canDelete: !hasHistory,
      };
    }),
  };
}

export async function createCatalogItem(
  input: z.infer<typeof createCatalogItemSchema>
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

  const autoSku =
    requestedSku ||
    `KMP-${normalizeCategoryCode(name).slice(0, 10)}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`;

  const resolvedCategory = resolveCatalogCategory(
    input.category,
    input.categoryLabel
  );

  return prisma.itemCatalog.create({
    data: {
      sku: autoSku,
      name,
      category: resolvedCategory.category,
      categoryLabel: resolvedCategory.categoryLabel,
      brand: input.brand?.trim() || null,
      trackingMode: input.trackingMode,
      uom: input.uom.trim() || "pcs",
      minStockLevel: input.minStockLevel,
      unitCost: input.unitCost?.trim() || null,
      unitPrice: input.unitPrice?.trim() || null,
      model: input.model?.trim() || null,
      cpu: input.cpu?.trim() || null,
      ram: input.ram?.trim() || null,
      storage: input.storage?.trim() || null,
      os: input.os?.trim() || null,
      specs: input.specs?.trim() || null,
      serialPrefix: input.serialPrefix?.trim() || null,
    },
  });
}

export async function updateCatalogItem(
  input: z.infer<typeof updateCatalogItemSchema>
) {
  const existing = await prisma.itemCatalog.findUnique({
    where: { id: input.id },
    include: { _count: { select: { components: true } } },
  });
  if (!existing) {
    throw new Error("Item not found");
  }

  const name = input.name.trim();
  const requestedSku = input.sku?.trim().toUpperCase() || existing.sku;

  const duplicate = await prisma.itemCatalog.findFirst({
    where: {
      id: { not: input.id },
      OR: [
        { name: { equals: name, mode: "insensitive" } },
        { sku: { equals: requestedSku, mode: "insensitive" } },
      ],
    },
  });
  if (duplicate) {
    throw new Error(`Item "${duplicate.name}" (${duplicate.sku}) already exists`);
  }

  if (
    existing._count.components > 0 &&
    existing.trackingMode !== input.trackingMode
  ) {
    throw new Error("Item already has S/N units; tracking mode cannot be changed");
  }

  const resolvedCategory = resolveCatalogCategory(
    input.category,
    input.categoryLabel
  );

  return prisma.itemCatalog.update({
    where: { id: input.id },
    data: {
      sku: requestedSku,
      name,
      category: resolvedCategory.category,
      categoryLabel: resolvedCategory.categoryLabel,
      brand: input.brand?.trim() || null,
      trackingMode: input.trackingMode,
      uom: input.uom.trim() || "pcs",
      minStockLevel: input.minStockLevel,
      unitCost: input.unitCost?.trim() || null,
      unitPrice: input.unitPrice?.trim() || null,
      model: input.model?.trim() || null,
      cpu: input.cpu?.trim() || null,
      ram: input.ram?.trim() || null,
      storage: input.storage?.trim() || null,
      os: input.os?.trim() || null,
      specs: input.specs?.trim() || null,
      serialPrefix: input.serialPrefix?.trim() || null,
    },
  });
}

export async function deleteCatalogItem(id: string, force = false) {
  const existing = await prisma.itemCatalog.findUnique({
    where: { id },
    include: {
      balances: { where: { quantity: { gt: 0 } }, select: { quantity: true } },
      _count: {
        select: {
          components: true,
          movements: true,
          partUsages: true,
          purchaseOrderItems: true,
          stocktakeEntries: true,
        },
      },
    },
  });
  if (!existing) {
    throw new Error("Item not found");
  }

  const hasDependencies =
    existing.balances.length > 0 ||
    existing._count.components > 0 ||
    existing._count.movements > 0 ||
    existing._count.partUsages > 0 ||
    existing._count.purchaseOrderItems > 0 ||
    existing._count.stocktakeEntries > 0;

  if (hasDependencies && !force) {
    throw new Error("Cannot delete — item has stock or movement history");
  }

  return prisma.$transaction(async (tx) => {
    if (hasDependencies) {
      const units = await tx.componentUnit.findMany({
        where: { itemId: id },
        select: { id: true },
      });
      const unitIds = units.map((u) => u.id);

      const tickets = unitIds.length
        ? await tx.serviceTicket.findMany({
            where: { componentUnitId: { in: unitIds } },
            select: { id: true },
          })
        : [];
      const ticketIds = tickets.map((t) => t.id);

      await tx.replacementRecord.deleteMany({
        where: {
          OR: [
            ...(unitIds.length
              ? [
                  { oldComponentId: { in: unitIds } },
                  { newComponentId: { in: unitIds } },
                ]
              : []),
            ...(ticketIds.length
              ? [{ serviceTicketId: { in: ticketIds } }]
              : []),
          ],
        },
      });

      await tx.repairPartUsage.deleteMany({
        where: {
          OR: [
            { itemId: id },
            ...(unitIds.length
              ? [{ componentUnitId: { in: unitIds } }]
              : []),
            ...(ticketIds.length
              ? [{ serviceTicketId: { in: ticketIds } }]
              : []),
          ],
        },
      });

      if (ticketIds.length) {
        await tx.serviceTicket.deleteMany({
          where: { id: { in: ticketIds } },
        });
      }

      await tx.stockMovement.deleteMany({
        where: {
          OR: [
            { itemId: id },
            ...(unitIds.length
              ? [{ componentUnitId: { in: unitIds } }]
              : []),
          ],
        },
      });

      await tx.purchaseOrderItem.deleteMany({ where: { itemId: id } });
      await tx.stocktakeEntry.deleteMany({ where: { itemId: id } });
      if (unitIds.length) {
        await tx.componentUnit.deleteMany({ where: { id: { in: unitIds } } });
      }
    }

    await tx.stockBalance.deleteMany({ where: { itemId: id } });
    return tx.itemCatalog.delete({ where: { id } });
  });
}
