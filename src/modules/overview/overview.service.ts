import {
  ComponentStatus,
  LocationType,
  MovementType,
  PurchaseOrderStatus,
  TicketStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { formatCategoryLabel } from "@/lib/categories";
import { startOfDay, type ResolvedDateRange } from "@/lib/date-range";
import { prisma } from "@/lib/prisma";
import { summarizeDeploymentsByYear } from "@/lib/year-group";
import { buildMovementTrendSeries } from "@/modules/overview/overview-helpers";

export interface CategoryStockBreakdown {
  key: string;
  categoryCode: string;
  label: string;
  serializedCount: number;
  bulkCount: number;
  totalCount: number;
}

export async function getOverviewData(
  dateFilter?: { gte?: Date; lte?: Date },
  resolvedRange: Pick<ResolvedDateRange, "preset" | "from" | "to"> = {
    preset: "all",
  },
) {
  const now = new Date();
  const weekAgo = startOfDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6),
  );

  const [
    inStockUnits,
    allocatedUnits,
    bulkHqBalances,
    openTicketsCount,
    catalogWithHq,
    pendingInspection,
    needSchoolNotice,
    recentMovements,
    schoolsRaw,
    stockInWeekAgg,
    deployOutWeekAgg,
    ticketsThisWeek,
    openPoItems,
    trendMovements,
    deploymentsForYearSummary,
  ] = await Promise.all([
    prisma.componentUnit.count({
      where: {
        status: { in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED] },
      },
    }),
    prisma.componentUnit.count({
      where: {
        status: {
          in: [ComponentStatus.DEPLOYED, ComponentStatus.IN_TRANSIT_OUT],
        },
      },
    }),
    prisma.stockBalance.aggregate({
      _sum: { quantity: true },
      where: {
        location: {
          type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] },
        },
        item: { trackingMode: TrackingMode.BULK },
      },
    }),
    prisma.serviceTicket.count({
      where: {
        status: { not: TicketStatus.CLOSED },
        ...(dateFilter ? { collectedAt: dateFilter } : {}),
      },
    }),
    prisma.itemCatalog.findMany({
      include: {
        balances: {
          where: {
            location: {
              type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] },
            },
          },
          select: { quantity: true },
        },
        components: {
          where: {
            status: {
              in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED],
            },
          },
          select: { id: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.serviceTicket.findMany({
      where: {
        status: { in: [TicketStatus.COLLECTED, TicketStatus.INSPECTING] },
        decision: "PENDING",
        ...(dateFilter ? { collectedAt: dateFilter } : {}),
      },
      include: {
        school: { select: { name: true } },
        componentUnit: {
          select: { serialNumber: true, item: { select: { name: true } } },
        },
      },
      orderBy: { collectedAt: "asc" },
      take: 10,
    }),
    prisma.serviceTicket.findMany({
      where: {
        decision: { not: "PENDING" },
        schoolNotifiedAt: null,
        status: { not: TicketStatus.CLOSED },
        ...(dateFilter ? { collectedAt: dateFilter } : {}),
      },
      include: {
        school: { select: { name: true } },
        componentUnit: {
          select: { serialNumber: true, item: { select: { name: true } } },
        },
      },
      orderBy: { updatedAt: "asc" },
      take: 10,
    }),
    prisma.stockMovement.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      take: 50,
      include: {
        item: { select: { id: true, name: true } },
        componentUnit: { select: { id: true, serialNumber: true } },
        fromLocation: { select: { name: true } },
        toLocation: { select: { name: true } },
        performedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.school.findMany({
      select: {
        id: true,
        name: true,
        province: true,
        locations: {
          where: { type: LocationType.SCHOOL_LAB },
          select: {
            id: true,
            components: {
              where: { status: { not: ComponentStatus.SCRAPPED_RMA } },
              select: { status: true },
            },
            balances: {
              where: {
                quantity: { gt: 0 },
                item: { trackingMode: TrackingMode.BULK },
              },
              select: { quantity: true },
            },
          },
        },
      },
      orderBy: { name: "asc" },
      take: 8,
    }),
    prisma.stockMovement.aggregate({
      _sum: { quantity: true },
      where: {
        movementType: { in: [MovementType.IN, MovementType.SALVAGE_IN] },
        createdAt: { gte: weekAgo },
      },
    }),
    prisma.stockMovement.aggregate({
      _sum: { quantity: true },
      where: {
        movementType: {
          in: [MovementType.DEPLOY_OUT, MovementType.WARRANTY_REPLACE_OUT],
        },
        createdAt: { gte: weekAgo },
      },
    }),
    prisma.serviceTicket.count({
      where: { collectedAt: { gte: weekAgo } },
    }),
    prisma.purchaseOrderItem.findMany({
      where: {
        purchaseOrder: {
          status: {
            in: [PurchaseOrderStatus.ORDERED, PurchaseOrderStatus.PARTIAL],
          },
        },
      },
      select: {
        itemId: true,
        orderedQty: true,
        receivedQty: true,
      },
    }),
    prisma.stockMovement.findMany({
      where: {
        movementType: {
          in: [
            MovementType.IN,
            MovementType.SALVAGE_IN,
            MovementType.DEPLOY_OUT,
            MovementType.WARRANTY_REPLACE_OUT,
          ],
        },
        ...(dateFilter ? { createdAt: dateFilter } : {}),
      },
      select: {
        movementType: true,
        quantity: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.deployment.findMany({
      where: { cancelledAt: null },
      select: {
        handoverDate: true,
        allocationType: true,
        stationCount: true,
        setCount: true,
        serverSetCount: true,
        totalAmount: true,
        cancelledAt: true,
        _count: { select: { components: true } },
      },
      orderBy: { handoverDate: "desc" },
    }),
  ]);

  const inStockBulk = bulkHqBalances._sum.quantity ?? 0;

  const onOrderByItem = new Map<string, number>();
  for (const poLine of openPoItems) {
    const remaining = Math.max(0, poLine.orderedQty - poLine.receivedQty);
    if (remaining > 0) {
      onOrderByItem.set(
        poLine.itemId,
        (onOrderByItem.get(poLine.itemId) ?? 0) + remaining,
      );
    }
  }

  const categoryMap = new Map<string, CategoryStockBreakdown>();
  const lowStockSkus: Array<{
    id: string;
    name: string;
    category: string;
    minStockLevel: number;
    hqQuantity: number;
    onOrderQty: number;
  }> = [];

  for (const item of catalogWithHq) {
    const isSerialized = item.trackingMode === TrackingMode.SERIALIZED;
    const serializedCount = isSerialized ? item.components.length : 0;
    const bulkCount = isSerialized
      ? 0
      : item.balances.reduce((sum, b) => sum + b.quantity, 0);
    const hqQuantity = isSerialized ? serializedCount : bulkCount;

    if (item.minStockLevel > 0 && hqQuantity <= item.minStockLevel) {
      lowStockSkus.push({
        id: item.id,
        name: item.name,
        category: item.category,
        minStockLevel: item.minStockLevel,
        hqQuantity,
        onOrderQty: onOrderByItem.get(item.id) ?? 0,
      });
    }

    const label =
      item.categoryLabel?.trim() || formatCategoryLabel(item.category);
    const key = label.toLowerCase();
    const existing = categoryMap.get(key) ?? {
      key,
      categoryCode: item.category,
      label,
      serializedCount: 0,
      bulkCount: 0,
      totalCount: 0,
    };
    existing.serializedCount += serializedCount;
    existing.bulkCount += bulkCount;
    existing.totalCount += hqQuantity;
    categoryMap.set(key, existing);
  }

  const categoryBreakdown = Array.from(categoryMap.values())
    .filter((c) => c.totalCount > 0)
    .sort((a, b) => b.totalCount - a.totalCount);

  const lowStockOnOrderCount = lowStockSkus.filter(
    (s) => s.onOrderQty > 0,
  ).length;

  const schoolHealth = schoolsRaw.map((s) => {
    const labComponents = s.locations.flatMap((l) => l.components);
    const bulkCount = s.locations.reduce(
      (sum, l) => sum + l.balances.reduce((bSum, b) => bSum + b.quantity, 0),
      0,
    );
    const inRepairCount = labComponents.filter(
      (c) =>
        c.status === ComponentStatus.IN_REPAIR ||
        c.status === ComponentStatus.INSPECTING ||
        c.status === ComponentStatus.QC_TESTING ||
        c.status === ComponentStatus.IN_TRANSIT_IN,
    ).length;
    const itemCount = labComponents.length + bulkCount;

    return {
      id: s.id,
      name: s.name,
      province: s.province,
      labCount: s.locations.length,
      itemCount,
      healthyCount: Math.max(0, itemCount - inRepairCount),
      inRepairCount,
    };
  });

  const deployedSchoolsCount = schoolHealth.filter((s) => s.itemCount > 0).length;
  const deployedLabsCount = schoolsRaw.reduce(
    (sum, s) =>
      sum +
      s.locations.filter(
        (l) => l.components.length > 0 || l.balances.length > 0,
      ).length,
    0,
  );

  const movementTrend = buildMovementTrendSeries(
    trendMovements,
    resolvedRange,
    now,
  );

  const yearlyDeployments = summarizeDeploymentsByYear(
    deploymentsForYearSummary.map((d) => ({
      handoverDate: d.handoverDate,
      allocationType: d.allocationType,
      stationCount: d.stationCount,
      setCount: d.setCount,
      serverSetCount: d.serverSetCount,
      totalAmount: d.totalAmount,
      cancelledAt: d.cancelledAt,
      _count: d._count,
    })),
  );

  return {
    serverNow: now.toISOString(),
    stats: {
      inStockUnits,
      inStockBulk,
      allocatedUnits,
      deployedSchoolsCount,
      deployedLabsCount,
      openTicketsCount,
      lowStockCount: lowStockSkus.length,
      stockInThisWeek: stockInWeekAgg._sum.quantity ?? 0,
      deployedThisWeek: deployOutWeekAgg._sum.quantity ?? 0,
      ticketsThisWeek,
      lowStockOnOrderCount,
    },
    pendingInspection,
    needSchoolNotice,
    lowStockSkus,
    recentMovements,
    schoolHealth,
    categoryBreakdown,
    movementTrend,
    yearlyDeployments,
  };
}
