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
  revalidatePath("/settings/stock-lists");
  revalidatePath("/settings/locations");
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
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await settingsService.createLocation(parsed.data);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Location Created",
      summary: `Added location ${parsed.data.name}`,
      details: [
        `Type: ${parsed.data.type.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}`,
      ],
      actor: staff,
      path: "/settings/locations",
    });
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await settingsService.updateLocation(parsed.data);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Location Updated",
      summary: `Updated location ${parsed.data.name}`,
      actor: staff,
      path: "/settings/locations",
    });
    return actionOk({ id: updated.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteLocationAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const target = await prisma.location
      .findUnique({ where: { id: parsed.data.id }, select: { name: true } })
      .catch(() => null);
    await settingsService.deleteLocation(parsed.data.id, parsed.data.force);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Location Deleted",
      summary: target
        ? `Removed location ${target.name}`
        : "Removed a location",
      details: [parsed.data.force ? "Removed with all linked records" : null],
      actor: staff,
      path: "/settings/locations",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateLookupAction(
  raw: unknown
): Promise<ActionResult<{ id: string; code: string; label: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await settingsService.updateCatalogLookup(parsed.data);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Lookup Updated",
      summary: `Renamed list option to ${updated.label}`,
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk({ id: updated.id, code: updated.code, label: updated.label });
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteLookupAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const target = await prisma.catalogLookup
      .findUnique({ where: { id: parsed.data.id }, select: { label: true } })
      .catch(() => null);
    await settingsService.deleteCatalogLookup(parsed.data.id);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Lookup Deleted",
      summary: target
        ? `Removed option ${target.label}`
        : "Removed a list option",
      actor: staff,
      path: "/settings/stock-lists",
    });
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
    revalidatePath("/settings/team");
    const roleLabel =
      parsed.data.role.charAt(0) + parsed.data.role.slice(1).toLowerCase();
    notifyTelegramEvent({
      category: "Settings",
      action: "Staff Invited",
      summary: `Added ${parsed.data.name} as ${roleLabel}`,
      details: [`Email: ${parsed.data.email}`],
      actor: staff,
      path: "/settings/team",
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
    revalidatePath("/settings/team");
    const target = await prisma.staffUser
      .findUnique({ where: { id: parsed.data.id }, select: { name: true } })
      .catch(() => null);
    const roleLabel =
      parsed.data.role.charAt(0) + parsed.data.role.slice(1).toLowerCase();
    notifyTelegramEvent({
      category: "Settings",
      action: "Staff Role Updated",
      summary: `${target?.name ?? "Team member"} is now ${roleLabel}`,
      details: [`Account: ${parsed.data.active ? "Active" : "Disabled"}`],
      actor: staff,
      path: "/settings/team",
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
    const staff = await requireStaffAction([StaffRole.ADMIN]);
    const parsed = updateStaffProfileSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await settingsService.updateStaffProfile(parsed.data);
    revalidatePath("/settings/team");
    revalidatePath("/", "layout");
    notifyTelegramEvent({
      category: "Settings",
      action: "Staff Profile Updated",
      summary: `Changed name to ${parsed.data.name}`,
      actor: staff,
      path: "/settings/team",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function upsertDeploymentSegmentAction(
  raw: unknown,
): Promise<ActionResult<DeploymentSegmentRecord>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = upsertDeploymentSegmentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const saved = await settingsService.upsertDeploymentSegment(parsed.data);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: parsed.data.id ? "Segment Updated" : "Segment Created",
      summary: `${saved.name}`,
      details: [`Delivery title: ${saved.deliveryTitle}`],
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk(saved);
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteDeploymentSegmentAction(
  raw: unknown,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteDeploymentSegmentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const target = await prisma.deploymentSegment
      .findUnique({ where: { id: parsed.data.id }, select: { name: true } })
      .catch(() => null);
    await settingsService.deleteDeploymentSegment(parsed.data.id);
    revalidateStockSettingPaths();
    notifyTelegramEvent({
      category: "Settings",
      action: "Segment Deleted",
      summary: target
        ? `Removed delivery group ${target.name}`
        : "Removed a delivery group",
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
