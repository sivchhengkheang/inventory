"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import {
  confirmDeliverySchema,
  createDeploymentSchema,
} from "@/modules/deployments/deployments.schema";
import * as deployService from "@/modules/deployments/deploy.service";

function revalidateDeploymentRoutes(schoolId?: string | null) {
  revalidatePath("/deployments");
  revalidatePath("/schools");
  if (schoolId) {
    revalidatePath(`/schools/${schoolId}`);
  }
  revalidatePath("/funders");
  revalidatePath("/inventory");
  revalidatePath("/components");
  revalidatePath("/settings/stock-lists");
  revalidatePath("/settings/audit");
  revalidatePath("/reports");
  revalidatePath("/");
}

export async function createDeploymentAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; deploymentNo: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = createDeploymentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const created = await deployService.createDeployment(parsed.data, staff.id);
    revalidateDeploymentRoutes(parsed.data.schoolId);
    return actionOk({ id: created.id, deploymentNo: created.deploymentNo });
  } catch (err) {
    return actionErr(err);
  }
}

export async function confirmDeploymentDeliveryAction(
  raw: unknown,
): Promise<
  ActionResult<{ id: string; deploymentNo: string; handoverSignedBy: string }>
> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = confirmDeliverySchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const updated = await deployService.confirmDeploymentDelivery(
      parsed.data,
      staff.id,
    );
    revalidateDeploymentRoutes(updated.schoolId);
    return actionOk({
      id: updated.id,
      deploymentNo: updated.deploymentNo,
      handoverSignedBy:
        updated.handoverSignedBy ?? parsed.data.handoverSignedBy,
    });
  } catch (err) {
    return actionErr(err);
  }
}

export async function markDeploymentReturnedAction(
  deploymentId: string,
): Promise<ActionResult<void>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    await deployService.markDeploymentReturned(deploymentId, staff.id);
    revalidatePath("/deployments");
    revalidatePath("/inventory");
    revalidatePath("/components");
    revalidatePath("/inventory/ledger");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
