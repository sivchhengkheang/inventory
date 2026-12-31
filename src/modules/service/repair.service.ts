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
import type {
  consumeRepairPartSchema,
  passQcSchema,
  removeRepairPartSchema,
  returnComponentSchema,
} from "@/modules/service/service.schema";
import { formatPartUsageLabel } from "@/modules/service/service-workflow";
import type { z } from "zod";

type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export interface RestorablePartUsage {
  id: string;
  itemId: string;
  componentUnitId: string | null;
  quantity: number;
  item: { name: string };
  componentUnit?: { serialNumber: string } | null;
}

export function parseOptionalFee(
  raw?: string | null,
): string | null | undefined {
  if (raw === undefined) return undefined;
  const clean = raw?.trim() ?? "";
  if (!clean) return null;
  return Number(clean).toFixed(2);
}

function serializePartUsageForAudit(usage: {
  itemId: string;
  componentUnitId: string | null;
  quantity: number;
  item: { name: string };
  componentUnit?: { serialNumber: string } | null;
}) {
  return {
    itemId: usage.itemId,
    itemName: usage.item.name,
    componentUnitId: usage.componentUnitId,
    serialNumber: usage.componentUnit?.serialNumber ?? null,
    quantity: usage.quantity,
  };
}

export async function restorePartUsagesToStock(
  tx: TxClient,
  params: {
    ticketId?: string;
    ticketNo: string;
    usages: RestorablePartUsage[];
    staffId: string;
    notePrefix: string;
    reason?: string | null;
  },
) {
  if (params.usages.length === 0) return;

  const [hqStock, bench] = await Promise.all([
    getSystemLocation(tx, "STOCK"),
    getSystemLocation(tx, "BENCH"),
  ]);

  for (const usage of params.usages) {
    await applyStockDelta(tx, {
      itemId: usage.itemId,
      locationId: hqStock.id,
      delta: usage.quantity,
    });

    if (usage.componentUnitId) {
      await tx.componentUnit.update({
        where: { id: usage.componentUnitId },
        data: {
          status: ComponentStatus.IN_STOCK,
          locationId: hqStock.id,
          stationId: null,
        },
      });
    }

    await recordMovement(tx, {
      itemId: usage.itemId,
      componentUnitId: usage.componentUnitId ?? undefined,
      fromLocationId: bench.id,
      toLocationId: hqStock.id,
      movementType: MovementType.ADJUSTMENT,
      quantity: usage.quantity,
      referenceType: "SERVICE_TICKET",
      referenceId: params.ticketNo,
      note: `${params.notePrefix} ${formatPartUsageLabel(usage)} back to stock`,
      performedById: params.staffId,
    });
  }

  await tx.repairPartUsage.deleteMany({
    where: { id: { in: params.usages.map((u) => u.id) } },
  });

  if (params.ticketId) {
    const labels = params.usages.map(formatPartUsageLabel);
    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: params.ticketId,
      action: "SERVICE_PART_RESTORED",
      summary: `Restored ${labels.join(", ")} back to stock (${params.ticketNo})`,
      afterData: {
        count: params.usages.length,
        parts: params.usages.map(serializePartUsageForAudit),
      },
      reason: params.reason ?? null,
      performedById: params.staffId,
    });
  }
}

export async function consumeRepairPart(
  input: z.infer<typeof consumeRepairPartSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Cannot consume parts on a closed ticket");
    }

    const item = await tx.itemCatalog.findUnique({
      where: { id: input.itemId },
    });
    if (!item) {
      throw new Error("Select a valid spare part");
    }

    const hqStock = await getSystemLocation(tx, "STOCK");
    const bench = await getSystemLocation(tx, "BENCH");

    let consumedQty = input.quantity;
    let partUnitId: string | null = null;
    let partSerialNumber: string | null = null;
    let sourceLocationId = hqStock.id;
    let unitCost = item.unitCost;
    let summaryLabel = `${consumedQty}x ${item.name}`;

    if (item.trackingMode === "SERIALIZED") {
      if (!input.componentUnitId) {
        throw new Error(`Select a serial number for ${item.name}`);
      }
      const partUnit = await tx.componentUnit.findUnique({
        where: { id: input.componentUnitId },
      });
      if (!partUnit || partUnit.itemId !== item.id) {
        throw new Error("Selected serialized spare part does not match catalog item");
      }
      if (partUnit.status !== ComponentStatus.IN_STOCK) {
        throw new Error(`Spare part ${partUnit.serialNumber} is not IN_STOCK`);
      }
      consumedQty = 1;
      partUnitId = partUnit.id;
      partSerialNumber = partUnit.serialNumber;
      sourceLocationId = partUnit.locationId;
      unitCost = partUnit.unitCost ?? item.unitCost;
      summaryLabel = `${item.name} (${partUnit.serialNumber})`;

      await tx.componentUnit.update({
        where: { id: partUnit.id },
        data: {
          status: ComponentStatus.IN_REPAIR,
          locationId: bench.id,
          stationId: null,
        },
      });
    } else {
      const hqBalance = await tx.stockBalance.findUnique({
        where: {
          itemId_locationId: { itemId: item.id, locationId: hqStock.id },
        },
        select: { quantity: true },
      });
      const availableQty = hqBalance?.quantity ?? 0;
      if (availableQty < consumedQty) {
        throw new Error(
          `Not enough "${item.name}" in stock (${availableQty} available)`,
        );
      }
    }

    await applyStockDelta(tx, {
      itemId: item.id,
      locationId: sourceLocationId,
      delta: -consumedQty,
    });

    const movement = await recordMovement(tx, {
      itemId: item.id,
      componentUnitId: partUnitId ?? undefined,
      fromLocationId: sourceLocationId,
      toLocationId: bench.id,
      movementType: MovementType.REPAIR_CONSUME,
      quantity: consumedQty,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: partUnitId
        ? `Spare part ${summaryLabel} installed during repair`
        : "Spare part consumed during repair",
      performedById: staffId,
    });

    await tx.repairPartUsage.create({
      data: {
        serviceTicketId: ticket.id,
        itemId: item.id,
        componentUnitId: partUnitId,
        quantity: consumedQty,
        unitCost,
        stockMovementId: movement.id,
      },
    });

    if (
      ticket.status === TicketStatus.INSPECTING ||
      ticket.status === TicketStatus.SCHOOL_NOTIFIED
    ) {
      await tx.serviceTicket.update({
        where: { id: ticket.id },
        data: {
          status: TicketStatus.IN_REPAIR,
          technicianId: staffId,
        },
      });
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: { status: ComponentStatus.IN_REPAIR },
      });
    } else if (ticket.technicianId !== staffId) {
      await tx.serviceTicket.update({
        where: { id: ticket.id },
        data: { technicianId: staffId },
      });
    }

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_PART_CONSUMED",
      summary: `Consumed ${summaryLabel} on ${ticket.ticketNo}`,
      afterData: {
        itemId: item.id,
        itemName: item.name,
        componentUnitId: partUnitId,
        serialNumber: partSerialNumber,
        quantity: consumedQty,
      },
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}

export async function removeRepairPart(
  input: z.infer<typeof removeRepairPartSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const usage = await tx.repairPartUsage.findUnique({
      where: { id: input.partUsageId },
      include: {
        serviceTicket: true,
        item: { select: { name: true } },
        componentUnit: { select: { serialNumber: true } },
      },
    });
    if (!usage || usage.serviceTicketId !== input.ticketId) {
      throw new Error("Spare part usage record not found");
    }
    if (
      usage.serviceTicket.status === TicketStatus.CLOSED ||
      usage.serviceTicket.status === TicketStatus.READY_TO_RETURN ||
      usage.serviceTicket.cancelledAt
    ) {
      throw new Error("Cannot remove parts after QC sign-off or ticket close");
    }

    await restorePartUsagesToStock(tx, {
      ticketNo: usage.serviceTicket.ticketNo,
      usages: [usage],
      staffId,
      notePrefix: "Returned",
    });

    if (usage.serviceTicket.technicianId !== staffId) {
      await tx.serviceTicket.update({
        where: { id: usage.serviceTicket.id },
        data: { technicianId: staffId },
      });
    }

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: usage.serviceTicket.id,
      action: "SERVICE_PART_REMOVED",
      summary: `Removed ${formatPartUsageLabel(usage)} on ${usage.serviceTicket.ticketNo}`,
      afterData: serializePartUsageForAudit(usage),
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}

export async function passRepairQc(
  input: z.infer<typeof passQcSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED || ticket.cancelledAt) {
      throw new Error("Ticket is already closed");
    }

    const parsedFee = parseOptionalFee(input.repairFee);

    if (input.outcome === "FAIL") {
      const failNote = input.qcNotes?.trim() || "QC failed — returned for rework";
      await tx.serviceTicket.update({
        where: { id: ticket.id },
        data: {
          qcPassedAt: null,
          qcNotes: failNote,
          technicianId: staffId,
          ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
          status: TicketStatus.IN_REPAIR,
        },
      });
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: { status: ComponentStatus.IN_REPAIR },
      });
      await recordAuditLog(tx, {
        entityType: "ServiceTicket",
        entityId: ticket.id,
        action: "SERVICE_QC_FAILED",
        summary: `QC failed on ${ticket.ticketNo}: ${failNote}`,
        beforeData: { status: ticket.status },
        afterData: { status: TicketStatus.IN_REPAIR },
        performedById: staffId,
      });
      return;
    }

    const notes = input.qcNotes?.trim() || "QC passed";
    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        qcPassedAt: new Date(),
        qcNotes: notes,
        technicianId: staffId,
        ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
        status: TicketStatus.READY_TO_RETURN,
      },
    });

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: { status: ComponentStatus.QC_TESTING },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_QC_PASSED",
      summary: `Passed QC on ${ticket.ticketNo}: ${notes}`,
      beforeData: { status: ticket.status },
      afterData: { status: TicketStatus.READY_TO_RETURN, repairFee: parsedFee ?? null },
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}

export async function returnRepairedComponent(
  input: z.infer<typeof returnComponentSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
      include: {
        componentUnit: true,
        station: true,
        school: { select: { name: true } },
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

    const restoredPartsCount =
      input.restoreParts && ticket.partUsages.length > 0
        ? ticket.partUsages.length
        : 0;
    if (restoredPartsCount > 0) {
      await restorePartUsagesToStock(tx, {
        ticketId: ticket.id,
        ticketNo: ticket.ticketNo,
        usages: ticket.partUsages,
        staffId,
        notePrefix: "Returned unused test part:",
        reason:
          input.notes?.trim() || "Returned unused test parts before closing",
      });
    }

    const fromLocationId = ticket.componentUnit.locationId;
    const schoolLoc =
      ticket.schoolId && !ticket.station && !ticket.originLocationId
        ? await tx.location.findFirst({
            where: { schoolId: ticket.schoolId },
            select: { id: true },
          })
        : null;
    const originTargetLocationId =
      ticket.station?.locationId ??
      ticket.originLocationId ??
      schoolLoc?.id ??
      null;

    let installedPartStatus: ComponentStatus;
    let installedPartLocationId: string;
    let installedPartStationId: string | null = null;

    if (input.destination === "ORIGINAL_STATION" && originTargetLocationId) {
      installedPartStatus = ComponentStatus.DEPLOYED;
      installedPartLocationId = originTargetLocationId;
      installedPartStationId = ticket.station?.id ?? null;
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.DEPLOYED,
          locationId: originTargetLocationId,
          stationId: ticket.station?.id ?? null,
        },
      });

      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: originTargetLocationId,
        delta: 1,
      });

      const destLabel = ticket.station
        ? ticket.station.stationCode
        : ticket.school?.name ?? ticket.recipientName ?? "origin recipient";

      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: originTargetLocationId,
        movementType: MovementType.RETURN_TO_SCHOOL,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: input.notes?.trim() || `Returned to ${destLabel}`,
        performedById: staffId,
      });

      if (ticket.station) {
        const otherOpenTickets = await tx.serviceTicket.count({
          where: {
            stationId: ticket.station.id,
            id: { not: ticket.id },
            status: { not: TicketStatus.CLOSED },
          },
        });

        if (otherOpenTickets === 0) {
          await tx.labStation.update({
            where: { id: ticket.station.id },
            data: { status: StationStatus.ACTIVE },
          });
        }
      }
    } else if (input.destination === "SCRAP") {
      const scrap = await getSystemLocation(tx, "SCRAP");
      installedPartStatus = ComponentStatus.SCRAPPED_RMA;
      installedPartLocationId = scrap.id;
      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.SCRAPPED_RMA,
          locationId: scrap.id,
          stationId: null,
        },
      });

      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: scrap.id,
        delta: 1,
      });

      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: scrap.id,
        movementType: MovementType.SCRAP,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: input.notes?.trim() || "Scrapped / RMA from service",
        performedById: staffId,
      });
    } else {
      const refurb = await getSystemLocation(tx, "REFURB");
      installedPartStatus = ComponentStatus.REFURBISHED;
      installedPartLocationId = refurb.id;

      await tx.componentUnit.update({
        where: { id: ticket.componentUnitId },
        data: {
          status: ComponentStatus.REFURBISHED,
          locationId: refurb.id,
          stationId: null,
        },
      });

      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: fromLocationId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: refurb.id,
        delta: 1,
      });

      await recordMovement(tx, {
        itemId: ticket.componentUnit.itemId,
        componentUnitId: ticket.componentUnitId,
        fromLocationId,
        toLocationId: refurb.id,
        movementType: MovementType.TRANSFER,
        quantity: 1,
        referenceType: "SERVICE_TICKET",
        referenceId: ticket.ticketNo,
        note: input.notes?.trim() || "Placed in refurbished stock",
        performedById: staffId,
      });
    }

    if (!input.restoreParts) {
      const serializedPartIds = ticket.partUsages
        .map((u) => u.componentUnitId)
        .filter((id): id is string => Boolean(id));
      if (serializedPartIds.length > 0) {
        await tx.componentUnit.updateMany({
          where: { id: { in: serializedPartIds } },
          data: {
            status: installedPartStatus,
            locationId: installedPartLocationId,
            stationId: installedPartStationId,
          },
        });
      }
    }

    const parsedFee = parseOptionalFee(input.repairFee);
    const signedByClean = input.returnSignedBy?.trim() || null;
    const contactPhoneClean = input.returnContactPhone?.trim() || null;
    const proofImageClean = input.returnProofImage?.trim() || null;

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        status: TicketStatus.CLOSED,
        closedAt: new Date(),
        technicianId: staffId,
        ...(parsedFee !== undefined ? { repairFee: parsedFee } : {}),
        ...(input.destination === "ORIGINAL_STATION"
          ? {
              returnSignedBy: signedByClean,
              returnContactPhone: contactPhoneClean,
              returnProofImage: proofImageClean,
            }
          : {}),
      },
    });

    const installedParts = input.restoreParts ? [] : ticket.partUsages;
    const partsSuffix =
      installedParts.length > 0
        ? ` · parts: ${installedParts.map(formatPartUsageLabel).join(", ")}`
        : "";

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_CLOSED",
      summary:
        (input.destination === "ORIGINAL_STATION"
          ? `Returned unit (${ticket.ticketNo}) to ${ticket.station?.stationCode ?? ticket.school?.name ?? ticket.recipientName ?? "origin"}${signedByClean ? ` (signed by ${signedByClean})` : ""}`
          : input.destination === "SCRAP"
            ? `Moved unit (${ticket.ticketNo}) to Scrap/RMA`
            : `Moved repaired unit (${ticket.ticketNo}) to refurbished stock`) +
        partsSuffix,
      beforeData: { status: ticket.status },
      afterData: {
        status: TicketStatus.CLOSED,
        destination: input.destination,
        ...(installedParts.length > 0
          ? { partsUsed: installedParts.map(serializePartUsageForAudit) }
          : {}),
        ...(restoredPartsCount > 0 ? { restoredPartsCount } : {}),
        ...(input.destination === "ORIGINAL_STATION"
          ? {
              returnSignedBy: signedByClean,
              returnContactPhone: contactPhoneClean,
              hasProofPhoto: Boolean(proofImageClean),
            }
          : {}),
      },
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}
