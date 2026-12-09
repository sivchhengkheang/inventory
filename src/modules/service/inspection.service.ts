import { ComponentStatus, TicketStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  inspectTicketSchema,
  notifySchoolSchema,
} from "@/modules/service/service.schema";
import type { z } from "zod";

export async function inspectTicket(
  input: z.infer<typeof inspectTicketSchema>,
  technicianId: string
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED) {
      throw new Error("Ticket is already closed");
    }

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        decision: input.decision,
        warrantyEligible: input.warrantyEligible,
        inspectionNotes: input.inspectionNotes,
        technicianId,
        status: TicketStatus.INSPECTING,
      },
    });

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: { status: ComponentStatus.INSPECTING },
    });
  });
}

export async function notifySchool(input: z.infer<typeof notifySchoolSchema>) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.decision === "PENDING") {
      throw new Error("Complete inspection decision before notifying school");
    }

    const nextStatus =
      ticket.decision === "FIX"
        ? TicketStatus.IN_REPAIR
        : TicketStatus.SCHOOL_NOTIFIED;

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        schoolNotifiedAt: new Date(),
        schoolNotificationNote: input.schoolNotificationNote,
        status: nextStatus,
      },
    });

    if (ticket.decision === "FIX") {
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: { status: ComponentStatus.IN_REPAIR },
      });
    }
  });
}
