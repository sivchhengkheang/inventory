import {
  ComponentStatus,
  MovementType,
  TicketStatus,
} from "@/generated/prisma/client";
import { DB_TX_OPTIONS, prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import type {
  inspectTicketSchema,
  notifySchoolSchema,
  startOutOfWarrantyRepairSchema,
} from "@/modules/service/service.schema";
import type { z } from "zod";

export async function inspectTicket(
  input: z.infer<typeof inspectTicketSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Ticket is already closed");
    }

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        decision: input.decision,
        warrantyEligible: input.warrantyEligible,
        inspectionNotes: input.inspectionNotes,
        technicianId: performedById,
        status: TicketStatus.INSPECTING,
      },
    });

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: { status: ComponentStatus.INSPECTING },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_INSPECTED",
      summary: `Inspected ${ticket.ticketNo}: ${input.decision} (${input.warrantyEligible ? "Warranty" : "Non-warranty"})`,
      beforeData: {
        status: ticket.status,
        decision: ticket.decision,
      },
      afterData: {
        status: TicketStatus.INSPECTING,
        decision: input.decision,
        warrantyEligible: input.warrantyEligible,
      },
      performedById,
    });
  }, DB_TX_OPTIONS);
}

export async function notifySchool(
  input: z.infer<typeof notifySchoolSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
      include: { componentUnit: true },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.decision === "PENDING") {
      throw new Error("Complete inspection decision before notifying recipient");
    }
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Ticket is already closed");
    }

    const parsedFee = input.repairFee?.trim()
      ? Number(input.repairFee.trim()).toFixed(2)
      : undefined;

    if (
      ticket.decision === "OUT_OF_WARRANTY" &&
      input.nextAction === "SCRAP"
    ) {
      const scrapLoc = await getSystemLocation(tx, "SCRAP");
      const fromLocationId = ticket.componentUnit.locationId;
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.SCRAPPED_RMA,
          locationId: scrapLoc.id,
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
        locationId: scrapLoc.id,
        delta: 1,
      });
      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: scrapLoc.id,
        movementType: MovementType.SCRAP,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: input.schoolNotificationNote,
        performedById,
      });

      const now = new Date();
      await tx.serviceTicket.update({
        where: { id: ticket.id },
        data: {
          schoolNotifiedAt: now,
          schoolNotificationNote: input.schoolNotificationNote,
          technicianId: performedById,
          status: TicketStatus.CLOSED,
          closedAt: now,
        },
      });
      await recordAuditLog(tx, {
        entityType: "ServiceTicket",
        entityId: ticket.id,
        action: "SERVICE_SCRAPPED",
        summary: `Notified recipient and moved ${ticket.componentUnit.serialNumber} (${ticket.ticketNo}) to Scrap/RMA`,
        beforeData: { status: ticket.status },
        afterData: { status: TicketStatus.CLOSED },
        performedById,
      });
      return;
    }

    let nextStatus: TicketStatus = TicketStatus.SCHOOL_NOTIFIED;
    if (
      ticket.decision === "FIX" ||
      (ticket.decision === "OUT_OF_WARRANTY" &&
        input.nextAction === "PROCEED_REPAIR")
    ) {
      nextStatus = TicketStatus.IN_REPAIR;
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: { status: ComponentStatus.IN_REPAIR },
      });
    } else if (
      ticket.decision === "OUT_OF_WARRANTY" &&
      input.nextAction === "RETURN_UNREPAIRED"
    ) {
      nextStatus = TicketStatus.READY_TO_RETURN;
    }

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        schoolNotifiedAt: new Date(),
        schoolNotificationNote: input.schoolNotificationNote,
        technicianId: performedById,
        ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
        status: nextStatus,
      },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_SCHOOL_NOTIFIED",
      summary: `Notified recipient for ${ticket.ticketNo}: ${input.schoolNotificationNote}`,
      beforeData: { status: ticket.status },
      afterData: { status: nextStatus, repairFee: parsedFee ?? null },
      performedById,
    });
  }, DB_TX_OPTIONS);
}

export async function startOutOfWarrantyRepair(
  input: z.infer<typeof startOutOfWarrantyRepairSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Ticket is already closed");
    }

    const parsedFee = input.repairFee?.trim()
      ? Number(input.repairFee.trim()).toFixed(2)
      : undefined;

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        status: TicketStatus.IN_REPAIR,
        technicianId: performedById,
        ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
        ...(input.notes?.trim()
          ? {
              schoolNotificationNote: ticket.schoolNotificationNote
                ? `${ticket.schoolNotificationNote} · ${input.notes.trim()}`
                : input.notes.trim(),
            }
          : {}),
      },
    });

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: { status: ComponentStatus.IN_REPAIR },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_REPAIR_APPROVED",
      summary: `Moved ${ticket.ticketNo} to Paid Repair`,
      beforeData: { status: ticket.status },
      afterData: { status: TicketStatus.IN_REPAIR, repairFee: parsedFee ?? null },
      performedById,
    });
  }, DB_TX_OPTIONS);
}
