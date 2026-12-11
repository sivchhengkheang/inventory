import { ComponentStatus, ItemCategory, TrackingMode } from "@/generated/prisma/client";
import { formatCategoryLabel, normalizeCategoryCode } from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import { recordAuditLog, type AuditTx } from "@/modules/audit/audit.service";
import type {
  createCatalogItemSchema,
  updateCatalogItemSchema,
  updateCatalogPricesSchema,
} from "@/modules/catalog/catalog.schema";
import type { z } from "zod";

export function normalizeUnitPrice(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error("Price must be a valid non-negative number");
  }
  return parsed.toFixed(2);
}

function formatAuditPrice(value: string | null): string {
  return value !== null ? `$${value}` : "unset";
}

/** Updates a catalog item's Price (get-in) and/or Sale Cost and logs changed values to Activity Audit. */
export async function applyCatalogPriceUpdate(
  tx: AuditTx,
  params: {
    item: {
      id: string;
      name: string;
      model: string | null;
      unitPrice: { toString(): string } | string | null;
      saleCost?: { toString(): string } | string | null;
    };
    rawNextPrice?: string | null;
    rawNextSaleCost?: string | null;
    performedById: string;
    reason?: string | null;
    skipDbUpdate?: boolean;
  }
): Promise<boolean> {
  const prevPrice = normalizeUnitPrice(
    params.item.unitPrice ? params.item.unitPrice.toString() : null
  );
  const nextPrice =
    params.rawNextPrice !== undefined
      ? normalizeUnitPrice(params.rawNextPrice)
      : prevPrice;

  const prevSaleCost = normalizeUnitPrice(
    params.item.saleCost ? params.item.saleCost.toString() : null
  );
  const nextSaleCost =
    params.rawNextSaleCost !== undefined
      ? normalizeUnitPrice(params.rawNextSaleCost)
      : prevSaleCost;

  const priceChanged = params.rawNextPrice !== undefined && prevPrice !== nextPrice;
  const costChanged =
    params.rawNextSaleCost !== undefined && prevSaleCost !== nextSaleCost;

  if (!priceChanged && !costChanged) return false;

  if (!params.skipDbUpdate) {
    await tx.itemCatalog.update({
      where: { id: params.item.id },
      data: {
        ...(priceChanged ? { unitPrice: nextPrice } : {}),
        ...(costChanged ? { saleCost: nextSaleCost } : {}),
      },
    });
  }

  const parts: string[] = [];
  const beforeData: Record<string, string> = {};
  const afterData: Record<string, string> = {};

  if (priceChanged) {
    parts.push(`Price: ${formatAuditPrice(prevPrice)} -> ${formatAuditPrice(nextPrice)}`);
    beforeData.Price = prevPrice ?? "—";
    afterData.Price = nextPrice ?? "—";
  }
  if (costChanged) {
    parts.push(
      `Cost: ${formatAuditPrice(prevSaleCost)} -> ${formatAuditPrice(nextSaleCost)}`
    );
    beforeData.Cost = prevSaleCost ?? "—";
    afterData.Cost = nextSaleCost ?? "—";
  }

  const action =
    priceChanged && costChanged
      ? "PRICE_COST_UPDATE"
      : costChanged
        ? "COST_UPDATE"
        : "PRICE_UPDATE";

  await recordAuditLog(tx, {
    entityType: "ItemCatalog",
    entityId: params.item.id,
    action,
    summary: `Updated ${params.item.name}${params.item.model ? ` (${params.item.model})` : ""} · ${parts.join(" · ")}`,
    beforeData,
    afterData,
    reason: params.reason?.trim() || null,
    performedById: params.performedById,
  });

  return true;
}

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
            in: [
              ComponentStatus.IN_STOCK,
              ComponentStatus.REFURBISHED,
              ComponentStatus.DEPLOYED,
              ComponentStatus.IN_TRANSIT_OUT,
            ],
          },
        },
        select: {
          status: true,
          purchasePrice: true,
          saleCost: true,
          deployment: { select: { unitPrice: true } },
        },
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
      const bulkDeployedQuantity = item.balances
        .filter(
          (b) =>
            b.location.type === "SCHOOL_LAB" || b.location.type === "ALLOCATED"
        )
        .reduce((sum, b) => sum + b.quantity, 0);
      const hqComponents = item.components.filter(
        (c) =>
          c.status === ComponentStatus.IN_STOCK ||
          c.status === ComponentStatus.REFURBISHED
      );
      const deployedComponents = item.components.filter(
        (c) =>
          c.status === ComponentStatus.DEPLOYED ||
          c.status === ComponentStatus.IN_TRANSIT_OUT
      );
      const hqQuantity =
        item.trackingMode === TrackingMode.SERIALIZED
          ? hqComponents.length
          : bulkHqQuantity;
      const deployedQuantity =
        item.trackingMode === TrackingMode.SERIALIZED
          ? deployedComponents.length
          : bulkDeployedQuantity;

      const defaultUnitPrice = item.unitPrice ? Number(item.unitPrice) : null;
      const defaultSaleCost = item.saleCost ? Number(item.saleCost) : null;
      let totalDeployedProfitLoss: number | null = null;
      let latestUnitSaleCost: string | null = null;

      if (deployedQuantity > 0) {
        if (item.trackingMode === TrackingMode.SERIALIZED) {
          let profitSum = 0;
          let hasComparable = false;
          for (const unit of deployedComponents) {
            const buy = unit.purchasePrice
              ? Number(unit.purchasePrice)
              : defaultUnitPrice;
            const saleRaw =
              unit.saleCost?.toString() ??
              unit.deployment?.unitPrice?.toString() ??
              item.saleCost?.toString() ??
              null;
            if (saleRaw && !latestUnitSaleCost) {
              latestUnitSaleCost = saleRaw;
            }
            const sale = saleRaw !== null ? Number(saleRaw) : null;
            if (buy !== null && sale !== null) {
              profitSum += sale - buy;
              hasComparable = true;
            }
          }
          totalDeployedProfitLoss = hasComparable ? profitSum : null;
        } else if (defaultUnitPrice !== null && defaultSaleCost !== null) {
          totalDeployedProfitLoss =
            (defaultSaleCost - defaultUnitPrice) * deployedQuantity;
        }
      }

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
        saleCost: item.saleCost
          ? item.saleCost.toString()
          : deployedQuantity > 0
            ? latestUnitSaleCost
            : null,
        model: item.model,
        cpu: item.cpu,
        ram: item.ram,
        storage: item.storage,
        os: item.os,
        specs: item.specs,
        serialPrefix: item.serialPrefix,
        hqQuantity,
        deployedQuantity,
        deployedProfitLoss: totalDeployedProfitLoss,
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
      unitPrice: normalizeUnitPrice(input.unitPrice),
      saleCost: normalizeUnitPrice(input.saleCost),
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
  input: z.infer<typeof updateCatalogItemSchema>,
  performedById?: string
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
  const nextPrice = normalizeUnitPrice(input.unitPrice);
  const nextSaleCost =
    input.saleCost !== undefined
      ? normalizeUnitPrice(input.saleCost)
      : existing.saleCost
        ? existing.saleCost.toString()
        : null;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.itemCatalog.update({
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
        unitPrice: nextPrice,
        saleCost: nextSaleCost,
        model: input.model?.trim() || null,
        cpu: input.cpu?.trim() || null,
        ram: input.ram?.trim() || null,
        storage: input.storage?.trim() || null,
        os: input.os?.trim() || null,
        specs: input.specs?.trim() || null,
        serialPrefix: input.serialPrefix?.trim() || null,
      },
    });

    if (performedById) {
      await applyCatalogPriceUpdate(tx, {
        item: {
          id: updated.id,
          name: updated.name,
          model: updated.model,
          unitPrice: existing.unitPrice,
          saleCost: existing.saleCost,
        },
        rawNextPrice: nextPrice,
        rawNextSaleCost: input.saleCost !== undefined ? nextSaleCost : undefined,
        performedById,
        skipDbUpdate: true,
      });
    }

    return updated;
  }, { maxWait: 10000, timeout: 15000 });
}

/** Updates one or more catalog item Prices and/or Sale Costs individually and logs changes to Activity Audit. */
export async function updateCatalogPrices(
  input: z.infer<typeof updateCatalogPricesSchema>,
  performedById: string
): Promise<{ updatedCount: number }> {
  const deduped = new Map<
    string,
    { unitPrice?: string | null; saleCost?: string | null }
  >();
  for (const entry of input.items) {
    deduped.set(entry.id, {
      ...(entry.unitPrice !== undefined
        ? { unitPrice: normalizeUnitPrice(entry.unitPrice) }
        : {}),
      ...(entry.saleCost !== undefined
        ? { saleCost: normalizeUnitPrice(entry.saleCost) }
        : {}),
    });
  }
  const targetIds = Array.from(deduped.keys());
  const reason = input.reason?.trim() || null;

  return prisma.$transaction(async (tx) => {
    const existingItems = await tx.itemCatalog.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, name: true, model: true, unitPrice: true, saleCost: true },
    });

    const itemMap = new Map(existingItems.map((item) => [item.id, item]));
    for (const id of targetIds) {
      if (!itemMap.has(id)) {
        throw new Error("One or more selected products could not be found");
      }
    }

    let updatedCount = 0;
    for (const [id, patch] of deduped.entries()) {
      const changed = await applyCatalogPriceUpdate(tx, {
        item: itemMap.get(id)!,
        rawNextPrice: patch.unitPrice,
        rawNextSaleCost: patch.saleCost,
        performedById,
        reason,
      });
      if (changed) updatedCount += 1;
    }

    return { updatedCount };
  }, { maxWait: 10000, timeout: 15000 });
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
