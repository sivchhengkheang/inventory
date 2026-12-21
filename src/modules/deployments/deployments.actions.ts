"use server";

import { revalidatePath } from "next/cache";
import { StaffRole } from "@/generated/prisma/client";
import { actionErr, actionOk, type ActionResult } from "@/lib/action-result";
import { requireStaffAction } from "@/lib/auth";
import { notifyAuditEvent } from "@/lib/telegram-events";
import {
  cancelDeploymentSchema,
  confirmDeliverySchema,
  createDeploymentSchema,
} from "@/modules/deployments/deployments.schema";
import { buildDeliveryNoteFilename } from "@/modules/deployments/delivery-note-items";
import { generateDeliveryNotePdf } from "@/modules/deployments/delivery-note-pdf";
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
    notifyAuditEvent({
      category: "Deployments",
      action: "Created",
      entityType: "Deployment",
      entityId: created.id,
      fallbackSummary: `Created deployment ${created.deploymentNo}`,
      details: [
        created.totalAmount
          ? `Total: $${created.totalAmount.toString()}`
          : null,
      ],
      actor: staff,
      path: "/deployments",
      includeLowStockCheck: true,
      pdfAttachment: {
        generate: async () => {
          const noteData = await deployService.getDeploymentDeliveryNoteData(
            created.id,
          );
          if (!noteData) return null;
          const bytes = await generateDeliveryNotePdf(noteData);
          return {
            filename: buildDeliveryNoteFilename(
              noteData.toName,
              noteData.deploymentNo,
              Boolean(noteData.cancelledAt),
            ),
            bytes,
          };
        },
      },
    });
    return actionOk({ id: created.id, deploymentNo: created.deploymentNo });
  } catch (err) {
    return actionErr(err);
  }
}

export async function confirmDeploymentDeliveryAction(
  raw: unknown,
): Promise<
  ActionResult<{
    id: string;
    deploymentNo: string;
    handoverSignedBy: string;
    recipientPhone: string | null;
    handoverProofImage: string | null;
  }>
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
    revalidatePath("/inventory/ledger");
    notifyAuditEvent({
      category: "Deployments",
      action: "Delivery Signed",
      entityType: "Deployment",
      entityId: updated.id,
      fallbackSummary: `Confirmed delivery & signed ${updated.deploymentNo}`,
      details: [
        updated.recipientPhone ? `Contact: ${updated.recipientPhone}` : null,
      ],
      actor: staff,
      path: "/deployments",
    });
    return actionOk({
      id: updated.id,
      deploymentNo: updated.deploymentNo,
      handoverSignedBy:
        updated.handoverSignedBy ?? parsed.data.handoverSignedBy,
      recipientPhone: updated.recipientPhone ?? null,
      handoverProofImage: updated.handoverProofImage ?? null,
    });
  } catch (err) {
    return actionErr(err);
  }
}

export async function cancelDeploymentAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; deploymentNo: string }>> {
  try {
    const staff = await requireStaffAction([
      StaffRole.ADMIN,
      StaffRole.COORDINATOR,
      StaffRole.WAREHOUSE,
    ]);
    const parsed = cancelDeploymentSchema.safeParse(raw);
    if (!parsed.success) {
      return actionErr(parsed.error.issues[0]?.message ?? "Invalid input");
    }
    const cancelled = await deployService.cancelDeployment(
      parsed.data,
      staff.id,
    );
    revalidateDeploymentRoutes(cancelled.schoolId);
    revalidatePath("/inventory/ledger");
    notifyAuditEvent({
      category: "Deployments",
      action: "Cancelled",
      entityType: "Deployment",
      entityId: cancelled.id,
      fallbackSummary: `Cancelled deployment ${cancelled.deploymentNo}`,
      actor: staff,
      path: "/deployments",
    });
    return actionOk({ id: cancelled.id, deploymentNo: cancelled.deploymentNo });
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
    const updated = await deployService.markDeploymentReturned(
      deploymentId,
      staff.id,
    );
    revalidateDeploymentRoutes(updated.schoolId);
    revalidatePath("/inventory/ledger");
    notifyAuditEvent({
      category: "Deployments",
      action: "Returned",
      entityType: "Deployment",
      entityId: updated.id,
      fallbackSummary: `Returned deployment ${updated.deploymentNo} to stock`,
      actor: staff,
      path: "/deployments",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
