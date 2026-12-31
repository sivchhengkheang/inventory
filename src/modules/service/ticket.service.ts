import {
  ComponentStatus,
  MovementType,
  StaffRole,
  StationStatus,
  TicketStatus,
} from "@/generated/prisma/client";
import { getCurrentStaff } from "@/lib/auth";
import { DB_TX_OPTIONS, prisma } from "@/lib/prisma";
import { isWarrantyActive } from "@/lib/warranty";
import { computeNextYearlyCode, getFixYearPrefix } from "@/lib/yearly-code";
import { recordAuditLog } from "@/modules/audit/audit.service";
import {
  applyStockDelta,
  getSystemLocation,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import { restorePartUsagesToStock } from "@/modules/service/repair.service";
import type {
  assignTechnicianSchema,
  cancelServiceTicketSchema,
  collectFaultySchema,
} from "@/modules/service/service.schema";
import {
  computeStepCounts,
  resolveTicketStage,
  type ServiceWorkflowStage,
} from "@/modules/service/service-workflow";
import type { z } from "zod";

function resolveReceiveDate(raw?: string): Date {
  const clean = raw?.trim();
  if (!clean) return new Date();
  const todayStr = new Date().toISOString().slice(0, 10);
  if (clean === todayStr) return new Date();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T12:00:00`)
    : new Date(clean);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Invalid receive date");
  }
  return parsed;
}

export async function collectFaultyComponent(
  input: z.infer<typeof collectFaultySchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const unit = await tx.componentUnit.findUnique({
      where: { id: input.componentUnitId },
      include: {
        location: {
          include: {
            school: { select: { id: true, name: true, phone: true } },
          },
        },
        station: true,
        funder: { select: { name: true, phone: true } },
        deployment: {
          select: {
            allocationType: true,
            deploymentNo: true,
            recipientName: true,
            recipientPhone: true,
          },
        },
      },
    });

    if (!unit) throw new Error("Component not found");
    if (unit.status !== ComponentStatus.DEPLOYED) {
      throw new Error("Only deployed components can be collected for service");
    }

    const existingOpen = await tx.serviceTicket.findFirst({
      where: {
        componentUnitId: unit.id,
        status: { not: TicketStatus.CLOSED },
      },
      select: { ticketNo: true },
    });
    if (existingOpen) {
      throw new Error(
        `Open service ticket ${existingOpen.ticketNo} already exists for this unit`,
      );
    }

    const bench = await getSystemLocation(tx, "BENCH");
    const fromLocationId = unit.locationId;
    const schoolId = unit.location.schoolId ?? null;
    const stationId = unit.stationId;
    const recipientName =
      unit.location.school?.name ??
      unit.deployment?.recipientName ??
      unit.funder?.name ??
      unit.location.name;
    const recipientPhone =
      unit.deployment?.recipientPhone ??
      unit.location.school?.phone ??
      unit.funder?.phone ??
      null;

    const collectedDate = resolveReceiveDate(input.collectedAt);

    const ticketPrefix = getFixYearPrefix(collectedDate);
    const existingYearTickets = await tx.serviceTicket.findMany({
      where: { ticketNo: { startsWith: ticketPrefix } },
      select: { ticketNo: true },
    });
    const ticketNo = computeNextYearlyCode(
      ticketPrefix,
      existingYearTickets.map((t) => t.ticketNo),
    );

    if (stationId) {
      await tx.labStation.update({
        where: { id: stationId },
        data: { status: StationStatus.INCOMPLETE },
      });
    }

    await tx.componentUnit.update({
      where: { id: unit.id },
      data: {
        status: ComponentStatus.INSPECTING,
        locationId: bench.id,
        stationId: null,
      },
    });

    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: fromLocationId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: bench.id,
      delta: 1,
    });

    const warrantyEligible = isWarrantyActive(unit.warrantyEnd);
    const fullIssueText = `[${input.issueCategory}] ${input.reportedIssue.trim()}`;

    const ticket = await tx.serviceTicket.create({
      data: {
        ticketNo,
        schoolId,
        stationId,
        originLocationId: fromLocationId,
        recipientName,
        recipientPhone,
        componentUnitId: unit.id,
        reportedIssue: fullIssueText,
        intakePhoto: input.intakePhoto?.trim() || null,
        collectedAt: collectedDate,
        technicianId: staffId,
        warrantyEligible,
        status: TicketStatus.COLLECTED,
        createdById: staffId,
      },
    });

    await recordMovement(tx, {
      itemId: unit.itemId,
      componentUnitId: unit.id,
      fromLocationId,
      toLocationId: bench.id,
      movementType: MovementType.COLLECT_IN,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: fullIssueText,
      performedById: staffId,
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_COLLECTED",
      summary: `Collected ${unit.serialNumber} (${ticket.ticketNo}) from ${recipientName}: ${fullIssueText}`,
      afterData: {
        ticketNo: ticket.ticketNo,
        serialNumber: unit.serialNumber,
        schoolId,
        originLocationId: fromLocationId,
        recipientName,
        warrantyEligible,
        hasIntakePhoto: Boolean(ticket.intakePhoto),
        status: TicketStatus.COLLECTED,
      },
      performedById: staffId,
    });

    return ticket;
  }, DB_TX_OPTIONS);
}

export async function assignTicketTechnician(
  input: z.infer<typeof assignTechnicianSchema>,
  staffId: string,
) {
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.serviceTicket.findUnique({
      where: { id: input.ticketId },
      select: { id: true, ticketNo: true, status: true, technicianId: true },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.status === TicketStatus.CLOSED) {
      throw new Error("Closed tickets cannot be reassigned");
    }

    const nextTechId = input.technicianId?.trim() || null;
    let nextTechName = "Unassigned";
    if (nextTechId) {
      const tech = await tx.staffUser.findUnique({
        where: { id: nextTechId },
        select: { id: true, name: true, active: true },
      });
      if (!tech || !tech.active) {
        throw new Error("Selected technician is not active");
      }
      nextTechName = tech.name;
    }

    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: { technicianId: nextTechId },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_ASSIGNED",
      summary: `Assigned ${ticket.ticketNo} to ${nextTechName}`,
      beforeData: { technicianId: ticket.technicianId },
      afterData: { technicianId: nextTechId },
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}

export async function cancelServiceTicket(
  input: z.infer<typeof cancelServiceTicketSchema>,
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
        replacement: { select: { id: true } },
      },
    });
    if (!ticket) throw new Error("Service ticket not found");
    if (ticket.cancelledAt) {
      throw new Error("Service ticket is already cancelled");
    }
    if (ticket.status === TicketStatus.CLOSED || ticket.replacement) {
      throw new Error("Closed or replaced tickets cannot be cancelled");
    }

    const cleanReason = input.reason?.trim() || "Ticket cancelled";

    // Restore any spare parts consumed on this cancelled ticket
    await restorePartUsagesToStock(tx, {
      ticketId: ticket.id,
      ticketNo: ticket.ticketNo,
      usages: ticket.partUsages,
      staffId,
      notePrefix: "Returned from cancelled ticket:",
      reason: cleanReason,
    });

    const schoolLoc = ticket.schoolId
      ? await tx.location.findFirst({
          where: { schoolId: ticket.schoolId },
          select: { id: true },
        })
      : null;
    const hqStock = await getSystemLocation(tx, "STOCK");
    const restoreLocationId =
      ticket.originLocationId ??
      ticket.station?.locationId ??
      schoolLoc?.id ??
      hqStock.id;
    const currentUnitLocId = ticket.componentUnit.locationId;

    await tx.componentUnit.update({
      where: { id: ticket.componentUnitId },
      data: {
        status:
          restoreLocationId === hqStock.id
            ? ComponentStatus.IN_STOCK
            : ComponentStatus.DEPLOYED,
        locationId: restoreLocationId,
        stationId: ticket.stationId,
      },
    });

    if (currentUnitLocId !== restoreLocationId) {
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: currentUnitLocId,
        delta: -1,
      });
      await applyStockDelta(tx, {
        itemId: ticket.componentUnit.itemId,
        locationId: restoreLocationId,
        delta: 1,
      });
    }

    await recordMovement(tx, {
      itemId: ticket.componentUnit.itemId,
      componentUnitId: ticket.componentUnitId,
      fromLocationId: currentUnitLocId,
      toLocationId: restoreLocationId,
      movementType: MovementType.RETURN_TO_SCHOOL,
      quantity: 1,
      referenceType: "SERVICE_TICKET",
      referenceId: ticket.ticketNo,
      note: `Cancelled service ticket: ${cleanReason}`,
      performedById: staffId,
    });

    if (ticket.stationId) {
      const otherOpen = await tx.serviceTicket.count({
        where: {
          stationId: ticket.stationId,
          id: { not: ticket.id },
          status: { not: TicketStatus.CLOSED },
        },
      });
      if (otherOpen === 0) {
        await tx.labStation.update({
          where: { id: ticket.stationId },
          data: { status: StationStatus.ACTIVE },
        });
      }
    }

    const now = new Date();
    await tx.serviceTicket.update({
      where: { id: ticket.id },
      data: {
        cancelledAt: now,
        cancelReason: cleanReason,
        status: TicketStatus.CLOSED,
        closedAt: now,
      },
    });

    await recordAuditLog(tx, {
      entityType: "ServiceTicket",
      entityId: ticket.id,
      action: "SERVICE_CANCELLED",
      summary: `Cancelled ${ticket.ticketNo} and returned ${ticket.componentUnit.serialNumber}: ${cleanReason}`,
      beforeData: { status: ticket.status },
      afterData: {
        status: TicketStatus.CLOSED,
        cancelledAt: now.toISOString(),
        cancelReason: cleanReason,
      },
      reason: cleanReason,
      performedById: staffId,
    });
  }, DB_TX_OPTIONS);
}

export async function listServiceTickets(dateFilter?: {
  gte?: Date;
  lte?: Date;
}) {
  const rows = await prisma.serviceTicket.findMany({
    where: dateFilter ? { collectedAt: dateFilter } : undefined,
    include: {
      school: { select: { id: true, name: true } },
      station: { select: { id: true, stationCode: true } },
      originLocation: { select: { id: true, name: true } },
      componentUnit: {
        select: {
          id: true,
          itemId: true,
          serialNumber: true,
          warrantyEnd: true,
          item: { select: { name: true } },
          deployment: { select: { allocationType: true, deploymentNo: true } },
        },
      },
      technician: { select: { id: true, name: true } },
    },
    orderBy: [{ status: "asc" }, { collectedAt: "desc" }],
    take: 150,
  });

  return rows.map((t) => ({
    ...t,
    repairFee: t.repairFee ? t.repairFee.toString() : null,
  }));
}

const TICKET_DETAIL_INCLUDE = {
  school: {
    select: {
      id: true,
      name: true,
      focalPerson: true,
      phone: true,
      province: true,
      address: true,
    },
  },
  station: {
    select: {
      id: true,
      stationCode: true,
    },
  },
  originLocation: {
    select: { id: true, name: true },
  },
  componentUnit: {
    select: {
      id: true,
      itemId: true,
      serialNumber: true,
      status: true,
      warrantyStart: true,
      warrantyEnd: true,
      item: {
        select: {
          id: true,
          name: true,
          supplier: {
            select: {
              id: true,
              name: true,
              contactName: true,
              phone: true,
              email: true,
              rmaTerms: true,
            },
          },
        },
      },
      funder: { select: { name: true, phone: true } },
      supplier: {
        select: {
          id: true,
          name: true,
          contactName: true,
          phone: true,
          email: true,
          rmaTerms: true,
        },
      },
      deployment: {
        select: {
          id: true,
          deploymentNo: true,
          allocationType: true,
          recipientName: true,
          recipientPhone: true,
        },
      },
    },
  },
  technician: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  partUsages: {
    include: {
      item: { select: { name: true } },
      componentUnit: { select: { id: true, serialNumber: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
  replacement: {
    include: {
      newComponent: {
        select: {
          id: true,
          serialNumber: true,
          item: { select: { name: true } },
        },
      },
      oldComponent: {
        select: { id: true, serialNumber: true },
      },
    },
  },
};

function getActiveTechnicians() {
  return prisma.staffUser.findMany({
    where: {
      active: true,
      role: {
        in: [StaffRole.ADMIN, StaffRole.MANAGER, StaffRole.TECHNICIAN],
      },
    },
    select: { id: true, name: true, role: true },
    orderBy: { name: "asc" },
  });
}

const REPAIR_CATEGORY_ORDER: Record<string, number> = {
  SPARE_PART: 0,
  POWER_ADAPTER: 1,
  CABLE: 2,
  OTHER: 3,
};

async function getRepairSupplies(itemIds: string[]) {
  const [bulkSpareParts, serializedSpareParts, replacementCandidates] =
    await Promise.all([
      prisma.itemCatalog.findMany({
        where: { trackingMode: "BULK" },
        include: {
          balances: {
            where: { location: { code: { in: ["STOCK", "HQ-STOCK"] } } },
            select: { quantity: true },
          },
        },
        orderBy: [{ name: "asc" }],
      }),
      prisma.componentUnit.findMany({
        where: {
          status: ComponentStatus.IN_STOCK,
          item: {
            trackingMode: "SERIALIZED",
            category: {
              in: ["SPARE_PART", "OTHER"],
            },
          },
        },
        select: {
          id: true,
          itemId: true,
          serialNumber: true,
          item: { select: { name: true, category: true } },
          location: { select: { name: true } },
        },
        orderBy: [{ item: { name: "asc" } }, { serialNumber: "asc" }],
        take: 250,
      }),
      itemIds.length > 0
        ? prisma.componentUnit.findMany({
            where: {
              itemId: { in: itemIds },
              status: ComponentStatus.IN_STOCK,
            },
            select: {
              id: true,
              itemId: true,
              serialNumber: true,
              location: { select: { name: true } },
            },
            orderBy: { serialNumber: "asc" },
            take: 250,
          })
        : Promise.resolve([]),
    ]);

  const sortedBulk = [...bulkSpareParts].sort((a, b) => {
    const rankA = REPAIR_CATEGORY_ORDER[a.category] ?? 9;
    const rankB = REPAIR_CATEGORY_ORDER[b.category] ?? 9;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name);
  });

  return {
    bulkSpareParts: sortedBulk.map((b) => ({
      id: b.id,
      name: b.name,
      category: b.category,
      hqQuantity: b.balances[0]?.quantity ?? 0,
    })),
    serializedSpareParts,
    replacementCandidates,
  };
}

export async function getServiceStepCounts(dateFilter?: {
  gte?: Date;
  lte?: Date;
}) {
  const openRows = await prisma.serviceTicket.findMany({
    where: {
      status: { not: TicketStatus.CLOSED },
      cancelledAt: null,
      ...(dateFilter ? { collectedAt: dateFilter } : {}),
    },
    select: {
      status: true,
      decision: true,
      schoolNotifiedAt: true,
      cancelledAt: true,
    },
  });
  return computeStepCounts(openRows);
}

export async function getServiceStepWorkspace(
  stage: Exclude<ServiceWorkflowStage, "CLOSED">,
) {
  const [openRows, technicians, currentStaff] = await Promise.all([
    prisma.serviceTicket.findMany({
      where: {
        status: { not: TicketStatus.CLOSED },
        cancelledAt: null,
      },
      include: TICKET_DETAIL_INCLUDE,
      orderBy: { collectedAt: "desc" },
      take: 150,
    }),
    getActiveTechnicians(),
    getCurrentStaff(),
  ]);

  const stepCounts = computeStepCounts(openRows);
  const matching = openRows.filter((t) => resolveTicketStage(t) === stage);

  const supplies =
    stage === "REPAIR" && matching.length > 0
      ? await getRepairSupplies(
          Array.from(new Set(matching.map((t) => t.componentUnit.itemId))),
        )
      : {
          bulkSpareParts: [],
          serializedSpareParts: [],
          replacementCandidates: [],
        };

  return {
    tickets: matching.map((ticket) => ({
      ...ticket,
      repairFee: ticket.repairFee ? ticket.repairFee.toString() : null,
      partUsages: ticket.partUsages.map((p) => ({
        ...p,
        unitCost: p.unitCost ? p.unitCost.toString() : null,
      })),
    })),
    stepCounts,
    technicians,
    currentStaff: currentStaff
      ? {
          id: currentStaff.id,
          name: currentStaff.name,
          role: currentStaff.role,
        }
      : null,
    ...supplies,
  };
}

export async function getServiceTicketDetail(id: string) {
  const [ticket, technicians, auditLogs, currentStaff] = await Promise.all([
    prisma.serviceTicket.findUnique({
      where: { id },
      include: TICKET_DETAIL_INCLUDE,
    }),
    getActiveTechnicians(),
    prisma.auditLog.findMany({
      where: { entityType: "ServiceTicket", entityId: id },
      include: {
        performedBy: { select: { id: true, name: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getCurrentStaff(),
  ]);

  if (!ticket) return null;

  const supplies = await getRepairSupplies([ticket.componentUnit.itemId]);

  return {
    ticket: {
      ...ticket,
      repairFee: ticket.repairFee ? ticket.repairFee.toString() : null,
      partUsages: ticket.partUsages.map((p) => ({
        ...p,
        unitCost: p.unitCost ? p.unitCost.toString() : null,
      })),
    },
    technicians,
    currentStaff: currentStaff
      ? {
          id: currentStaff.id,
          name: currentStaff.name,
          role: currentStaff.role,
        }
      : null,
    auditLogs,
    ...supplies,
  };
}

export async function getCollectFormData() {
  const [components, otherUnits, technicians, stepCounts, currentStaff] =
    await Promise.all([
      prisma.componentUnit.findMany({
        where: { status: ComponentStatus.DEPLOYED },
        select: {
          id: true,
          itemId: true,
          serialNumber: true,
          warrantyEnd: true,
          item: {
            select: {
              name: true,
              category: true,
              categoryLabel: true,
            },
          },
          location: {
            select: {
              name: true,
              school: {
                select: {
                  id: true,
                  name: true,
                  focalPerson: true,
                  phone: true,
                },
              },
            },
          },
          station: { select: { stationCode: true } },
          funder: { select: { name: true, phone: true } },
          deployment: {
            select: {
              allocationType: true,
              deploymentNo: true,
              recipientName: true,
              recipientPhone: true,
            },
          },
        },
        orderBy: { serialNumber: "asc" },
        take: 2000,
      }),
      prisma.componentUnit.findMany({
        where: { status: { not: ComponentStatus.DEPLOYED } },
        select: {
          id: true,
          serialNumber: true,
          status: true,
          warrantyEnd: true,
          item: {
            select: {
              name: true,
              category: true,
              categoryLabel: true,
            },
          },
          location: { select: { name: true } },
        },
        orderBy: { serialNumber: "asc" },
        take: 1000,
      }),
      getActiveTechnicians(),
      getServiceStepCounts(),
      getCurrentStaff(),
    ]);

  return {
    components,
    otherUnits,
    technicians,
    stepCounts,
    currentStaff: currentStaff
      ? {
          id: currentStaff.id,
          name: currentStaff.name,
          role: currentStaff.role,
        }
      : null,
  };
}
