"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import {
  createCatalogItemSchema,
  deleteCatalogItemSchema,
  updateCatalogItemSchema,
  updateCatalogPricesSchema,
} from "@/modules/catalog/catalog.schema";
import * as catalogService from "@/modules/catalog/catalog.service";

function revalidateCatalogPages() {
  revalidatePath("/catalog");
  revalidatePath("/inventory");
  revalidatePath("/inventory/stock-in");
  revalidatePath("/inventory/ledger");
  revalidatePath("/components");
  revalidatePath("/deployments");
  revalidatePath("/service");
  revalidatePath("/reports");
  revalidatePath("/settings/stock-lists");
  revalidatePath("/settings/audit");
}

export async function createCatalogItemAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createCatalogItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await catalogService.createCatalogItem(parsed.data);
    revalidateCatalogPages();
    return actionOk({ id: created.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateCatalogItemAction(
  raw: unknown
): Promise<ActionResult<{ id: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateCatalogItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await catalogService.updateCatalogItem(parsed.data, staff.id);
    revalidateCatalogPages();
    return actionOk({ id: updated.id });
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateCatalogPricesAction(
  raw: unknown
): Promise<ActionResult<{ updatedCount: number }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateCatalogPricesSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid price input");
    }
    const result = await catalogService.updateCatalogPrices(parsed.data, staff.id);
    revalidateCatalogPages();
    return actionOk(result);
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteCatalogItemAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteCatalogItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await catalogService.deleteCatalogItem(parsed.data.id, parsed.data.force);
    revalidateCatalogPages();
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
