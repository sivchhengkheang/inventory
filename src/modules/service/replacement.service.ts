import {
  ComponentStatus,
  MovementType,
  StationStatus,
  TicketStatus,
} from "@/generated/prisma/client";
import { DB_TX_OPTIONS, prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import {
  parseOptionalFee,
  restorePartUsagesToStock,
} from "@/modules/service/repair.service";
import type { replaceWithNewSchema } from "@/modules/service/service.schema";
import { formatPartUsageLabel } from "@/modules/service/service-workflow";
import type { z } from "zod";

export async function replaceWithNewComponent(
  input: z.infer<typeof replaceWithNewSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
      include: {
        componentUnit: true,
        station: true,
        partUsages: {
          include: {
            item: { select: { name: true } },
            componentUnit: { select: { serialNumber: true } },
          },
        },
      },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Ticket is already closed");
    }

    const oldUnit = ticket.componentUnit;
    const newUnit = await tx.componentUnit.findUnique({
      where: { id: input.newComponentId },
    });
    if (!newUnit) throw new Error("Replacement component not found");
    if (newUnit.status !== ComponentStatus.IN_STOCK) {
      throw new Error("Replacement unit must be IN_STOCK");
    }
    if (newUnit.itemId !== oldUnit.itemId) {
      throw new Error("Replacement unit must match the faulty product");
    }

    const scrapLoc = await getSystemLocation(tx, "SCRAP");
    const oldLocId = oldUnit.locationId;
    const newSourceLocId = newUnit.locationId;

    const restoredPartsCount =
      ticket.partUsages.length > 0 && input.restoreParts
        ? ticket.partUsages.length
        : 0;
    const scrappedParts =
      ticket.partUsages.length > 0 && !input.restoreParts
        ? ticket.partUsages
        : [];

    if (ticket.partUsages.length > 0) {
      if (input.restoreParts) {
        await restorePartUsagesToStock(tx, {
          ticketId: ticket.id,
          ticketNo: ticket.ticketNo,
          usages: ticket.partUsages,
          staffId,
          notePrefix: "Returned unused test part before replacement:",
          reason: "Returned unused test parts before unit replacement",
        });
      } else {
        const serializedPartIds = ticket.partUsages
          .map((u) => u.componentUnitId)
          .filter((id): id is string => Boolean(id));
        if (serializedPartIds.length > 0) {
          await tx.componentUnit.updateMany({
            where: { id: { in: serializedPartIds } },
            data: {
              status: ComponentStatus.SCRAPPED_RMA,
              locationId: scrapLoc.id,
              stationId: null,
            },
          });
        }
      }
    }

    // 1. Move faulty old unit to Scrap / RMA
    await tx.componentUnit.update({
      where: { id: oldUnit.id },
      data: {
        status: ComponentStatus.SCRAPPED_RMA,
        locationId: scrapLoc.id,
        stationId: null,
      },
    });

    await applyStockDelta(tx, {
      itemId: oldUnit.itemId,
      locationId: oldLocId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: oldUnit.itemId,
      locationId: scrapLoc.id,
      delta: 1,
    });

    await recordMovement(tx, {
      itemId: oldUnit.itemId,
      componentUnitId: oldUnit.id,
      fromLocationId: oldLocId,
      toLocationId: scrapLoc.id,
      movementType: MovementType.SCRAP,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: `Replaced by ${newUnit.serialNumber}`,
      performedById: staffId,
    });

    // 2. Deploy brand-new replacement unit to the School Lab, Station, or Origin Recipient
    const schoolFallbackLoc =
      !ticket.station && !ticket.originLocationId && ticket.schoolId
        ? await tx.location.findFirst({
            where: { schoolId: ticket.schoolId },
            select: { id: true },
          })
        : null;
    const targetLocationId =
      ticket.station?.locationId ??
      ticket.originLocationId ??
      schoolFallbackLoc?.id ??
      (await getSystemLocation(tx, "STAGING")).id;

    await tx.componentUnit.update({
      where: { id: newUnit.id },
      data: {
        status:
          ticket.station || ticket.originLocationId || schoolFallbackLoc
            ? ComponentStatus.DEPLOYED
            : ComponentStatus.IN_TRANSIT_OUT,
        locationId: targetLocationId,
        stationId: ticket.station?.id ?? null,
        funderId: oldUnit.funderId,
        deploymentId: oldUnit.deploymentId,
        warrantyStart: oldUnit.warrantyStart,
        warrantyEnd: oldUnit.warrantyEnd,
      },
    });

    await applyStockDelta(tx, {
      itemId: newUnit.itemId,
      locationId: newSourceLocId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: newUnit.itemId,
      locationId: targetLocationId,
      delta: 1,
    });

    await recordMovement(tx, {
      itemId: newUnit.itemId,
      componentUnitId: newUnit.id,
      fromLocationId: newSourceLocId,
      toLocationId: targetLocationId,
      movementType: MovementType.WARRANTY_REPLACE_OUT,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: ticket.station
        ? `Replaced ${oldUnit.serialNumber} at ${ticket.station.stationCode}`
        : `Replaced ${oldUnit.serialNumber}`,
      performedById: staffId,
    });

    // 3. Link Old <-> New and restore station if no other open tickets
    await tx.replacementRecord.create({
      data: {
        serviceTicketId: ticket.id,
        oldComponentId: oldUnit.id,
        newComponentId: newUnit.id,
        replacementType: input.replacementType,
        notes: input.notes || null,
      },
    });

    if (ticket.station) {
      const otherOpen = await tx.serviceTicket.count({
        where: {
          stationId: ticket.station.id,
          id: { not: ticket.id },
          status: { not: TicketStatus.CLOSED },
        },
      });
      if (otherOpen === 0) {
        await tx.labStation.update({
          where: { id: ticket.station.id },
          data: { status: StationStatus.ACTIVE },
        });
      }
    }

    const parsedFee = parseOptionalFee(input.repairFee);
    const signedByClean = input.returnSignedBy.trim();
    const contactPhoneClean = input.returnContactPhone.trim();
    const proofImageClean = input.returnProofImage.trim();

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        status: TicketStatus.CLOSED,
        closedAt: new Date(),
        technicianId: staffId,
        ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
        returnSignedBy: signedByClean,
        returnContactPhone: contactPhoneClean,
        returnProofImage: proofImageClean,
      },
    });

    const scrappedPartsSuffix =
      scrappedParts.length > 0
        ? ` · test parts scrapped: ${scrappedParts.map(formatPartUsageLabel).join(", ")}`
        : "";

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_REPLACED",
      summary: `Replaced ${oldUnit.serialNumber} with ${newUnit.serialNumber} (${ticket.ticketNo}) · received by ${signedByClean}${scrappedPartsSuffix}`,
      beforeData: {
        status: ticket.status,
        oldSerial: oldUnit.serialNumber,
      },
      afterData: {
        status: TicketStatus.CLOSED,
        oldSerial: oldUnit.serialNumber,
        newSerial: newUnit.serialNumber,
        replacementType: input.replacementType,
        repairFee: parsedFee ?? null,
        returnSignedBy: signedByClean,
        returnContactPhone: contactPhoneClean,
        hasProofPhoto: Boolean(proofImageClean),
        ...(restoredPartsCount > 0 ? { restoredPartsCount } : {}),
        ...(scrappedParts.length > 0
          ? {
              scrappedParts: scrappedParts.map((u) => ({
                itemId: u.itemId,
                itemName: u.item.name,
                componentUnitId: u.componentUnitId,
                serialNumber: u.componentUnit?.serialNumber ?? null,
                quantity: u.quantity,
              })),
            }
          : {}),
      },
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}
