"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyTelegramEvent } from "@/lib/telegram-events";
import {
  createLocationSchema,
  createStaffSchema,
  deleteDeploymentSegmentSchema,
  deleteLocationSchema,
  deleteLookupSchema,
  updateLocationSchema,
  updateLookupSchema,
  updateStaffProfileSchema,
  updateStaffRoleSchema,
  upsertDeploymentSegmentSchema,
} from "@/modules/settings/settings.schema";
import type { DeploymentSegmentRecord } from "@/modules/deployments/custom-segments";
import * as settingsService from "@/modules/settings/settings.service";

function revalidateStockSettingPaths() {
  revalidatePath("/product");
  revalidatePath("/locations");
  revalidatePath("/inventory");
  revalidatePath("/inventory/stock-in");
  revalidatePath("/catalog");
  revalidatePath("/schools");
  revalidatePath("/deployments");
  revalidatePath("/deployments/new");
}

export async function createLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await settingsService.createLocation(parsed.data);
    revalidateStockSettingPaths();
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await settingsService.updateLocation(parsed.data);
    revalidateStockSettingPaths();
    return actionOk({ id: updated.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteLocationAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.deleteLocation(parsed.data.id, parsed.data.force);
    revalidateStockSettingPaths();
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateLookupAction(
  raw: unknown
): Promise<ActionResult<{ id: string; code: string; label: string }>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await settingsService.updateCatalogLookup(parsed.data);
    revalidateStockSettingPaths();
    return actionOk({ id: updated.id, code: updated.code, label: updated.label });
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteLookupAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.deleteCatalogLookup(parsed.data.id);
    revalidateStockSettingPaths();
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function createStaffUserAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN]);
    const parsed = createStaffSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await settingsService.createStaffUser(parsed.data);
    revalidatePath("/team");
    const roleLabel =
      parsed.data.role.charAt(0) + parsed.data.role.slice(1).toLowerCase();
    notifyTelegramEvent({
      category: "Settings",
      action: "Staff Invited",
      summary: `Added ${parsed.data.name} as ${roleLabel}`,
      fields: [
        { label: "Member", value: parsed.data.name },
        { label: "Role", value: roleLabel },
        { label: "Email", value: parsed.data.email },
      ],
      actor: staff,
      path: "/team",
    });
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateStaffUserAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN]);
    const parsed = updateStaffRoleSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.updateStaffUser(parsed.data);
    revalidatePath("/team");
    const target = await prisma.staffUser
      .findUnique({ where: { id: parsed.data.id }, select: { name: true } })
      .catch(() => null);
    const roleLabel =
      parsed.data.role.charAt(0) + parsed.data.role.slice(1).toLowerCase();
    notifyTelegramEvent({
      category: "Settings",
      action: "Staff Role Updated",
      summary: `${target?.name ?? "Team member"} is now ${roleLabel}`,
      fields: [
        { label: "Member", value: target?.name ?? "Team member" },
        { label: "Role", value: roleLabel },
        { label: "Account", value: parsed.data.active ? "Active" : "Disabled" },
      ],
      actor: staff,
      path: "/team",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateStaffProfileAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN]);
    const parsed = updateStaffProfileSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.updateStaffProfile(parsed.data);
    revalidatePath("/team");
    revalidatePath("/", "layout");
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function upsertDeploymentSegmentAction(
  raw: unknown,
): Promise<ActionResult<DeploymentSegmentRecord>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = upsertDeploymentSegmentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const saved = await settingsService.upsertDeploymentSegment(parsed.data);
    revalidateStockSettingPaths();
    return actionOk(saved);
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteDeploymentSegmentAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteDeploymentSegmentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.deleteDeploymentSegment(parsed.data.id);
    revalidateStockSettingPaths();
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
