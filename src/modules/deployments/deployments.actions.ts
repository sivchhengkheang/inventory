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
  revalidatePath("/product");
  revalidatePath("/audit-log");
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
      code: created.deploymentNo,
      fallbackSummary: `Sent ${created.deploymentNo}`,
      actor: staff,
      path: "/deployments",
      enrich: async () => {
        const noteData = await deployService.getDeploymentDeliveryNoteData(
          created.id,
        );
        if (!noteData) {
          return {
            fields: [
              created.totalAmount
                ? { label: "Total", value: `$${created.totalAmount.toString()}` }
                : null,
            ],
          };
        }
        const itemsSummary =
          noteData.items.length > 0
            ? `${noteData.items
                .slice(0, 3)
                .map((i) => `${i.name} ×${i.qty}`)
                .join(", ")}${noteData.items.length > 3 ? ` (+${noteData.items.length - 3} more)` : ""}`
            : null;
        const bytes = await generateDeliveryNotePdf(noteData);
        return {
          code: noteData.deploymentNo,
          fields: [
            { label: "To", value: noteData.toName },
            itemsSummary ? { label: "Items", value: itemsSummary } : null,
            created.totalAmount
              ? { label: "Total", value: `$${created.totalAmount.toString()}` }
              : null,
            noteData.note ? { label: "Note", value: noteData.note } : null,
          ],
          pdf: {
            filename: buildDeliveryNoteFilename(
              noteData.toName,
              noteData.deploymentNo,
              Boolean(noteData.cancelledAt),
            ),
            bytes,
          },
        };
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
      code: updated.deploymentNo,
      fallbackSummary: `Confirmed delivery & signed ${updated.deploymentNo}`,
      fields: [
        {
          label: "Signed by",
          value: updated.handoverSignedBy ?? parsed.data.handoverSignedBy,
        },
        updated.recipientPhone
          ? { label: "Phone", value: updated.recipientPhone }
          : null,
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
      code: cancelled.deploymentNo,
      fallbackSummary: `Cancelled ${cancelled.deploymentNo}`,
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
      code: updated.deploymentNo,
      fallbackSummary: `Returned ${updated.deploymentNo} items to stock`,
      actor: staff,
      path: "/deployments",
    });
    return actionOk(undefined);
  } catch (err) {
    return actionErr(err);
  }
}
