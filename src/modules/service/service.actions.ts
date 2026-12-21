"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { notifyAuditEvent } from "@/lib/telegram-events";
import * as inspectionService from "@/modules/service/inspection.service";
import * as repairService from "@/modules/service/repair.service";
import * as replacementService from "@/modules/service/replacement.service";
import {
  assignTechnicianSchema,
  cancelServiceTicketSchema,
  collectFaultySchema,
  consumeRepairPartSchema,
  inspectTicketSchema,
  notifySchoolSchema,
  passQcSchema,
  removeRepairPartSchema,
  replaceWithNewSchema,
  returnComponentSchema,
  startOutOfWarrantyRepairSchema,
} from "@/modules/service/service.schema";
import * as ticketService from "@/modules/service/ticket.service";

function revalidateServicePaths(ticketId?: string) {
  revalidatePath("/service");
  if (ticketId) revalidatePath(`/service/${ticketId}`);
  revalidatePath("/schools");
  revalidatePath("/components");
  revalidatePath("/inventory");
  revalidatePath("/settings/audit");
  revalidatePath("/");
}

export async function collectFaultyAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; ticketNo: string }>> {
  try {
    const staff = await requireStaffAction();
    const parsed = collectFaultySchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const ticket = await ticketService.collectFaultyComponent(
      parsed.data,
      staff.id,
    );
    revalidateServicePaths(ticket.id);
    notifyAuditEvent({
      category: "Service",
      action: "Ticket Received",
      entityType: "ServiceTicket",
      entityId: ticket.id,
      fallbackSummary: `Received ${ticket.ticketNo}`,
      details: [`Fault Type: ${parsed.data.issueCategory}`],
      actor: staff,
      path: `/service/${ticket.id}`,
    });
    return actionOk({ id: ticket.id, ticketNo: ticket.ticketNo });
  } catch (err) {
    return actionErr(err);
  }
}

export async function assignTicketTechnicianAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = assignTechnicianSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await ticketService.assignTicketTechnician(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Technician Assigned",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Updated technician assignment on ticket (${parsed.data.ticketId})`,
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function inspectTicketAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = inspectTicketSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await inspectionService.inspectTicket(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Inspected",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Inspected ticket (${parsed.data.decision})`,
      details: [parsed.data.inspectionNotes],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function notifySchoolAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = notifySchoolSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await inspectionService.notifySchool(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Owner Notified",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Notified owner: ${parsed.data.schoolNotificationNote}`,
      details: [
        parsed.data.repairFee ? `Fee: $${parsed.data.repairFee}` : null,
      ],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function startOutOfWarrantyRepairAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = startOutOfWarrantyRepairSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await inspectionService.startOutOfWarrantyRepair(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Paid Repair Started",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: "Started out-of-warranty repair",
      details: [
        parsed.data.repairFee ? `Fee: $${parsed.data.repairFee}` : null,
      ],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function consumeRepairPartAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.TECHNICIAN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = consumeRepairPartSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await repairService.consumeRepairPart(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Spare Part Used",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Consumed spare part (qty ${parsed.data.quantity})`,
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
      includeLowStockCheck: true,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function removeRepairPartAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.TECHNICIAN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = removeRepairPartSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await repairService.removeRepairPart(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Spare Part Returned",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: "Restored spare part back to stock",
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function passRepairQcAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = passQcSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await repairService.passRepairQc(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: parsed.data.outcome === "FAIL" ? "QC Failed" : "QC Passed",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary:
        parsed.data.outcome === "FAIL"
          ? "QC failed — sent back to repair"
          : "QC passed — ready to return",
      details: [
        parsed.data.repairFee ? `Fee: $${parsed.data.repairFee}` : null,
      ],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function returnRepairedComponentAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = returnComponentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await repairService.returnRepairedComponent(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Ticket Closed / Returned",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Closed service ticket (${parsed.data.destination})`,
      details: [
        parsed.data.repairFee ? `Fee: $${parsed.data.repairFee}` : null,
      ],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function replaceWithNewAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = replaceWithNewSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await replacementService.replaceWithNewComponent(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Replaced With New Unit",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: `Issued replacement (${parsed.data.replacementType})`,
      details: [
        parsed.data.repairFee ? `Fee: $${parsed.data.repairFee}` : null,
      ],
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
      includeLowStockCheck: true,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function cancelServiceTicketAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = cancelServiceTicketSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await ticketService.cancelServiceTicket(parsed.data, staff.id);
    revalidateServicePaths(parsed.data.ticketId);
    notifyAuditEvent({
      category: "Service",
      action: "Ticket Cancelled",
      entityType: "ServiceTicket",
      entityId: parsed.data.ticketId,
      fallbackSummary: "Cancelled service ticket",
      actor: staff,
      path: `/service/${parsed.data.ticketId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
