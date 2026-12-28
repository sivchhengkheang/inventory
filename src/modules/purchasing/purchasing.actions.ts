"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { notifyTelegramEvent } from "@/lib/telegram-events";
import {
  cancelPurchaseOrderSchema,
  createInlineSupplierSchema,
  createPurchaseOrderSchema,
  deleteSupplierSchema,
  receivePurchaseOrderSchema,
  updateSupplierSchema,
} from "@/modules/purchasing/purchasing.schema";
import * as purchasingService from "@/modules/purchasing/purchasing.service";
import type { SupplierSummary } from "@/modules/purchasing/purchasing.service";

export async function createInlineSupplierAction(
  raw: unknown,
): Promise<ActionResult<SupplierSummary>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createInlineSupplierSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(
        parsed.error.issues[0]?.message ?? "Invalid supplier details",
      );
    }
    const created = await purchasingService.createInlineSupplier(
      parsed.data,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/audit-log");
    return actionOk(created);
  } catch (err) {
    return actionErr(err);
  }
}

export async function updateSupplierAction(
  raw: unknown,
): Promise<ActionResult<SupplierSummary>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = updateSupplierSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(
        parsed.error.issues[0]?.message ?? "Invalid supplier details",
      );
    }
    const updated = await purchasingService.updateSupplier(
      parsed.data,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/audit-log");
    return actionOk(updated);
  } catch (err) {
    return actionErr(err);
  }
}

export async function deleteSupplierAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = deleteSupplierSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(
        parsed.error.issues[0]?.message ?? "Invalid supplier ID",
      );
    }
    const deleted = await purchasingService.deleteSupplier(
      parsed.data.id,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/audit-log");
    return actionOk(deleted);
  } catch (err) {
    return actionErr(err);
  }
}

export async function createPurchaseOrderAction(
  raw: unknown,
): Promise<ActionResult<{ poNumber: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createPurchaseOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid PO input");
    }
    const created = await purchasingService.createPurchaseOrder(
      parsed.data,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/audit-log");
    notifyTelegramEvent({
      category: "Purchasing",
      action: "Purchase Order Created",
      code: created.poNumber,
      summary: `Created order ${created.poNumber}`,
      fields: [
        created.supplierName ? { label: "From", value: created.supplierName } : null,
        {
          label: "Items",
          value: `${parsed.data.items.length} ${parsed.data.items.length === 1 ? "line" : "lines"}`,
        },
      ],
      actor: staff,
      path: "/purchasing",
    });
    return actionOk({ poNumber: created.poNumber });
  } catch (err) {
    return actionErr(err);
  }
}

export async function receivePurchaseOrderItemAction(
  raw: unknown,
): Promise<ActionResult<{ poNumber: string; received: number; status: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = receivePurchaseOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(
        parsed.error.issues[0]?.message ?? "Invalid receive input",
      );
    }
    const res = await purchasingService.receivePurchaseOrderItem(
      parsed.data,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/inventory");
    revalidatePath("/reports");
    revalidatePath("/audit-log");
    revalidatePath("/");
    const statusText =
      res.status === "RECEIVED"
        ? "Complete"
        : res.status === "PARTIAL"
          ? "Partial"
          : res.status;
    notifyTelegramEvent({
      category: "Purchasing",
      action: "PO Items Received",
      code: res.poNumber,
      summary: `Received ${res.received} ${res.received === 1 ? "item" : "items"} for ${res.poNumber}`,
      fields: [
        {
          label: "Arrived",
          value: `${res.received} ${res.received === 1 ? "item" : "items"}`,
        },
        { label: "Status", value: statusText },
      ],
      actor: staff,
      path: "/purchasing",
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}

export async function cancelPurchaseOrderAction(
  raw: unknown,
): Promise<ActionResult<{ poNumber: string; status: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = cancelPurchaseOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(
        parsed.error.issues[0]?.message ?? "Invalid cancel request",
      );
    }
    const res = await purchasingService.cancelPurchaseOrder(
      parsed.data,
      staff.id,
    );
    revalidatePath("/purchasing");
    revalidatePath("/audit-log");
    notifyTelegramEvent({
      category: "Purchasing",
      action: "Purchase Order Cancelled",
      code: res.poNumber,
      summary: `Cancelled order ${res.poNumber}`,
      fields: parsed.data.reason
        ? [{ label: "Reason", value: parsed.data.reason }]
        : [],
      actor: staff,
      path: "/purchasing",
    });
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}
