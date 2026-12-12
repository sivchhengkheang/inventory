import {
  ComponentStatus,
  MovementType,
  StationStatus,
  TicketStatus,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isWarrantyActive } from "@/lib/warranty";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import type { collectFaultySchema } from "@/modules/service/service.schema";
import type { z } from "zod";

export async function collectFaultyComponent(
  input: z.infer<typeof collectFaultySchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const unit = await tx.componentUnit.findUnique({
      where: { id: input.componentUnitId },
      include: {
        location: true,
        station: true,
      },
    });

    if (!unit) throw new Error("Component not found");
    if (unit.status !== ComponentStatus.DEPLOYED) {
      throw new Error("Only deployed components can be collected from schools");
    }
    if (!unit.location.schoolId) {
      throw new Error("Component is not currently located at a school");
    }

    const bench = await getSystemLocation(tx, "HQ-BENCH");
    const fromLocationId = unit.locationId;
    const schoolId = unit.location.schoolId;
    const stationId = unit.stationId;

    const ticketNo = `SRV-${new Date()
      .toISOString()
      .slice(2, 10)
      .replaceAll("-", "")}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    if (stationId) {
      await tx.labStation.update({
        where: { id: stationId },
        data: { status: StationStatus.INCOMPLETE },
      });
    }

    await tx.componentUnit.update({
      where: { id: unit.id },
      data: {
        status: ComponentStatus.INSPECTING,
        locationId: bench.id,
        stationId: null,
      },
    });

    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: fromLocationId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: bench.id,
      delta: 1,
    });

    const warrantyEligible = isWarrantyActive(unit.warrantyEnd);

    const ticket = await tx.serviceTicket.create({
      data: {
        ticketNo,
        schoolId,
        stationId,
        componentUnitId: unit.id,
        reportedIssue: input.reportedIssue,
        warrantyEligible,
        status: TicketStatus.COLLECTED,
        createdById: staffId,
      },
    });

    await recordMovement(tx, {
      itemId: unit.id ? unit.itemId : unit.itemId,
      componentUnitId: unit.id,
      fromLocationId,
      toLocationId: bench.id,
      movementType: MovementType.COLLECT_IN,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: input.reportedIssue,
      performedById: staffId,
    });

    return ticket;
  });
}

export async function listServiceTickets(dateFilter?: {
  gte?: Date;
  lte?: Date;
}) {
  return prisma.serviceTicket.findMany({
    where: dateFilter ? { collectedAt: dateFilter } : undefined,
    include: {
      school: { select: { id: true, name: true } },
      station: { select: { id: true, stationCode: true } },
      componentUnit: {
        select: {
          id: true,
          itemId: true,
          serialNumber: true,
          warrantyEnd: true,
          item: { select: { sku: true, name: true } },
        },
      },
      technician: { select: { name: true } },
    },
    orderBy: [{ status: "asc" }, { collectedAt: "desc" }],
    take: 150,
  });
}

export async function getServiceTicketDetail(id: string) {
  const ticket = await prisma.serviceTicket.findUnique({
    where: { id },
    include: {
      school: {
        select: {
          id: true,
          name: true,
          focalPerson: true,
          phone: true,
        },
      },
      station: {
        select: {
          id: true,
          stationCode: true,
        },
      },
      componentUnit: {
        select: {
          id: true,
          itemId: true,
          serialNumber: true,
          status: true,
          warrantyStart: true,
          warrantyEnd: true,
          item: { select: { id: true, sku: true, name: true } },
          founder: { select: { name: true } },
        },
      },
      technician: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true } },
      partUsages: {
        include: {
          item: { select: { sku: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      replacement: {
        include: {
          newComponent: {
            select: {
              id: true,
              serialNumber: true,
              item: { select: { sku: true, name: true } },
            },
          },
          oldComponent: {
            select: { id: true, serialNumber: true },
          },
        },
      },
    },
  });

  if (!ticket) return null;

  const [bulkSpareParts, replacementCandidates] = await Promise.all([
    prisma.itemCatalog.findMany({
      where: { trackingMode: "BULK" },
      include: {
        balances: {
          where: { location: { code: "HQ-STOCK" } },
          select: { quantity: true },
        },
      },
      orderBy: { sku: "asc" },
    }),
    prisma.componentUnit.findMany({
      where: {
        itemId: ticket.componentUnit.itemId,
        status: ComponentStatus.IN_STOCK,
      },
      select: {
        id: true,
        serialNumber: true,
        location: { select: { name: true } },
      },
      orderBy: { serialNumber: "asc" },
      take: 100,
    }),
  ]);

  return {
    ticket: {
      ...ticket,
      partUsages: ticket.partUsages.map((p) => ({
        ...p,
        unitCost: p.unitCost ? p.unitCost.toString() : null,
      })),
    },
    bulkSpareParts: bulkSpareParts.map((b) => ({
      id: b.id,
      sku: b.sku,
      name: b.name,
      hqQuantity: b.balances[0]?.quantity ?? 0,
    })),
    replacementCandidates,
  };
}

export async function getCollectFormData() {
  return prisma.componentUnit.findMany({
    where: { status: ComponentStatus.DEPLOYED },
    select: {
      id: true,
      serialNumber: true,
      item: { select: { sku: true, name: true } },
      location: {
        select: {
          name: true,
          school: { select: { id: true, name: true } },
        },
      },
      station: { select: { stationCode: true } },
    },
    orderBy: { serialNumber: "asc" },
    take: 300,
  });
}
