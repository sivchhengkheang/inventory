"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import {
  attachComponentToStationSchema,
  createFounderSchema,
  createSchoolLabSchema,
  createSchoolSchema,
  updateFounderContactsSchema,
  updateSchoolContactsSchema,
  updateStationNotesSchema,
} from "@/modules/parties/parties.schema";
import * as partiesService from "@/modules/parties/parties.service";

export async function createFounderAction(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createFounderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await partiesService.createFounder(parsed.data);
    revalidatePath("/funders");
    revalidatePath("/deployments/new");
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createSchoolAction(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireStaffAction([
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
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createSchoolLabAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; name: string; code: string }>> {
  try {
    await requireStaffAction([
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
    return actionOk({ id: created.id, name: created.name, code: created.code });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateStationNotesAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction();
    const parsed = updateStationNotesSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.updateStationNotes(parsed.data);
    revalidatePath(
      `/schools/${parsed.data.schoolId}/stations/${parsed.data.stationId}`,
    );
    revalidatePath(`/schools/${parsed.data.schoolId}`);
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateFounderContactsAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = updateFounderContactsSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await partiesService.updateFounderContacts(parsed.data, staff.id);
    revalidatePath("/funders");
    revalidatePath(`/funders/${parsed.data.founderId}`);
    revalidatePath("/reports");
    revalidatePath("/settings/audit");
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
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
