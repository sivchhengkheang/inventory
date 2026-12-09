"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import * as inspectionService from "@/modules/service/inspection.service";
import * as repairService from "@/modules/service/repair.service";
import * as replacementService from "@/modules/service/replacement.service";
import {
  collectFaultySchema,
  consumeRepairPartSchema,
  inspectTicketSchema,
  notifySchoolSchema,
  passQcSchema,
  replaceWithNewSchema,
  returnComponentSchema,
} from "@/modules/service/service.schema";
import * as ticketService from "@/modules/service/ticket.service";

function revalidateServicePaths(ticketId?: string) {
  revalidatePath("/service");
  if (ticketId) revalidatePath(`/service/${ticketId}`);
  revalidatePath("/schools");
  revalidatePath("/components");
  revalidatePath("/inventory");
  revalidatePath("/");
}

export async function collectFaultyAction(
  raw: unknown
): Promise<ActionResult<{ id: string; ticketNo: string }>> {
  try {
    const staff = await requireStaffAction();
    const parsed = collectFaultySchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const ticket = await ticketService.collectFaultyComponent(
      parsed.data,
      staff.id
    );
    revalidateServicePaths(ticket.id);
    return actionOk({ id: ticket.id, ticketNo: ticket.ticketNo });
  } catch (err) {
    return actionErr(err);
  }
}

export async function inspectTicketAction(
  raw: unknown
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function notifySchoolAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = notifySchoolSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await inspectionService.notifySchool(parsed.data);
    revalidateServicePaths(parsed.data.ticketId);
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function consumeRepairPartAction(
  raw: unknown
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function passRepairQcAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.TECHNICIAN]);
    const parsed = passQcSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await repairService.passRepairQc(parsed.data);
    revalidateServicePaths(parsed.data.ticketId);
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function returnRepairedComponentAction(
  raw: unknown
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function replaceWithNewAction(
  raw: unknown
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
