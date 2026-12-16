import {
  DeploymentSegmentType,
  ItemCategory,
  LocationType,
  LookupKind,
} from "@/generated/prisma/client";
import { normalizeUnitPrice } from "@/modules/catalog/catalog.service";
import type { DeploymentSegmentRecord } from "@/modules/deployments/custom-segments";
import {
  buildBaseCodeFromName,
  formatCategoryLabel,
  normalizeCategoryCode,
  resolveUniqueCode,
} from "@/lib/categories";
import { prisma } from "@/lib/prisma";
import { listCatalogItems } from "@/modules/catalog/catalog.service";
import type {
  createLocationSchema,
  createStaffSchema,
  updateLocationSchema,
  updateLookupSchema,
  updateStaffProfileSchema,
  updateStaffRoleSchema,
  upsertDeploymentSegmentSchema,
} from "@/modules/settings/settings.schema";
import type { z } from "zod";

const CORE_CATEGORY_CODES = new Set([
  "MINI_PC",
  "MONITOR",
  "KEYBOARD",
  "MOUSE_PAD",
  "SPARE_PART",
]);

const CORE_LOCATION_TYPE_CODES = new Set(["HQ_STOCK", "SCHOOL_LAB"]);
const KNOWN_LOCATION_TYPES = new Set<string>(Object.values(LocationType));

async function resolveLocationType(
  typeCode: string,
  typeLabel?: string | null
): Promise<{ type: LocationType; typeLabel: string | null }> {
  const normalized = normalizeCategoryCode(typeCode);
  const lookup = await prisma.catalogLookup.findFirst({
    where: { kind: LookupKind.LOCATION_TYPE, code: normalized },
    select: { label: true },
  });
  const resolvedLabel = typeLabel?.trim() || lookup?.label || null;

  if (KNOWN_LOCATION_TYPES.has(normalized)) {
    return {
      type: normalized as LocationType,
      typeLabel: resolvedLabel,
    };
  }
  return {
    type: LocationType.HQ_STOCK,
    typeLabel: resolvedLabel || formatCategoryLabel(typeCode),
  };
}

export async function listLocations() {
  const rows = await prisma.location.findMany({
    include: {
      parent: true,
      school: true,
      balances: {
        where: { quantity: { gt: 0 } },
        select: {
          quantity: true,
          item: { select: { trackingMode: true } },
        },
      },
      _count: {
        select: {
          components: true,
          movesFrom: true,
          movesTo: true,
          deployments: true,
          stations: true,
          stocktakeSessions: true,
        },
      },
    },
    orderBy: [{ isSystem: "desc" }, { type: "asc" }, { name: "asc" }],
  });

  return rows.map((loc) => {
    const bulkStockQty = loc.balances
      .filter((b) => b.item.trackingMode === "BULK")
      .reduce((sum, b) => sum + b.quantity, 0);
    const hasHistory =
      bulkStockQty > 0 ||
      loc._count.components > 0 ||
      loc._count.movesFrom > 0 ||
      loc._count.movesTo > 0 ||
      loc._count.deployments > 0 ||
      loc._count.stations > 0 ||
      loc._count.stocktakeSessions > 0;
    return {
      id: loc.id,
      code: loc.code,
      name: loc.name,
      type: loc.type,
      typeLabel: loc.typeLabel,
      isSystem: loc.isSystem,
      school: loc.school,
      mapUrl: loc.mapUrl,
      stockQuantity: loc._count.components + bulkStockQty,
      canDelete: !loc.isSystem && !hasHistory,
    };
  });
}

export async function listStockListsData() {
  const [catalog, lookups, locations, segments] = await Promise.all([
    listCatalogItems(),
    prisma.catalogLookup.findMany({
      orderBy: [{ kind: "asc" }, { label: "asc" }],
    }),
    listLocations(),
    listDeploymentSegments(false),
  ]);

  const enrichLookup = (row: (typeof lookups)[number]) => {
    const labelLower = row.label.toLowerCase();
    const codeLower = row.code.toLowerCase();
    let usedCount = 0;

    if (row.kind === LookupKind.CATEGORY) {
      usedCount = catalog.items.filter(
        (i) =>
          i.category === row.code ||
          (i.categoryLabel && i.categoryLabel.toLowerCase() === labelLower)
      ).length;
    } else if (row.kind === LookupKind.BRAND) {
      usedCount = catalog.items.filter(
        (i) => i.brand && i.brand.toLowerCase() === labelLower
      ).length;
    } else if (row.kind === LookupKind.LOCATION_TYPE) {
      usedCount = locations.filter((loc) =>
        loc.typeLabel
          ? loc.typeLabel.toLowerCase() === labelLower
          : loc.type === row.code
      ).length;
    } else {
      usedCount = catalog.items.filter(
        (i) =>
          i.uom.toLowerCase() === codeLower ||
          i.uom.toLowerCase() === labelLower
      ).length;
    }

    const isCore =
      (row.kind === LookupKind.CATEGORY && CORE_CATEGORY_CODES.has(row.code)) ||
      (row.kind === LookupKind.LOCATION_TYPE &&
        CORE_LOCATION_TYPE_CODES.has(row.code));

    return {
      id: row.id,
      kind: row.kind,
      code: row.code,
      label: row.label,
      usedCount,
      isCore,
      canDelete: !isCore && usedCount === 0,
    };
  };

  const enriched = lookups.map(enrichLookup);

  return {
    items: catalog.items,
    categories: enriched.filter((l) => l.kind === LookupKind.CATEGORY),
    brands: enriched.filter((l) => l.kind === LookupKind.BRAND),
    units: enriched.filter((l) => l.kind === LookupKind.UNIT),
    locationTypes: enriched.filter((l) => l.kind === LookupKind.LOCATION_TYPE),
    locations,
    segments,
  };
}

export async function listStaffUsers() {
  return prisma.staffUser.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

export async function createLocation(
  input: z.infer<typeof createLocationSchema>
) {
  const name = input.name.trim();
  const resolvedType = await resolveLocationType(input.type, input.typeLabel);
  const mapUrl = input.mapUrl?.trim() || null;

  if (resolvedType.type === LocationType.SCHOOL_LAB) {
    const labName = input.initialLabName?.trim() || "Computer Lab 1";
    const requestedCode = input.code?.trim().toUpperCase();

    return prisma.$transaction(async (tx) => {
      const duplicateSchool = await tx.school.findFirst({
        where: { name: { equals: name, mode: "insensitive" } },
      });
      if (duplicateSchool) {
        throw new Error(`School "${duplicateSchool.name}" already exists`);
      }

      const schoolCode = await resolveUniqueCode(
        buildBaseCodeFromName(name, "SCH"),
        async (candidate) => {
          const hit = await tx.school.findFirst({
            where: { code: { equals: candidate, mode: "insensitive" } },
            select: { id: true },
          });
          return Boolean(hit);
        }
      );

      const school = await tx.school.create({
        data: {
          name,
          code: schoolCode,
          province: input.province?.trim() || null,
          focalPerson: input.focalPerson?.trim() || null,
          phone: input.phone?.trim() || null,
          address: mapUrl,
        },
      });

      let labCode = requestedCode;
      if (labCode) {
        const duplicateCode = await tx.location.findFirst({
          where: { code: { equals: labCode, mode: "insensitive" } },
        });
        if (duplicateCode) {
          throw new Error(
            `Location "${duplicateCode.name}" (${duplicateCode.code}) already exists`
          );
        }
      } else {
        labCode = await resolveUniqueCode(
          `SCH-${schoolCode}-LAB1`,
          async (candidate) => {
            const hit = await tx.location.findFirst({
              where: { code: { equals: candidate, mode: "insensitive" } },
              select: { id: true },
            });
            return Boolean(hit);
          }
        );
      }

      return tx.location.create({
        data: {
          code: labCode,
          name: labName,
          type: LocationType.SCHOOL_LAB,
          typeLabel: resolvedType.typeLabel,
          parentId: input.parentId || null,
          schoolId: school.id,
          mapUrl,
          isSystem: false,
        },
      });
    });
  }

  const duplicateName = await prisma.location.findFirst({
    where: {
      schoolId: null,
      name: { equals: name, mode: "insensitive" },
    },
  });
  if (duplicateName) {
    throw new Error(`Location "${duplicateName.name}" already exists`);
  }

  let code = input.code?.trim().toUpperCase();
  if (code) {
    const duplicateCode = await prisma.location.findFirst({
      where: { code: { equals: code, mode: "insensitive" } },
    });
    if (duplicateCode) {
      throw new Error(
        `Location "${duplicateCode.name}" (${duplicateCode.code}) already exists`
      );
    }
  } else {
    const base = buildBaseCodeFromName(name, "LOC");
    code = await resolveUniqueCode(base, async (candidate) => {
      const hit = await prisma.location.findFirst({
        where: { code: { equals: candidate, mode: "insensitive" } },
        select: { id: true },
      });
      return Boolean(hit);
    });
  }

  return prisma.location.create({
    data: {
      code,
      name,
      type: resolvedType.type,
      typeLabel: resolvedType.typeLabel,
      parentId: input.parentId || null,
      mapUrl,
      isSystem: false,
    },
  });
}

export async function updateLocation(
  input: z.infer<typeof updateLocationSchema>
) {
  const existing = await prisma.location.findUnique({
    where: { id: input.id },
    include: { school: true },
  });
  if (!existing) {
    throw new Error("Location not found");
  }

  const nextName = input.name.trim();
  const nextCode = existing.isSystem
    ? existing.code
    : input.code?.trim().toUpperCase() || existing.code;
  const resolvedType =
    existing.isSystem || !input.type
      ? { type: existing.type, typeLabel: existing.typeLabel }
      : await resolveLocationType(input.type, input.typeLabel);
  const nextMapUrl =
    input.mapUrl !== undefined ? input.mapUrl?.trim() || null : existing.mapUrl;

  if (existing.schoolId) {
    return prisma.$transaction(async (tx) => {
      const duplicateLab = await tx.location.findFirst({
        where: {
          id: { not: existing.id },
          schoolId: existing.schoolId,
          name: { equals: nextName, mode: "insensitive" },
        },
      });
      if (duplicateLab) {
        throw new Error(
          `Lab "${duplicateLab.name}" already exists in this school`
        );
      }

      const duplicateCode = await tx.location.findFirst({
        where: {
          id: { not: existing.id },
          code: { equals: nextCode, mode: "insensitive" },
        },
      });
      if (duplicateCode) {
        throw new Error(
          `Location "${duplicateCode.name}" (${duplicateCode.code}) already exists`
        );
      }

      const nextSchoolName = input.schoolName?.trim();
      if (nextSchoolName) {
        const duplicateSchool = await tx.school.findFirst({
          where: {
            id: { not: existing.schoolId! },
            name: { equals: nextSchoolName, mode: "insensitive" },
          },
        });
        if (duplicateSchool) {
          throw new Error(`School "${duplicateSchool.name}" already exists`);
        }
      }

      if (
        nextSchoolName !== undefined ||
        input.province !== undefined ||
        input.focalPerson !== undefined ||
        input.phone !== undefined ||
        input.mapUrl !== undefined
      ) {
        await tx.school.update({
          where: { id: existing.schoolId! },
          data: {
            ...(nextSchoolName ? { name: nextSchoolName } : {}),
            ...(input.province !== undefined
              ? { province: input.province?.trim() || null }
              : {}),
            ...(input.focalPerson !== undefined
              ? { focalPerson: input.focalPerson?.trim() || null }
              : {}),
            ...(input.phone !== undefined
              ? { phone: input.phone?.trim() || null }
              : {}),
            ...(input.mapUrl !== undefined ? { address: nextMapUrl } : {}),
          },
        });
      }

      return tx.location.update({
        where: { id: existing.id },
        data: {
          name: nextName,
          code: nextCode,
          type: resolvedType.type,
          typeLabel: resolvedType.typeLabel,
          ...(input.mapUrl !== undefined ? { mapUrl: nextMapUrl } : {}),
        },
      });
    });
  }

  if (resolvedType.type === LocationType.SCHOOL_LAB && !existing.isSystem) {
    const targetSchoolName = input.schoolName?.trim() || nextName;
    const targetLabName =
      nextName.toLowerCase() === targetSchoolName.toLowerCase()
        ? "Computer Lab 1"
        : nextName;

    return prisma.$transaction(async (tx) => {
      let school = await tx.school.findFirst({
        where: { name: { equals: targetSchoolName, mode: "insensitive" } },
      });
      if (!school) {
        const schoolCode = await resolveUniqueCode(
          buildBaseCodeFromName(targetSchoolName, "SCH"),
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
            name: targetSchoolName,
            code: schoolCode,
            province: input.province?.trim() || null,
            focalPerson: input.focalPerson?.trim() || null,
            phone: input.phone?.trim() || null,
            address: nextMapUrl,
          },
        });
      }

      return tx.location.update({
        where: { id: existing.id },
        data: {
          name: targetLabName,
          code: nextCode,
          type: LocationType.SCHOOL_LAB,
          typeLabel: resolvedType.typeLabel,
          schoolId: school.id,
          ...(input.mapUrl !== undefined ? { mapUrl: nextMapUrl } : {}),
        },
      });
    });
  }

  const duplicate = await prisma.location.findFirst({
    where: {
      id: { not: existing.id },
      OR: [
        {
          schoolId: null,
          name: { equals: nextName, mode: "insensitive" },
        },
        { code: { equals: nextCode, mode: "insensitive" } },
      ],
    },
  });
  if (duplicate) {
    throw new Error(`Location "${duplicate.name}" (${duplicate.code}) already exists`);
  }

  return prisma.location.update({
    where: { id: existing.id },
    data: {
      name: nextName,
      code: nextCode,
      type: resolvedType.type,
      typeLabel: resolvedType.typeLabel,
      ...(input.mapUrl !== undefined ? { mapUrl: nextMapUrl } : {}),
    },
  });
}

export async function deleteLocation(id: string, force = false) {
  const existing = await prisma.location.findUnique({
    where: { id },
    include: {
      balances: { where: { quantity: { gt: 0 } }, select: { quantity: true } },
      _count: {
        select: {
          components: true,
          movesFrom: true,
          movesTo: true,
          deployments: true,
          stations: true,
          stocktakeSessions: true,
          children: true,
        },
      },
    },
  });
  if (!existing) {
    throw new Error("Location not found");
  }

  const hasHistory =
    existing.balances.length > 0 ||
    existing._count.components > 0 ||
    existing._count.movesFrom > 0 ||
    existing._count.movesTo > 0 ||
    existing._count.deployments > 0 ||
    existing._count.stations > 0 ||
    existing._count.stocktakeSessions > 0;

  if (existing.isSystem && !force) {
    throw new Error("System locations cannot be deleted");
  }
  if (hasHistory && !force) {
    throw new Error("Cannot delete — location has stock or movement history");
  }

  return prisma.$transaction(async (tx) => {
    if (existing._count.components > 0) {
      const fallbackLoc = await tx.location.findFirst({
        where: { id: { not: id } },
        orderBy: [{ type: "asc" }, { createdAt: "asc" }],
      });
      if (!fallbackLoc) {
        throw new Error(
          "Add another location before deleting the last location with serialized units"
        );
      }
      await tx.componentUnit.updateMany({
        where: { locationId: id },
        data: { locationId: fallbackLoc.id },
      });
    }

    if (existing._count.children > 0) {
      await tx.location.updateMany({
        where: { parentId: id },
        data: { parentId: null },
      });
    }
    if (existing._count.deployments > 0) {
      await tx.deployment.updateMany({
        where: { labLocationId: id },
        data: { labLocationId: null },
      });
    }
    if (existing._count.movesFrom > 0) {
      await tx.stockMovement.updateMany({
        where: { fromLocationId: id },
        data: { fromLocationId: null },
      });
    }
    if (existing._count.movesTo > 0) {
      await tx.stockMovement.updateMany({
        where: { toLocationId: id },
        data: { toLocationId: null },
      });
    }
    if (existing._count.stations > 0) {
      const stations = await tx.labStation.findMany({
        where: { locationId: id },
        select: { id: true },
      });
      const stationIds = stations.map((s) => s.id);
      if (stationIds.length > 0) {
        await tx.componentUnit.updateMany({
          where: { stationId: { in: stationIds } },
          data: { stationId: null },
        });
        await tx.serviceTicket.updateMany({
          where: { stationId: { in: stationIds } },
          data: { stationId: null },
        });
        await tx.labStation.deleteMany({
          where: { id: { in: stationIds } },
        });
      }
    }
    if (existing._count.stocktakeSessions > 0) {
      const sessions = await tx.stocktakeSession.findMany({
        where: { locationId: id },
        select: { id: true },
      });
      const sessionIds = sessions.map((s) => s.id);
      if (sessionIds.length > 0) {
        await tx.stocktakeEntry.deleteMany({
          where: { sessionId: { in: sessionIds } },
        });
        await tx.stocktakeSession.deleteMany({
          where: { id: { in: sessionIds } },
        });
      }
    }

    await tx.stockBalance.deleteMany({ where: { locationId: id } });
    const deleted = await tx.location.delete({ where: { id } });

    if (existing.schoolId) {
      const [remainingLocations, remainingDeployments, remainingTickets] =
        await Promise.all([
          tx.location.count({ where: { schoolId: existing.schoolId } }),
          tx.deployment.count({ where: { schoolId: existing.schoolId } }),
          tx.serviceTicket.count({ where: { schoolId: existing.schoolId } }),
        ]);
      if (
        remainingLocations === 0 &&
        remainingDeployments === 0 &&
        remainingTickets === 0
      ) {
        await tx.school.delete({ where: { id: existing.schoolId } });
      }
    }

    return deleted;
  });
}

export async function updateCatalogLookup(
  input: z.infer<typeof updateLookupSchema>
) {
  const existing = await prisma.catalogLookup.findUnique({
    where: { id: input.id },
  });
  if (!existing) {
    throw new Error("Option not found");
  }

  const label = input.label.trim();
  const nextCode =
    existing.kind === LookupKind.UNIT
      ? label.toLowerCase().replace(/[^a-z0-9_-]+/g, "") || label.toLowerCase()
      : existing.code;

  const duplicate = await prisma.catalogLookup.findFirst({
    where: {
      id: { not: existing.id },
      kind: existing.kind,
      OR: [
        { label: { equals: label, mode: "insensitive" } },
        ...(existing.kind === LookupKind.UNIT
          ? [{ code: { equals: nextCode, mode: "insensitive" as const } }]
          : []),
      ],
    },
  });
  if (duplicate) {
    throw new Error(`"${duplicate.label}" already exists`);
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.catalogLookup.update({
      where: { id: existing.id },
      data: { label, code: nextCode },
    });

    if (existing.kind === LookupKind.BRAND && existing.label !== label) {
      await tx.itemCatalog.updateMany({
        where: { brand: existing.label },
        data: { brand: label },
      });
    } else if (
      existing.kind === LookupKind.UNIT &&
      (existing.code !== nextCode || existing.label !== label)
    ) {
      await tx.itemCatalog.updateMany({
        where: { uom: { in: [existing.code, existing.label] } },
        data: { uom: nextCode },
      });
    } else if (
      existing.kind === LookupKind.CATEGORY &&
      existing.label !== label
    ) {
      await tx.itemCatalog.updateMany({
        where: {
          category: ItemCategory.OTHER,
          categoryLabel: existing.label,
        },
        data: { categoryLabel: label },
      });
    } else if (
      existing.kind === LookupKind.LOCATION_TYPE &&
      existing.label !== label
    ) {
      await tx.location.updateMany({
        where: { typeLabel: existing.label },
        data: { typeLabel: label },
      });
      if (KNOWN_LOCATION_TYPES.has(existing.code)) {
        await tx.location.updateMany({
          where: {
            type: existing.code as LocationType,
            typeLabel: null,
          },
          data: { typeLabel: label },
        });
      }
    }

    return updated;
  });
}

export async function deleteCatalogLookup(id: string) {
  const existing = await prisma.catalogLookup.findUnique({
    where: { id },
  });
  if (!existing) {
    throw new Error("Option not found");
  }

  if (
    existing.kind === LookupKind.CATEGORY &&
    CORE_CATEGORY_CODES.has(existing.code)
  ) {
    throw new Error("Core categories cannot be deleted");
  }

  if (
    existing.kind === LookupKind.LOCATION_TYPE &&
    CORE_LOCATION_TYPE_CODES.has(existing.code)
  ) {
    throw new Error("Core location types cannot be deleted");
  }

  let usedCount = 0;
  if (existing.kind === LookupKind.CATEGORY) {
    usedCount = await prisma.itemCatalog.count({
      where: {
        OR: [
          ...(Object.values(ItemCategory).includes(existing.code as ItemCategory)
            ? [{ category: existing.code as ItemCategory }]
            : []),
          { categoryLabel: { equals: existing.label, mode: "insensitive" } },
        ],
      },
    });
  } else if (existing.kind === LookupKind.BRAND) {
    usedCount = await prisma.itemCatalog.count({
      where: { brand: { equals: existing.label, mode: "insensitive" } },
    });
  } else if (existing.kind === LookupKind.LOCATION_TYPE) {
    usedCount = await prisma.location.count({
      where: {
        OR: [
          ...(KNOWN_LOCATION_TYPES.has(existing.code)
            ? [{ type: existing.code as LocationType, typeLabel: null }]
            : []),
          { typeLabel: { equals: existing.label, mode: "insensitive" } },
        ],
      },
    });
    if (usedCount > 0) {
      throw new Error(
        `In use by ${usedCount} location(s) — update those locations first`
      );
    }
  } else {
    usedCount = await prisma.itemCatalog.count({
      where: {
        OR: [
          { uom: { equals: existing.code, mode: "insensitive" } },
          { uom: { equals: existing.label, mode: "insensitive" } },
        ],
      },
    });
  }

  if (usedCount > 0) {
    throw new Error(`In use by ${usedCount} item(s) — update those items first`);
  }

  return prisma.catalogLookup.delete({ where: { id } });
}

export async function createStaffUser(
  input: z.infer<typeof createStaffSchema>
) {
  return prisma.staffUser.create({
    data: {
      name: input.name,
      email: input.email.toLowerCase(),
      role: input.role,
      active: true,
    },
  });
}

export async function updateStaffUser(
  input: z.infer<typeof updateStaffRoleSchema>
) {
  const existing = await prisma.staffUser.findUnique({
    where: { id: input.id },
  });
  if (!existing) {
    throw new Error("Staff user not found");
  }

  const losingActiveAdmin =
    existing.role === "ADMIN" &&
    existing.active &&
    (!input.active || input.role !== "ADMIN");

  if (losingActiveAdmin) {
    const otherActiveAdmins = await prisma.staffUser.count({
      where: {
        id: { not: input.id },
        role: "ADMIN",
        active: true,
      },
    });
    if (otherActiveAdmins === 0) {
      throw new Error("At least one active Admin account is required");
    }
  }

  return prisma.staffUser.update({
    where: { id: input.id },
    data: { role: input.role, active: input.active },
  });
}

export async function updateStaffProfile(
  input: z.infer<typeof updateStaffProfileSchema>
) {
  const existing = await prisma.staffUser.findUnique({
    where: { id: input.id },
  });
  if (!existing) {
    throw new Error("Staff user not found");
  }

  return prisma.staffUser.update({
    where: { id: input.id },
    data: {
      name: input.name.trim(),
      ...(input.avatarUrl !== undefined
        ? { avatarUrl: input.avatarUrl?.trim() || null }
        : {}),
    },
  });
}

function serializeDeploymentSegment(row: {
  id: string;
  name: string;
  deliveryTitle: string;
  segmentType: DeploymentSegmentType;
  defaultSetPrice: { toString(): string } | null;
  active: boolean;
  sortOrder: number;
  slots: Array<{
    id: string;
    label: string;
    matchType: "CATEGORY" | "ITEM";
    matchValue: string;
    quantityPerSet: number;
    sortOrder: number;
  }>;
  _count?: { deployments: number };
}): DeploymentSegmentRecord {
  return {
    id: row.id,
    name: row.name,
    deliveryTitle: row.deliveryTitle,
    segmentType: row.segmentType,
    defaultSetPrice: row.defaultSetPrice ? row.defaultSetPrice.toString() : null,
    active: row.active,
    sortOrder: row.sortOrder,
    slots: row.slots,
    usedCount: row._count?.deployments ?? 0,
  };
}

export async function listDeploymentSegments(
  activeOnly = false,
): Promise<DeploymentSegmentRecord[]> {
  const rows = await prisma.deploymentSegment.findMany({
    where: activeOnly ? { active: true } : undefined,
    include: {
      slots: { orderBy: { sortOrder: "asc" } },
      _count: { select: { deployments: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map(serializeDeploymentSegment);
}

export async function upsertDeploymentSegment(
  input: z.infer<typeof upsertDeploymentSegmentSchema>,
): Promise<DeploymentSegmentRecord> {
  const name = input.name.trim();
  const deliveryTitle = input.deliveryTitle?.trim() || name;
  const defaultSetPrice =
    input.segmentType === DeploymentSegmentType.SET
      ? normalizeUnitPrice(input.defaultSetPrice)
      : null;

  const normalizedSlots =
    input.segmentType === DeploymentSegmentType.ITEM
      ? [
          {
            label: input.slots[0]?.label.trim() || name,
            matchType: input.slots[0]!.matchType,
            matchValue: input.slots[0]!.matchValue.trim(),
            quantityPerSet: 1,
            sortOrder: 0,
          },
        ]
      : input.slots.map((slot, idx) => ({
          label: slot.label.trim(),
          matchType: slot.matchType,
          matchValue: slot.matchValue.trim(),
          quantityPerSet: slot.quantityPerSet,
          sortOrder: idx,
        }));

  const duplicate = await prisma.deploymentSegment.findFirst({
    where: {
      name: { equals: name, mode: "insensitive" },
      ...(input.id ? { id: { not: input.id } } : {}),
    },
    select: { id: true, name: true },
  });
  if (duplicate) {
    throw new Error(`Segment "${duplicate.name}" already exists`);
  }

  return prisma.$transaction(async (tx) => {
    const saved = input.id
      ? await tx.deploymentSegment.update({
          where: { id: input.id },
          data: {
            name,
            deliveryTitle,
            segmentType: input.segmentType,
            defaultSetPrice,
            active: input.active,
            slots: {
              deleteMany: {},
              create: normalizedSlots,
            },
          },
          include: {
            slots: { orderBy: { sortOrder: "asc" } },
            _count: { select: { deployments: true } },
          },
        })
      : await tx.deploymentSegment.create({
          data: {
            name,
            deliveryTitle,
            segmentType: input.segmentType,
            defaultSetPrice,
            active: input.active,
            slots: {
              create: normalizedSlots,
            },
          },
          include: {
            slots: { orderBy: { sortOrder: "asc" } },
            _count: { select: { deployments: true } },
          },
        });

    return serializeDeploymentSegment(saved);
  });
}

export async function deleteDeploymentSegment(id: string) {
  await prisma.deploymentSegment.delete({ where: { id } });
}
