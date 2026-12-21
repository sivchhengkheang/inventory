"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyAuditEvent, notifyTelegramEvent } from "@/lib/telegram-events";
import {
  attachComponentToStationSchema,
  createFunderSchema,
  createSchoolLabSchema,
  createSchoolSchema,
  updateFunderContactsSchema,
  updateSchoolContactsSchema,
  updateStationNotesSchema,
} from "@/modules/parties/parties.schema";
import * as partiesService from "@/modules/parties/parties.service";

export async function createFunderAction(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createFunderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await partiesService.createFunder(parsed.data);
    revalidatePath("/funders");
    revalidatePath("/deployments/new");
    notifyTelegramEvent({
      category: "Schools & Funders",
      action: "Funder Created",
      summary: `Added funder ${parsed.data.name}`,
      details: [
        parsed.data.organization
          ? `Organization: ${parsed.data.organization}`
          : null,
      ],
      actor: staff,
      path: `/funders/${created.id}`,
    });
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createSchoolAction(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createSchoolSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await partiesService.createSchool(parsed.data);
    revalidatePath("/schools");
    revalidatePath("/deployments/new");
    revalidatePath("/settings/stock-lists");
    notifyTelegramEvent({
      category: "Schools & Funders",
      action: "School Created",
      summary: `Added school ${parsed.data.name}`,
      details: [
        parsed.data.province ? `Province: ${parsed.data.province}` : null,
      ],
      actor: staff,
      path: `/schools/${created.id}`,
    });
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createSchoolLabAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; name: string; code: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createSchoolLabSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await partiesService.createSchoolLab(parsed.data);
    revalidatePath(`/schools/${parsed.data.schoolId}`);
    revalidatePath("/schools");
    revalidatePath("/deployments/new");
    revalidatePath("/settings/stock-lists");
    revalidatePath("/settings/locations");
    notifyTelegramEvent({
      category: "Schools & Funders",
      action: "School Lab Created",
      summary: `Added lab ${created.name} (${created.code})`,
      actor: staff,
      path: `/schools/${parsed.data.schoolId}`,
    });
    return actionOk({ id: created.id, name: created.name, code: created.code });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateStationNotesAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction();
    const parsed = updateStationNotesSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.updateStationNotes(parsed.data);
    revalidatePath(
      `/schools/${parsed.data.schoolId}/stations/${parsed.data.stationId}`,
    );
    revalidatePath(`/schools/${parsed.data.schoolId}`);
    const station = await prisma.labStation
      .findUnique({
        where: { id: parsed.data.stationId },
        select: { stationCode: true, location: { select: { name: true } } },
      })
      .catch(() => null);
    notifyTelegramEvent({
      category: "Schools & Funders",
      action: "Station Notes Updated",
      summary: station
        ? `Updated notes for desk ${station.stationCode} at ${station.location.name}`
        : "Updated desk notes",
      details: [parsed.data.notes ? `Note: ${parsed.data.notes}` : "Cleared note"],
      actor: staff,
      path: `/schools/${parsed.data.schoolId}/stations/${parsed.data.stationId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function attachComponentToStationAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = attachComponentToStationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.attachComponentToStation(parsed.data, staff.id);
    revalidatePath(
      `/schools/${parsed.data.schoolId}/stations/${parsed.data.stationId}`,
    );
    revalidatePath(`/schools/${parsed.data.schoolId}`);
    revalidatePath("/inventory");
    revalidatePath("/components");
    revalidatePath("/");
    const [unit, station] = await Promise.all([
      prisma.componentUnit
        .findUnique({
          where: { id: parsed.data.componentUnitId },
          select: { serialNumber: true },
        })
        .catch(() => null),
      prisma.labStation
        .findUnique({
          where: { id: parsed.data.stationId },
          select: { stationCode: true },
        })
        .catch(() => null),
    ]);
    notifyTelegramEvent({
      category: "Schools & Funders",
      action: "Unit Attached to Station",
      summary:
        unit && station
          ? `Linked ${unit.serialNumber} to desk ${station.stationCode}`
          : "Linked item to desk",
      actor: staff,
      path: `/schools/${parsed.data.schoolId}/stations/${parsed.data.stationId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateFunderContactsAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = updateFunderContactsSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.updateFunderContacts(parsed.data, staff.id);
    revalidatePath("/funders");
    revalidatePath(`/funders/${parsed.data.funderId}`);
    revalidatePath("/reports");
    revalidatePath("/settings/audit");
    notifyAuditEvent({
      category: "Schools & Funders",
      action: "Funder Contacts Updated",
      entityType: "Funder",
      entityId: parsed.data.funderId,
      fallbackSummary: `Updated funder contacts (${parsed.data.funderId})`,
      details: [parsed.data.phone ? `Phone: ${parsed.data.phone}` : null],
      actor: staff,
      path: `/funders/${parsed.data.funderId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateSchoolContactsAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = updateSchoolContactsSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.updateSchoolContacts(parsed.data, staff.id);
    revalidatePath("/schools");
    revalidatePath(`/schools/${parsed.data.schoolId}`);
    revalidatePath("/settings/stock-lists");
    revalidatePath("/settings/locations");
    revalidatePath("/settings/audit");
    notifyAuditEvent({
      category: "Schools & Funders",
      action: "School Updated",
      entityType: "School",
      entityId: parsed.data.schoolId,
      fallbackSummary: `Updated school contacts (${parsed.data.schoolId})`,
      details: [
        parsed.data.focalPerson ? `Contact: ${parsed.data.focalPerson}` : null,
      ],
      actor: staff,
      path: `/schools/${parsed.data.schoolId}`,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
