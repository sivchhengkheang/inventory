"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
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
    revalidatePath("/settings/stock-lists");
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
    revalidatePath("/settings/locations");
    revalidatePath("/settings/stock-lists");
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
    await requireStaffAction([StaffRole.ADMIN, StaffRole.WAREHOUSE]);
    const parsed = quickCreateItemSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await ledgerService.createInlineCatalogItem(parsed.data);
    revalidatePath("/inventory/stock-in");
    revalidatePath("/inventory");
    revalidatePath("/catalog");
    revalidatePath("/settings/stock-lists");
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
    revalidatePath("/settings/stock-lists");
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
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}
