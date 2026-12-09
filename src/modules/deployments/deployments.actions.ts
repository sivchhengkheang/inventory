"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { createDeploymentSchema } from "@/modules/deployments/deployments.schema";
import * as deployService from "@/modules/deployments/deploy.service";

export async function createDeploymentAction(
  raw: unknown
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
    revalidatePath("/deployments");
    revalidatePath("/schools");
    if (parsed.data.schoolId) {
      revalidatePath(`/schools/${parsed.data.schoolId}`);
    }
    revalidatePath("/founders");
    revalidatePath("/inventory");
    revalidatePath("/components");
    revalidatePath("/settings/audit");
    revalidatePath("/reports");
    revalidatePath("/");
    return actionOk({ id: created.id, deploymentNo: created.deploymentNo });
  } catch (err) {
    return actionErr(err);
  }
}

export async function markDeploymentReturnedAction(
  deploymentId: string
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
