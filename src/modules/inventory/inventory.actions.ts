"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyAuditEvent, notifyTelegramEvent } from "@/lib/telegram-events";
import {
  batchUpdateUnitsSchema,
  clearBulkStockSchema,
  createInlineLocationSchema,
  createLookupSchema,
  deleteUnitsSchema,
  quickCreateItemSchema,
  stockAdjustSchema,
  stockInSchema,
  stocktakeSchema,
  updateItemSerialPrefixSchema,
  updateUnitSchema,
} from "@/modules/inventory/inventory.schema";
import * as ledgerService from "@/modules/inventory/ledger.service";
import * as stocktakeService from "@/modules/inventory/stocktake.service";

export async function createLookupOptionAction(
  raw: unknown
): Promise<ActionResult<{ id: string; code: string; label: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createCatalogLookup(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/catalog");
    revalidatePath("/settings/stock-lists");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Lookup Option Created",
      summary: `Added ${created.label} (${created.code})`,
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk({ id: created.id, code: created.code, label: created.label });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createInlineLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string; code: string; name: string }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createInlineLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createInlineLocation(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/settings/locations");
    revalidatePath("/settings/stock-lists");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Location Created",
      summary: `Added location ${created.name} (${created.code})`,
      actor: staff,
      path: "/settings/locations",
    });
    return actionOk(created);
  } catch (err) {
    return actionErr(err);
  }
}

export async function createInlineCatalogItemAction(
  raw: unknown
): Promise<
  ActionResult<{
    id: string;
    sku: string;
    name: string;
    category: string;
    categoryLabel: string | null;
    brand: string | null;
    trackingMode: string;
    uom: string;
    minStockLevel: number;
    unitCost: string | null;
    unitPrice: string | null;
    saleCost: string | null;
    model: string | null;
    cpu: string | null;
    ram: string | null;
    storage: string | null;
    os: string | null;
    specs: string | null;
    serialPrefix: string | null;
  }>
> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = quickCreateItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createInlineCatalogItem(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/catalog");
    revalidatePath("/settings/stock-lists");
    notifyTelegramEvent({
      category: "Catalog",
      action: "Quick Product Created",
      summary: `Added product ${created.name} (${created.sku})`,
      details: [
        `Type: ${(created.categoryLabel || created.category).replace(/_/g, " ")} · ${created.trackingMode === "SERIALIZED" ? "With Serial Numbers" : "Quantity Only"}`,
      ],
      actor: staff,
      path: "/settings/stock-lists",
    });
    return actionOk(created);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateItemSerialPrefixAction(
  raw: unknown
): Promise<ActionResult<{ id: string; serialPrefix: string | null }>> {
  try {
    const staff = await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateItemSerialPrefixSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid prefix");
    }
    const [updated, item] = await Promise.all([
      ledgerService.updateItemSerialPrefix(parsed.data),
      prisma.itemCatalog
        .findUnique({ where: { id: parsed.data.itemId }, select: { name: true } })
        .catch(() => null),
    ]);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/settings/stock-lists");
    notifyTelegramEvent({
      category: "Catalog",
      action: "Serial Prefix Updated",
      summary: updated.serialPrefix
        ? `Set default serial prefix for ${item?.name ?? "product"} to ${updated.serialPrefix}`
        : `Cleared default serial prefix for ${item?.name ?? "product"}`,
      actor: staff,
      path: "/inventory/stock-in",
    });
    return actionOk(updated);
  } catch (err) {
    return actionErr(err);
  }
}

export async function returnComponentToStockAction(
  componentUnitId: string,
  note?: string
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    await ledgerService.returnComponentToStock(componentUnitId, note, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/components");
    revalidatePath(`/components/${componentUnitId}`);
    revalidatePath("/deployments");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/audit");
    revalidatePath("/");
    notifyAuditEvent({
      category: "Inventory",
      action: "Returned Unit to Stock",
      entityType: "ComponentUnit",
      entityId: componentUnitId,
      fallbackSummary: `Returned component (${componentUnitId}) to stock`,
      details: [note ? `Note: ${note}` : null],
      actor: staff,
      path: "/inventory",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function stockInAction(
  raw: unknown
): Promise<ActionResult<{ count: number }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = stockInSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const result = await ledgerService.stockIn(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/audit");
    revalidatePath("/components");
    revalidatePath("/catalog");
    revalidatePath("/");
    const [item, location] = await Promise.all([
      prisma.itemCatalog
        .findUnique({ where: { id: parsed.data.itemId }, select: { name: true } })
        .catch(() => null),
      prisma.location
        .findUnique({
          where: { id: parsed.data.locationId },
          select: { name: true },
        })
        .catch(() => null),
    ]);
    const serialNumbers = parsed.data.serialNumbers ?? [];
    const countLabel =
      item?.name
        ? `${result.count} ${item.name}`
        : `${result.count} ${result.count === 1 ? "item" : "items"}`;
    notifyTelegramEvent({
      category: "Inventory",
      action: "Stock In",
      summary: location?.name
        ? `Added ${countLabel} to ${location.name}`
        : `Added ${countLabel} to stock`,
      details: [
        serialNumbers.length > 0
          ? `Serial: ${serialNumbers.slice(0, 5).join(", ")}${serialNumbers.length > 5 ? ` (+${serialNumbers.length - 5} more)` : ""}`
          : null,
        parsed.data.note ? `Note: ${parsed.data.note}` : null,
      ],
      actor: staff,
      path: "/inventory",
    });
    return actionOk(result);
  } catch (err) {
    return actionErr(err);
  }
}

export async function adjustBulkStockAction(
  raw: unknown
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = stockAdjustSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    await ledgerService.adjustBulkStock(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/adjust");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/audit");
    revalidatePath("/catalog");
    revalidatePath("/");
    const [item, location] = await Promise.all([
      prisma.itemCatalog
        .findUnique({ where: { id: parsed.data.itemId }, select: { name: true } })
        .catch(() => null),
      prisma.location
        .findUnique({
          where: { id: parsed.data.locationId },
          select: { name: true },
        })
        .catch(() => null),
    ]);
    const absDelta = Math.abs(parsed.data.quantityDelta);
    const verb = parsed.data.quantityDelta >= 0 ? "Added" : "Removed";
    notifyTelegramEvent({
      category: "Inventory",
      action: "Bulk Stock Adjusted",
      summary: item?.name
        ? `${verb} ${absDelta} ${item.name}${location?.name ? ` at ${location.name}` : ""}`
        : `${verb} ${absDelta} from stock`,
      details: [`Note: ${parsed.data.note}`],
      actor: staff,
      path: "/inventory",
      includeLowStockCheck: parsed.data.quantityDelta < 0,
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function saveStocktakeAction(
  raw: unknown
): Promise<ActionResult<{ sessionNo: string; bulkAdjustmentsCount: number }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = stocktakeSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const res = await stocktakeService.saveStocktakeSession(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/stocktake");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Stocktake Completed",
      summary: `Finished stock check ${res.sessionNo}`,
      details: [
        `Checked ${parsed.data.scannedSerials.length} serial items and ${parsed.data.bulkCounts.length} bulk items`,
        res.bulkAdjustmentsCount > 0
          ? `Adjusted ${res.bulkAdjustmentsCount} stock ${res.bulkAdjustmentsCount === 1 ? "count" : "counts"}`
          : "All counts matched",
        parsed.data.notes ? `Note: ${parsed.data.notes}` : null,
      ],
      actor: staff,
      path: "/inventory/stocktake",
      includeLowStockCheck: res.bulkAdjustmentsCount > 0,
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}

export async function batchUpdateUnitsAction(
  raw: unknown
): Promise<ActionResult<{ count: number }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
      StaffRole.COORDINATOR,
      StaffRole.TECHNICIAN,
    ]);
    const parsed = batchUpdateUnitsSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const res = await ledgerService.batchUpdateUnits(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/ledger");
    revalidatePath("/components");
    revalidatePath("/schools");
    revalidatePath("/settings/audit");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Batch Updated Units",
      summary: `Updated ${res.count} ${res.count === 1 ? "item" : "items"}`,
      details: [
        parsed.data.status
          ? `New status: ${parsed.data.status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}`
          : null,
        parsed.data.note ? `Note: ${parsed.data.note}` : null,
      ],
      actor: staff,
      path: "/inventory",
      includeLowStockCheck: true,
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateStockUnitAction(
  raw: unknown
): Promise<ActionResult<{ id: string; serialNumber: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = updateUnitSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await ledgerService.updateStockUnit(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/ledger");
    revalidatePath("/inventory/stock-in");
    revalidatePath("/components");
    revalidatePath("/schools");
    revalidatePath("/settings/stock-lists");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyAuditEvent({
      category: "Inventory",
      action: "Unit Updated",
      entityType: "ComponentUnit",
      entityId: updated.id,
      fallbackSummary: `Updated unit S/N ${updated.serialNumber}`,
      actor: staff,
      path: `/inventory/units/${encodeURIComponent(updated.serialNumber)}`,
    });
    return actionOk({ id: updated.id, serialNumber: updated.serialNumber });
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteStockUnitsAction(
  raw: unknown
): Promise<ActionResult<{ count: number }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = deleteUnitsSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const res = await ledgerService.deleteStockUnits(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/ledger");
    revalidatePath("/inventory/stock-in");
    revalidatePath("/components");
    revalidatePath("/schools");
    revalidatePath("/service");
    revalidatePath("/settings/stock-lists");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Units Deleted",
      summary: `Removed ${res.count} ${res.count === 1 ? "item" : "items"} from stock`,
      actor: staff,
      path: "/inventory",
      includeLowStockCheck: true,
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}

export async function clearBulkStockAction(
  raw: unknown
): Promise<ActionResult<{ cleared: number }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = clearBulkStockSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const res = await ledgerService.clearBulkStock(parsed.data, staff.id);
    revalidatePath("/inventory");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/stock-lists");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Bulk Stock Cleared",
      summary: `Cleared ${res.cleared} bulk ${res.cleared === 1 ? "item" : "items"} from stock`,
      actor: staff,
      path: "/inventory",
      includeLowStockCheck: true,
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}
