"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyTelegramEvent } from "@/lib/telegram-events";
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
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createCatalogItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await catalogService.createCatalogItem(parsed.data);
    revalidateCatalogPages();
    const categoryText =
      parsed.data.category === "OTHER" && parsed.data.categoryLabel?.trim()
        ? parsed.data.categoryLabel.trim()
        : parsed.data.category.replace(/_/g, " ");
    notifyTelegramEvent({
      category: "Catalog",
      action: "Product Created",
      summary: `Added product ${created.name} (${created.sku})`,
      details: [
        `Type: ${categoryText} · ${parsed.data.trackingMode === "SERIALIZED" ? "With Serial Numbers" : "Quantity Only"}`,
      ],
      actor: staff,
      path: "/settings/stock-lists",
    });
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
    notifyTelegramEvent({
      category: "Catalog",
      action: "Product Updated",
      summary: `${updated.name} (${updated.sku})`,
      actor: staff,
      path: "/settings/stock-lists",
    });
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
    notifyTelegramEvent({
      category: "Catalog",
      action: "Prices Updated",
      summary: `Updated prices for ${result.updatedCount} item(s)`,
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk(result);
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteCatalogItemAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = deleteCatalogItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const target = await prisma.itemCatalog
      .findUnique({
        where: { id: parsed.data.id },
        select: { name: true, sku: true },
      })
      .catch(() => null);
    await catalogService.deleteCatalogItem(parsed.data.id, parsed.data.force);
    revalidateCatalogPages();
    notifyTelegramEvent({
      category: "Catalog",
      action: "Product Deleted",
      summary: target
        ? `Removed product ${target.name} (${target.sku})`
        : "Removed a product from catalog",
      details: [parsed.data.force ? "Removed with all linked records" : null],
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
