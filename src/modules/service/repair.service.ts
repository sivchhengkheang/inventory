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
import type {
  consumeRepairPartSchema,
  passQcSchema,
  returnComponentSchema,
} from "@/modules/service/service.schema";
import type { z } from "zod";

export async function consumeRepairPart(
  input: z.infer<typeof consumeRepairPartSchema>,
  staffId: string
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED) {
      throw new Error("Cannot consume parts on a closed ticket");
    }

    const item = await tx.itemCatalog.findUnique({
      where: { id: input.itemId },
    });
    if (!item || item.trackingMode !== "BULK") {
      throw new Error("Select a valid bulk spare part");
    }

    const hqStock = await getSystemLocation(tx, "HQ-STOCK");
    const bench = await getSystemLocation(tx, "HQ-BENCH");

    await applyStockDelta(tx, {
      itemId: item.id,
      locationId: hqStock.id,
      delta: -input.quantity,
    });

    const movement = await recordMovement(tx, {
      itemId: item.id,
      fromLocationId: hqStock.id,
      toLocationId: bench.id,
      movementType: MovementType.REPAIR_CONSUME,
      quantity: input.quantity,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: "Spare part consumed during repair",
      performedById: staffId,
    });

    await tx.repairPartUsage.create({
      data: {
        serviceTicketId: ticket.id,
        itemId: item.id,
        quantity: input.quantity,
        unitCost: item.unitCost,
        stockMovementId: movement.id,
      },
    });

    if (
      ticket.status === TicketStatus.INSPECTING ||
      ticket.status === TicketStatus.SCHOOL_NOTIFIED
    ) {
      await tx.serviceTicket.update({
        where: { id: ticket.id },
        data: { status: TicketStatus.IN_REPAIR },
      });
    }
  });
}

export async function passRepairQc(input: z.infer<typeof passQcSchema>) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        qcPassedAt: new Date(),
        qcNotes: input.qcNotes || "QC passed",
        status: TicketStatus.READY_TO_RETURN,
      },
    });

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: { status: ComponentStatus.QC_TESTING },
    });
  });
}

export async function returnRepairedComponent(
  input: z.infer<typeof returnComponentSchema>,
  staffId: string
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

    const fromLocationId = ticket.componentUnit.locationId;

    if (input.destination === "ORIGINAL_STATION" && ticket.station) {
      const targetLocationId = ticket.station.locationId;

      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.DEPLOYED,
          locationId: targetLocationId,
          stationId: ticket.station.id,
        },
      });

      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: targetLocationId,
        delta: 1,
      });

      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: targetLocationId,
        movementType: MovementType.RETURN_TO_SCHOOL,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: `Returned to ${ticket.station.stationCode}`,
        performedById: staffId,
      });

      const otherOpenTickets = await tx.serviceTicket.count({
        where: {
          stationId: ticket.station.id,
          id: { not: ticket.id },
          status: { not: TicketStatus.CLOSED },
        },
      });

      if (otherOpenTickets === 0) {
        await tx.labStation.update({
          where: { id: ticket.station.id },
          data: { status: StationStatus.ACTIVE },
        });
      }
    } else {
      const refurb = await getSystemLocation(tx, "HQ-REFURB");

      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.REFURBISHED,
          locationId: refurb.id,
          stationId: null,
        },
      });

      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: refurb.id,
        delta: 1,
      });

      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: refurb.id,
        movementType: MovementType.TRANSFER,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: "Placed in refurbished stock",
        performedById: staffId,
      });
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
