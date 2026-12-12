import {
  ComponentStatus,
  MovementType,
  StationStatus,
  TicketStatus,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import type { replaceWithNewSchema } from "@/modules/service/service.schema";
import type { z } from "zod";

export async function replaceWithNewComponent(
  input: z.infer<typeof replaceWithNewSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
      include: {
        componentUnit: true,
        station: true,
      },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED) {
      throw new Error("Ticket is already closed");
    }

    const oldUnit = ticket.componentUnit;
    const newUnit = await tx.componentUnit.findUnique({
      where: { id: input.newComponentId },
    });
    if (!newUnit) throw new Error("Replacement component not found");
    if (newUnit.status !== ComponentStatus.IN_STOCK) {
      throw new Error("Replacement unit must be IN_STOCK");
    }
    if (newUnit.itemId !== oldUnit.itemId) {
      throw new Error("Replacement unit must match the faulty item SKU");
    }

    const scrapLoc = await getSystemLocation(tx, "HQ-SCRAP");
    const oldLocId = oldUnit.locationId;
    const newSourceLocId = newUnit.locationId;

    // 1. Move faulty old unit to Scrap / RMA
    await tx.componentUnit.update({
      where: { id: oldUnit.id },
      data: {
        status: ComponentStatus.SCRAPPED_RMA,
        locationId: scrapLoc.id,
        stationId: null,
      },
    });

    await applyStockDelta(tx, {
      itemId: oldUnit.itemId,
      locationId: oldLocId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: oldUnit.itemId,
      locationId: scrapLoc.id,
      delta: 1,
    });

    await recordMovement(tx, {
      itemId: oldUnit.itemId,
      componentUnitId: oldUnit.id,
      fromLocationId: oldLocId,
      toLocationId: scrapLoc.id,
      movementType: MovementType.SCRAP,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: `Replaced by ${newUnit.serialNumber}`,
      performedById: staffId,
    });

    // 2. Deploy brand-new replacement unit to the School Lab & Station
    const targetLocationId = ticket.station?.locationId ?? scrapLoc.id;

    await tx.componentUnit.update({
      where: { id: newUnit.id },
      data: {
        status: ticket.station
          ? ComponentStatus.DEPLOYED
          : ComponentStatus.IN_TRANSIT_OUT,
        locationId: targetLocationId,
        stationId: ticket.station?.id ?? null,
        founderId: oldUnit.founderId,
        deploymentId: oldUnit.deploymentId,
        warrantyStart: oldUnit.warrantyStart,
        warrantyEnd: oldUnit.warrantyEnd,
      },
    });

    await applyStockDelta(tx, {
      itemId: newUnit.itemId,
      locationId: newSourceLocId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: newUnit.itemId,
      locationId: targetLocationId,
      delta: 1,
    });

    await recordMovement(tx, {
      itemId: newUnit.itemId,
      componentUnitId: newUnit.id,
      fromLocationId: newSourceLocId,
      toLocationId: targetLocationId,
      movementType: MovementType.WARRANTY_REPLACE_OUT,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: ticket.station
        ? `Replaced ${oldUnit.serialNumber} at ${ticket.station.stationCode}`
        : `Replaced ${oldUnit.serialNumber}`,
      performedById: staffId,
    });

    // 3. Link Old <-> New and restore station if no other open tickets
    await tx.replacementRecord.create({
      data: {
        serviceTicketId: ticket.id,
        oldComponentId: oldUnit.id,
        newComponentId: newUnit.id,
        replacementType: input.replacementType,
        notes: input.notes || null,
      },
    });

    if (ticket.station) {
      const otherOpen = await tx.serviceTicket.count({
        where: {
          stationId: ticket.station.id,
          id: { not: ticket.id },
          status: { not: TicketStatus.CLOSED },
        },
      });
      if (otherOpen === 0) {
        await tx.labStation.update({
          where: { id: ticket.station.id },
          data: { status: StationStatus.ACTIVE },
        });
      }
    }

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        status: TicketStatus.CLOSED,
        closedAt: new Date(),
      },
    });
  });
}
