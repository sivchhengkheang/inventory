"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import {
  createPurchaseOrderSchema,
  receivePurchaseOrderSchema,
} from "@/modules/purchasing/purchasing.schema";
import * as purchasingService from "@/modules/purchasing/purchasing.service";

export async function createPurchaseOrderAction(
  raw: unknown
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
      staff.id
    );
    revalidatePath("/purchasing");
    revalidatePath("/settings/audit");
    return actionOk({ poNumber: created.poNumber });
  } catch (err) {
    return actionErr(err);
  }
}

export async function receivePurchaseOrderItemAction(
  raw: unknown
): Promise<ActionResult<{ poNumber: string; received: number; status: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = receivePurchaseOrderSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid receive input");
    }
    const res = await purchasingService.receivePurchaseOrderItem(
      parsed.data,
      staff.id
    );
    revalidatePath("/purchasing");
    revalidatePath("/inventory");
    revalidatePath("/inventory/ledger");
    revalidatePath("/components");
    revalidatePath("/reports");
    revalidatePath("/settings/audit");
    revalidatePath("/");
    return actionOk(res);
  } catch (err) {
    return actionErr(err);
  }
}
