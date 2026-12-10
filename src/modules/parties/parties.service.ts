import {
  ComponentStatus,
  LocationType,
  MovementType,
  StationStatus,
  TicketStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { buildBaseCodeFromName, resolveUniqueCode } from "@/lib/categories";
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

async function ensureUnlinkedSchoolLocationsLinked() {
  const unlinked = await prisma.location.findMany({
    where: {
      type: LocationType.SCHOOL_LAB,
      schoolId: null,
      isSystem: false,
    },
    orderBy: { createdAt: "asc" },
  });
  if (unlinked.length === 0) return;

  await prisma.$transaction(async (tx) => {
    for (const loc of unlinked) {
      let school = await tx.school.findFirst({
        where: { name: { equals: loc.name.trim(), mode: "insensitive" } },
      });
      if (!school) {
        const schoolCode = await resolveUniqueCode(
          buildBaseCodeFromName(loc.name, "SCH"),
          async (candidate) => {
            const hit = await tx.school.findFirst({
              where: { code: { equals: candidate, mode: "insensitive" } },
              select: { id: true },
            });
            return Boolean(hit);
          }
        );
        school = await tx.school.create({
          data: {
            name: loc.name.trim(),
            code: schoolCode,
            address: loc.mapUrl || null,
          },
        });
      }
      await tx.location.update({
        where: { id: loc.id },
        data: {
          schoolId: school.id,
          name: "Computer Lab 1",
        },
      });
    }
  });
}

export async function listSchools() {
  await ensureUnlinkedSchoolLocationsLinked();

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
    const mapUrl =
      s.locations.find((l) => l.mapUrl)?.mapUrl ??
      (s.address?.startsWith("http") ? s.address : null);

    return {
      id: s.id,
      name: s.name,
      code: s.code,
      province: s.province,
      focalPerson: s.focalPerson,
      phone: s.phone,
      mapUrl,
      labCount: s.locations.length,
      totalItems: labComponents.length + bulkTotal,
      inRepairCount,
      deploymentsCount: s._count.deployments,
      ticketsCount: s._count.tickets,
    };
  });
}

export async function listUnlinkedSchoolLocations() {
  return prisma.location.findMany({
    where: {
      isSystem: false,
      schoolId: null,
    },
    select: {
      id: true,
      name: true,
      type: true,
      typeLabel: true,
      mapUrl: true,
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
}

export async function createSchool(
  input: z.infer<typeof createSchoolSchema>
) {
  return prisma.$transaction(async (tx) => {
    const existingById = input.locationId
      ? await tx.location.findFirst({
          where: { id: input.locationId, schoolId: null, isSystem: false },
        })
      : null;

    const existingByName =
      !existingById
        ? await tx.location.findFirst({
            where: {
              schoolId: null,
              isSystem: false,
              name: { equals: input.name.trim(), mode: "insensitive" },
            },
          })
        : null;

    const linkedLoc = existingById ?? existingByName;

    const requestedCode = input.code?.trim().toUpperCase() || null;
    const generatedCode =
      requestedCode ??
      (await resolveUniqueCode(
        buildBaseCodeFromName(input.name, "SCH"),
        async (candidate) => {
          const hit = await tx.school.findFirst({
            where: { code: { equals: candidate, mode: "insensitive" } },
            select: { id: true },
          });
          return Boolean(hit);
        }
      ));

    const school = await tx.school.create({
      data: {
        name: input.name.trim(),
        code: generatedCode,
        province: input.province || null,
        address: input.address || linkedLoc?.mapUrl || null,
        focalPerson: input.focalPerson || null,
        phone: input.phone || null,
      },
    });

    if (linkedLoc) {
      await tx.location.update({
        where: { id: linkedLoc.id },
        data: {
          schoolId: school.id,
          type: LocationType.SCHOOL_LAB,
          name: input.initialLabName?.trim() || linkedLoc.name,
        },
      });
    } else {
      const labName = input.initialLabName?.trim() || "Computer Lab 1";
      const baseCode = (school.code || school.id.slice(-6)).toUpperCase();
      const labCode = await resolveUniqueCode(
        `SCH-${baseCode}-LAB1`,
        async (candidate) => {
          const hit = await tx.location.findFirst({
            where: { code: { equals: candidate, mode: "insensitive" } },
            select: { id: true },
          });
          return Boolean(hit);
        }
      );
      await tx.location.create({
        data: {
          code: labCode,
          name: labName,
          type: LocationType.SCHOOL_LAB,
          schoolId: school.id,
          isSystem: false,
        },
      });
    }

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

  const nextName = input.name.trim();
  const duplicate = school.locations.find(
    (l) => l.name.toLowerCase() === nextName.toLowerCase()
  );
  if (duplicate) {
    throw new Error(`Lab "${duplicate.name}" already exists in this school`);
  }

  const nextNum = school.locations.length + 1;
  const baseCode = (school.code || school.id.slice(-6)).toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  const inheritedMapUrl =
    school.locations.find((l) => l.mapUrl)?.mapUrl ??
    (school.address?.startsWith("http") ? school.address : null);

  return prisma.location.create({
    data: {
      code: `SCH-${baseCode}-LAB${nextNum}-${suffix}`,
      name: nextName,
      type: LocationType.SCHOOL_LAB,
      schoolId: school.id,
      mapUrl: inheritedMapUrl,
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
        ...(input.address !== undefined
          ? { address: input.address?.trim() || null }
          : {}),
      },
    });

    if (input.address !== undefined) {
      await tx.location.updateMany({
        where: {
          schoolId: input.schoolId,
          type: LocationType.SCHOOL_LAB,
        },
        data: { mapUrl: input.address?.trim() || null },
      });
    }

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
