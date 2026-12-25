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
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createLookupSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createCatalogLookup(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/catalog");
    revalidatePath("/product");
    return actionOk({ id: created.id, code: created.code, label: created.label });
  } catch (err) {
    return actionErr(err);
  }
}

export async function createInlineLocationAction(
  raw: unknown
): Promise<ActionResult<{ id: string; code: string; name: string }>> {
  try {
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = createInlineLocationSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createInlineLocation(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/locations");
    revalidatePath("/product");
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
    revalidatePath("/product");
    notifyTelegramEvent({
      category: "Catalog",
      action: "Quick Product Created",
      summary: `Added product ${created.name}`,
      fields: [
        { label: "Item", value: created.name },
        {
          label: "Type",
          value: `${(created.categoryLabel || created.category).replace(/_/g, " ")} · ${created.trackingMode === "SERIALIZED" ? "With S/N" : "Bulk"}`,
        },
      ],
      actor: staff,
      path: "/product",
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
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = updateItemSerialPrefixSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid prefix");
    }
    const updated = await ledgerService.updateItemSerialPrefix(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/product");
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
    revalidatePath("/audit-log");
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
    revalidatePath("/audit-log");
    revalidatePath("/components");
    revalidatePath("/catalog");
    revalidatePath("/deployments");
    revalidatePath("/deployments/new");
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
    const itemDisplay = item?.name
      ? `${item.name} ×${result.count}`
      : `${result.count} ${result.count === 1 ? "item" : "items"}`;
    notifyTelegramEvent({
      category: "Inventory",
      action: "Stock In",
      summary: location?.name
        ? `Added ${itemDisplay} to ${location.name}`
        : `Added ${itemDisplay}`,
      fields: [
        { label: "Item", value: itemDisplay },
        location?.name ? { label: "To", value: location.name } : null,
        serialNumbers.length > 0
          ? {
              label: "Serial",
              value: `${serialNumbers.slice(0, 3).join(", ")}${serialNumbers.length > 3 ? ` (+${serialNumbers.length - 3} more)` : ""}`,
            }
          : null,
        parsed.data.note ? { label: "Note", value: parsed.data.note } : null,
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
    revalidatePath("/audit-log");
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
    const sign = parsed.data.quantityDelta >= 0 ? "+" : "-";
    notifyTelegramEvent({
      category: "Inventory",
      action: "Bulk Stock Adjusted",
      summary: `${item?.name ?? "Stock"} ${sign}${absDelta}`,
      fields: [
        item?.name ? { label: "Item", value: `${item.name} (${sign}${absDelta})` } : null,
        location?.name ? { label: "Location", value: location.name } : null,
        parsed.data.note ? { label: "Note", value: parsed.data.note } : null,
      ],
      actor: staff,
      path: "/inventory",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}

export async function saveStocktakeAction(
  raw: unknown
): Promise<ActionResult<{ locationName: string; bulkAdjustmentsCount: number }>> {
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
    revalidatePath("/audit-log");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Stocktake Completed",
      summary: `Finished stock check at ${res.locationName}`,
      fields: [
        { label: "Location", value: res.locationName },
        {
          label: "Checked",
          value: `${parsed.data.scannedSerials.length} S/N · ${parsed.data.bulkCounts.length} bulk`,
        },
        {
          label: "Result",
          value:
            res.bulkAdjustmentsCount > 0
              ? `${res.bulkAdjustmentsCount} adjusted`
              : "All matched",
        },
        parsed.data.notes ? { label: "Note", value: parsed.data.notes } : null,
      ],
      actor: staff,
      path: "/inventory/stocktake",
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
    revalidatePath("/audit-log");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Batch Updated Units",
      summary: `Updated ${res.count} ${res.count === 1 ? "item" : "items"}`,
      fields: [
        {
          label: "Updated",
          value: `${res.count} ${res.count === 1 ? "item" : "items"}`,
        },
        parsed.data.status
          ? {
              label: "Status",
              value: parsed.data.status
                .replace(/_/g, " ")
                .toLowerCase()
                .replace(/\b\w/g, (c) => c.toUpperCase()),
            }
          : null,
        parsed.data.note ? { label: "Note", value: parsed.data.note } : null,
      ],
      actor: staff,
      path: "/inventory",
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
    revalidatePath("/product");
    revalidatePath("/audit-log");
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
    revalidatePath("/product");
    revalidatePath("/audit-log");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Units Deleted",
      summary: `Removed ${res.count} ${res.count === 1 ? "item" : "items"} from stock`,
      actor: staff,
      path: "/inventory",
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
    revalidatePath("/product");
    revalidatePath("/audit-log");
    revalidatePath("/reports");
    revalidatePath("/");
    notifyTelegramEvent({
      category: "Inventory",
      action: "Bulk Stock Cleared",
      summary: `Cleared ${res.cleared} bulk ${res.cleared === 1 ? "item" : "items"} from stock`,
      actor: staff,
      path: "/inventory",
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}
