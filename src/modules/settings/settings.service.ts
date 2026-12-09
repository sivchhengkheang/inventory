import { ItemCategory, LookupKind } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { listCatalogItems } from "@/modules/catalog/catalog.service";
import type {
  createLocationSchema,
  createStaffSchema,
  updateLocationSchema,
  updateLookupSchema,
  updateStaffRoleSchema,
} from "@/modules/settings/settings.schema";
import type { z } from "zod";

const CORE_CATEGORY_CODES = new Set(["MINI_PC", "MONITOR", "KEYBOARD", "MOUSE_PAD"]);

export async function listLocations() {
  const rows = await prisma.location.findMany({
    include: {
      parent: true,
      school: true,
      balances: {
        where: { quantity: { gt: 0 } },
        select: { quantity: true },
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
    const hasHistory =
      loc.balances.length > 0 ||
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
      isSystem: loc.isSystem,
      school: loc.school,
      mapUrl: loc.mapUrl,
      stockQuantity: loc.balances.reduce((sum, b) => sum + b.quantity, 0),
      canDelete: !loc.isSystem && !hasHistory,
    };
  });
}

export async function listStockListsData() {
  const [catalog, lookups, locations] = await Promise.all([
    listCatalogItems(),
    prisma.catalogLookup.findMany({
      orderBy: [{ kind: "asc" }, { label: "asc" }],
    }),
    listLocations(),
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
    } else {
      usedCount = catalog.items.filter(
        (i) =>
          i.uom.toLowerCase() === codeLower ||
          i.uom.toLowerCase() === labelLower
      ).length;
    }

    const isCore =
      row.kind === LookupKind.CATEGORY && CORE_CATEGORY_CODES.has(row.code);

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
    locations,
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
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  const existing = await prisma.location.findFirst({
    where: {
      OR: [
        { code: { equals: code, mode: "insensitive" } },
        { name: { equals: name, mode: "insensitive" } },
      ],
    },
  });
  if (existing) {
    throw new Error(`Location "${existing.name}" (${existing.code}) already exists`);
  }

  return prisma.location.create({
    data: {
      code,
      name,
      type: input.type,
      parentId: input.parentId || null,
      mapUrl: input.mapUrl?.trim() || null,
      isSystem: false,
    },
  });
}

export async function updateLocation(
  input: z.infer<typeof updateLocationSchema>
) {
  const existing = await prisma.location.findUnique({
    where: { id: input.id },
  });
  if (!existing) {
    throw new Error("Location not found");
  }

  const nextName = input.name.trim();
  const nextCode = existing.isSystem
    ? existing.code
    : (input.code?.trim().toUpperCase() || existing.code);
  const nextType = existing.isSystem
    ? existing.type
    : (input.type ?? existing.type);

  const duplicate = await prisma.location.findFirst({
    where: {
      id: { not: existing.id },
      OR: [
        { name: { equals: nextName, mode: "insensitive" } },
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
      type: nextType,
      ...(input.mapUrl !== undefined
        ? { mapUrl: input.mapUrl?.trim() || null }
        : {}),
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
    return tx.location.delete({ where: { id } });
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
