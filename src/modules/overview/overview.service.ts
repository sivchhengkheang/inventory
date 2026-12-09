import {
  ComponentStatus,
  LocationType,
  TicketStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export async function getOverviewData(dateFilter?: { gte?: Date; lte?: Date }) {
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
        location: { type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] } },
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
            location: { type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] } },
          },
          select: { quantity: true },
        },
      },
      orderBy: { sku: "asc" },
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
          select: { serialNumber: true, item: { select: { sku: true } } },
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
          select: { serialNumber: true, item: { select: { sku: true } } },
        },
      },
      orderBy: { updatedAt: "asc" },
      take: 10,
    }),
    prisma.stockMovement.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      take: 8,
      include: {
        item: { select: { sku: true, name: true } },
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
  ]);

  const inStockBulk = bulkHqBalances._sum.quantity ?? 0;

  const lowStockSkus = catalogWithHq
    .map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      category: item.category,
      minStockLevel: item.minStockLevel,
      hqQuantity: item.balances.reduce((sum, b) => sum + b.quantity, 0),
    }))
    .filter((i) => i.minStockLevel > 0 && i.hqQuantity <= i.minStockLevel);

  const schoolHealth = schoolsRaw.map((s) => {
    const labComponents = s.locations.flatMap((l) => l.components);
    const bulkCount = s.locations.reduce(
      (sum, l) => sum + l.balances.reduce((bSum, b) => bSum + b.quantity, 0),
      0
    );
    const inRepairCount = labComponents.filter(
      (c) =>
        c.status === ComponentStatus.IN_REPAIR ||
        c.status === ComponentStatus.INSPECTING ||
        c.status === ComponentStatus.QC_TESTING ||
        c.status === ComponentStatus.IN_TRANSIT_IN
    ).length;

    return {
      id: s.id,
      name: s.name,
      province: s.province,
      labCount: s.locations.length,
      itemCount: labComponents.length + bulkCount,
      inRepairCount,
    };
  });

  const deployedSchoolsCount = schoolHealth.filter((s) => s.itemCount > 0).length;
  const deployedLabsCount = schoolsRaw.reduce(
    (sum, s) =>
      sum +
      s.locations.filter(
        (l) => l.components.length > 0 || l.balances.length > 0
      ).length,
    0
  );

  return {
    stats: {
      inStockUnits,
      inStockBulk,
      allocatedUnits,
      deployedSchoolsCount,
      deployedLabsCount,
      openTicketsCount,
      lowStockCount: lowStockSkus.length,
    },
    pendingInspection,
    needSchoolNotice,
    lowStockSkus,
    recentMovements,
    schoolHealth,
  };
}
