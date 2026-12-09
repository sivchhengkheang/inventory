import {
  ComponentStatus,
  LocationType,
  MovementType,
  StationStatus,
  TicketStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { calculateWarrantyEnd } from "@/lib/warranty";
import {
  applyStockDelta,
  recordMovement,
} from "@/modules/inventory/ledger.service";
import type {
  attachComponentToStationSchema,
  createFounderSchema,
  createSchoolLabSchema,
  createSchoolSchema,
  updateFounderContactsSchema,
  updateSchoolContactsSchema,
  updateStationNotesSchema,
} from "@/modules/parties/parties.schema";
import type { z } from "zod";

export async function listFounders() {
  return prisma.founder.findMany({
    include: {
      _count: {
        select: { deployments: true, stations: true, components: true },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function createFounder(
  input: z.infer<typeof createFounderSchema>
) {
  return prisma.founder.create({
    data: {
      name: input.name,
      organization: input.organization || null,
      phone: input.phone || null,
      email: input.email || null,
      notes: input.notes || null,
    },
  });
}

export async function listSchools() {
  const schools = await prisma.school.findMany({
    include: {
      locations: {
        where: { type: LocationType.SCHOOL_LAB },
        include: {
          components: {
            where: { status: { not: ComponentStatus.SCRAPPED_RMA } },
            select: { id: true, status: true },
          },
          balances: {
            where: {
              quantity: { gt: 0 },
              item: { trackingMode: TrackingMode.BULK },
            },
            select: { quantity: true },
          },
        },
      },
      _count: {
        select: { deployments: true, tickets: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return schools.map((s) => {
    const labComponents = s.locations.flatMap((l) => l.components);
    const bulkTotal = s.locations.reduce(
      (sum, l) => sum + l.balances.reduce((bSum, b) => bSum + b.quantity, 0),
      0
    );
    const inRepairCount = labComponents.filter(
      (c) =>
        c.status === ComponentStatus.IN_REPAIR ||
        c.status === ComponentStatus.INSPECTING ||
        c.status === ComponentStatus.QC_TESTING ||
        c.status === ComponentStatus.IN_TRANSIT_IN
    ).length;

    return {
      id: s.id,
      name: s.name,
      code: s.code,
      province: s.province,
      focalPerson: s.focalPerson,
      phone: s.phone,
      labCount: s.locations.length,
      totalItems: labComponents.length + bulkTotal,
      inRepairCount,
      deploymentsCount: s._count.deployments,
      ticketsCount: s._count.tickets,
    };
  });
}

export async function createSchool(
  input: z.infer<typeof createSchoolSchema>
) {
  return prisma.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: {
        name: input.name,
        code: input.code ? input.code.toUpperCase() : null,
        province: input.province || null,
        address: input.address || null,
        focalPerson: input.focalPerson || null,
        phone: input.phone || null,
      },
    });

    const labName = input.initialLabName?.trim() || "Computer Lab 1";
    const baseCode = (school.code || school.id.slice(-6)).toUpperCase();
    await tx.location.create({
      data: {
        code: `SCH-${baseCode}-LAB1`,
        name: labName,
        type: LocationType.SCHOOL_LAB,
        schoolId: school.id,
        isSystem: false,
      },
    });

    return school;
  });
}

export async function createSchoolLab(
  input: z.infer<typeof createSchoolLabSchema>
) {
  const school = await prisma.school.findUnique({
    where: { id: input.schoolId },
    include: {
      locations: { where: { type: LocationType.SCHOOL_LAB } },
    },
  });
  if (!school) throw new Error("School not found");

  const nextNum = school.locations.length + 1;
  const baseCode = (school.code || school.id.slice(-6)).toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();

  return prisma.location.create({
    data: {
      code: `SCH-${baseCode}-LAB${nextNum}-${suffix}`,
      name: input.name,
      type: LocationType.SCHOOL_LAB,
      schoolId: school.id,
      isSystem: false,
    },
  });
}

export async function getSchoolDetail(schoolId: string) {
  return prisma.school.findUnique({
    where: { id: schoolId },
    include: {
      locations: {
        where: { type: LocationType.SCHOOL_LAB },
        orderBy: { name: "asc" },
        include: {
          balances: {
            where: {
              quantity: { gt: 0 },
              item: { trackingMode: TrackingMode.BULK },
            },
            select: {
              id: true,
              quantity: true,
              item: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  model: true,
                  category: true,
                  uom: true,
                },
              },
            },
            orderBy: { item: { name: "asc" } },
          },
          components: {
            where: { status: { not: ComponentStatus.SCRAPPED_RMA } },
            select: {
              id: true,
              serialNumber: true,
              model: true,
              status: true,
              warrantyEnd: true,
              item: {
                select: { id: true, sku: true, name: true, model: true, category: true },
              },
              founder: { select: { id: true, name: true } },
              deployment: {
                select: { id: true, deploymentNo: true, handoverDate: true },
              },
              tickets: {
                where: { status: { not: "CLOSED" } },
                select: { id: true, ticketNo: true, status: true },
              },
            },
            orderBy: [{ item: { category: "asc" } }, { serialNumber: "asc" }],
          },
        },
      },
      deployments: {
        include: {
          founder: { select: { name: true } },
          labLocation: { select: { name: true } },
        },
        orderBy: { handoverDate: "desc" },
      },
      tickets: {
        where: { status: { not: "CLOSED" } },
        include: {
          componentUnit: {
            select: {
              serialNumber: true,
              item: { select: { name: true } },
            },
          },
          station: { select: { stationCode: true } },
        },
        orderBy: { collectedAt: "desc" },
      },
    },
  });
}

export async function getStationDetail(schoolId: string, stationId: string) {
  const [station, availableSpares] = await Promise.all([
    prisma.labStation.findFirst({
      where: {
        id: stationId,
        location: { schoolId },
      },
      include: {
        location: {
          include: {
            school: {
              select: {
                id: true,
                name: true,
                code: true,
                province: true,
                focalPerson: true,
                phone: true,
              },
            },
            balances: {
              where: {
                quantity: { gt: 0 },
                item: { trackingMode: TrackingMode.BULK },
              },
              select: {
                id: true,
                quantity: true,
                item: {
                  select: { id: true, sku: true, name: true, category: true },
                },
              },
              orderBy: { item: { name: "asc" } },
            },
          },
        },
        founder: { select: { id: true, name: true, organization: true } },
        deployment: {
          select: {
            id: true,
            deploymentNo: true,
            handoverDate: true,
            warrantyMonths: true,
          },
        },
        components: {
          select: {
            id: true,
            serialNumber: true,
            status: true,
            warrantyStart: true,
            warrantyEnd: true,
            item: {
              select: { id: true, sku: true, name: true, category: true },
            },
          },
          orderBy: { item: { category: "asc" } },
        },
        tickets: {
          include: {
            componentUnit: {
              select: {
                id: true,
                serialNumber: true,
                item: { select: { sku: true, name: true } },
              },
            },
            replacement: {
              include: {
                oldComponent: { select: { id: true, serialNumber: true } },
                newComponent: { select: { id: true, serialNumber: true } },
              },
            },
            partUsages: {
              include: { item: { select: { sku: true, name: true } } },
            },
          },
          orderBy: { collectedAt: "desc" },
        },
      },
    }),
    prisma.componentUnit.findMany({
      where: {
        status: { in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED] },
      },
      select: {
        id: true,
        serialNumber: true,
        status: true,
        item: { select: { sku: true, name: true, category: true } },
        location: { select: { name: true } },
      },
      orderBy: [{ item: { category: "asc" } }, { serialNumber: "asc" }],
      take: 150,
    }),
  ]);

  if (!station) return null;

  return {
    station: {
      ...station,
      tickets: station.tickets.map((t) => ({
        ...t,
        partUsages: t.partUsages.map((p) => ({
          ...p,
          unitCost: p.unitCost ? p.unitCost.toString() : null,
        })),
      })),
    },
    availableSpares,
  };
}

export async function updateStationNotes(
  input: z.infer<typeof updateStationNotesSchema>
) {
  return prisma.labStation.update({
    where: { id: input.stationId },
    data: { notes: input.notes || null },
  });
}

export async function attachComponentToStation(
  input: z.infer<typeof attachComponentToStationSchema>,
  staffId: string
) {
  return prisma.$transaction(async (tx) => {
    const station = await tx.labStation.findUnique({
      where: { id: input.stationId },
      include: { deployment: true },
    });
    if (!station) throw new Error("Station not found");

    const unit = await tx.componentUnit.findUnique({
      where: { id: input.componentUnitId },
    });
    if (!unit) throw new Error("Component not found");
    if (
      unit.status !== ComponentStatus.IN_STOCK &&
      unit.status !== ComponentStatus.REFURBISHED
    ) {
      throw new Error(`Component is not available (${unit.status})`);
    }

    const fromLocationId = unit.locationId;
    const handoverDate = station.deployment?.handoverDate ?? new Date();
    const warrantyMonths = station.deployment?.warrantyMonths ?? 12;

    await tx.componentUnit.update({
      where: { id: unit.id },
      data: {
        status: ComponentStatus.DEPLOYED,
        locationId: station.locationId,
        stationId: station.id,
        founderId: station.founderId,
        deploymentId: station.deploymentId,
        warrantyStart: unit.warrantyStart ?? handoverDate,
        warrantyEnd:
          unit.warrantyEnd ?? calculateWarrantyEnd(handoverDate, warrantyMonths),
      },
    });

    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: fromLocationId,
      delta: -1,
    });
    await applyStockDelta(tx, {
      itemId: unit.itemId,
      locationId: station.locationId,
      delta: 1,
    });

    await recordMovement(tx, {
      itemId: unit.itemId,
      componentUnitId: unit.id,
      fromLocationId,
      toLocationId: station.locationId,
      movementType: MovementType.DEPLOY_OUT,
      quantity: 1,
      referenceType: "LAB_STATION",
      referenceId: station.stationCode,
      note: `Attached to ${station.stationCode}`,
      performedById: staffId,
    });

    const openTickets = await tx.serviceTicket.count({
      where: {
        stationId: station.id,
        status: { not: TicketStatus.CLOSED },
      },
    });
    if (openTickets === 0 && station.status === StationStatus.INCOMPLETE) {
      await tx.labStation.update({
        where: { id: station.id },
        data: { status: StationStatus.ACTIVE },
      });
    }
  });
}

export async function updateFounderContacts(
  input: z.infer<typeof updateFounderContactsSchema>,
  performedById: string
) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.founder.findUnique({
      where: { id: input.founderId },
    });
    if (!before) throw new Error("Founder not found");

    const updated = await tx.founder.update({
      where: { id: input.founderId },
      data: {
        organization: input.organization?.trim() || null,
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });

    await recordAuditLog(tx, {
      entityType: "Founder",
      entityId: before.id,
      action: "FOUNDER_CONTACTS_UPDATED",
      summary: `Updated contacts for ${before.name}`,
      beforeData: {
        organization: before.organization,
        phone: before.phone,
        email: before.email,
      },
      afterData: {
        organization: updated.organization,
        phone: updated.phone,
        email: updated.email,
      },
      performedById,
    });

    return updated;
  });
}

export async function updateSchoolContacts(
  input: z.infer<typeof updateSchoolContactsSchema>,
  performedById: string
) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.school.findUnique({
      where: { id: input.schoolId },
    });
    if (!before) throw new Error("School not found");

    const updated = await tx.school.update({
      where: { id: input.schoolId },
      data: {
        province: input.province?.trim() || null,
        focalPerson: input.focalPerson?.trim() || null,
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
      },
    });

    await recordAuditLog(tx, {
      entityType: "School",
      entityId: before.id,
      action: "SCHOOL_CONTACTS_UPDATED",
      summary: `Updated contacts for ${before.name}`,
      beforeData: {
        province: before.province,
        focalPerson: before.focalPerson,
        phone: before.phone,
      },
      afterData: {
        province: updated.province,
        focalPerson: updated.focalPerson,
        phone: updated.phone,
      },
      performedById,
    });

    return updated;
  });
}

export async function getFounderDetail(id: string) {
  return prisma.founder.findUnique({
    where: { id },
    include: {
      deployments: {
        include: {
          school: { select: { id: true, name: true, province: true } },
          labLocation: { select: { id: true, name: true } },
          components: {
            select: {
              id: true,
              serialNumber: true,
              status: true,
              warrantyEnd: true,
              item: { select: { sku: true, name: true, category: true, unitPrice: true } },
            },
          },
        },
        orderBy: { handoverDate: "desc" },
      },
      stations: {
        include: {
          location: {
            select: {
              id: true,
              name: true,
              school: { select: { id: true, name: true, province: true } },
            },
          },
        },
      },
      components: {
        include: {
          item: {
            select: { sku: true, name: true, model: true, category: true, unitPrice: true },
          },
          location: {
            select: { id: true, name: true, school: { select: { id: true, name: true } } },
          },
        },
        orderBy: [{ item: { category: "asc" } }, { serialNumber: "asc" }],
      },
    },
  });
}
