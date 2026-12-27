import type { z } from "zod";
import {
  ComponentStatus,
  MovementType,
  Prisma,
  PurchaseOrderStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { computeNextYearlyCode, getPurchaseOrderYearPrefix } from "@/lib/yearly-code";
import { recordAuditLog } from "@/modules/audit/audit.service";
import { applyStockDelta, recordMovement } from "@/modules/inventory/ledger.service";
import type {
  cancelPurchaseOrderSchema,
  createPurchaseOrderSchema,
  receivePurchaseOrderSchema,
} from "@/modules/purchasing/purchasing.schema";

export async function getPurchasingPageData() {
  const [orders, catalogItems, locations, suppliers] = await Promise.all([
    prisma.purchaseOrder.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        createdBy: { select: { name: true } },
        supplier: { select: { id: true, name: true } },
        items: {
          include: {
            item: {
              select: {
                id: true,
                name: true,
                uom: true,
                trackingMode: true,
              },
            },
          },
        },
      },
    }),
    prisma.itemCatalog.findMany({
      select: {
        id: true,
        name: true,
        category: true,
        trackingMode: true,
        uom: true,
        unitCost: true,
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.location.findMany({
      where: { type: { in: ["HQ_STOCK", "STAGING"] } },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.supplier.findMany({
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    orders: orders.map((po) => ({
      ...po,
      items: po.items.map((line) => ({
        ...line,
        unitCost: line.unitCost.toString(),
      })),
    })),
    catalogItems: catalogItems.map((i) => ({
      ...i,
      unitCost: i.unitCost ? i.unitCost.toString() : null,
    })),
    locations,
    suppliers,
  };
}

function parsePoDateInput(raw: string | null | undefined, label: string): Date | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T12:00:00+07:00`
    : trimmed;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid ${label}`);
  }
  return parsed;
}

export async function createInlineSupplier(name: string, performedById: string) {
  const cleanName = name.trim();
  if (cleanName.length < 2) {
    throw new Error("Supplier name must be at least 2 characters");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.supplier.findFirst({
      where: { name: { equals: cleanName, mode: "insensitive" } },
      select: { id: true, name: true },
    });
    if (existing) {
      throw new Error(`Supplier "${existing.name}" already exists`);
    }

    const created = await tx.supplier.create({
      data: { name: cleanName },
      select: { id: true, name: true, phone: true },
    });

    await recordAuditLog(tx, {
      entityType: "Supplier",
      entityId: created.id,
      action: "SUPPLIER_CREATED",
      summary: `Added supplier ${created.name}`,
      afterData: { name: created.name },
      performedById,
    });

    return created;
  });
}

export async function createPurchaseOrder(
  input: z.infer<typeof createPurchaseOrderSchema>,
  performedById: string
) {
  return prisma.$transaction(async (tx) => {
    const orderDate = parsePoDateInput(input.orderDate, "purchase date") ?? new Date();
    const expectedDate = parsePoDateInput(input.expectedDate, "arrival date");

    const supplierId = input.supplierId?.trim() || null;
    const supplier = supplierId
      ? await tx.supplier.findUnique({
          where: { id: supplierId },
          select: { id: true, name: true },
        })
      : null;
    if (supplierId && !supplier) {
      throw new Error("Selected supplier could not be found");
    }

    const requestedPoNo = input.poNumber?.trim();
    let poNumber = requestedPoNo;
    if (!poNumber) {
      const prefix = getPurchaseOrderYearPrefix(orderDate);
      const existingYearPOs = await tx.purchaseOrder.findMany({
        where: { poNumber: { startsWith: prefix } },
        select: { poNumber: true },
      });
      poNumber = computeNextYearlyCode(
        prefix,
        existingYearPOs.map((po) => po.poNumber),
      );
    }

    const po = await tx.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: supplier?.id ?? null,
        status: PurchaseOrderStatus.ORDERED,
        orderDate,
        expectedDate,
        notes: input.notes?.trim() || null,
        createdById: performedById,
        items: {
          create: input.items.map((line) => ({
            itemId: line.itemId,
            orderedQty: line.orderedQty,
            unitCost: new Prisma.Decimal(line.unitCost),
          })),
        },
      },
    });

    await recordAuditLog(tx, {
      entityType: "PurchaseOrder",
      entityId: po.id,
      action: "PO_CREATED",
      summary: `Created ${poNumber} (${input.items.length} line item(s))${supplier ? ` from ${supplier.name}` : ""}`,
      afterData: {
        poNumber,
        supplierName: supplier?.name ?? null,
        lines: input.items.length,
      },
      reason: input.notes?.trim() || null,
      performedById,
    });

    return { ...po, supplierName: supplier?.name ?? null };
  });
}

export async function receivePurchaseOrderItem(
  input: z.infer<typeof receivePurchaseOrderSchema>,
  performedById: string
) {
  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({
      where: { id: input.poId },
      include: {
        items: {
          include: {
            item: {
              select: {
                id: true,
                name: true,
                uom: true,
                trackingMode: true,
                brand: true,
                model: true,
                cpu: true,
                ram: true,
                storage: true,
                os: true,
              },
            },
          },
        },
      },
    });
    if (!po) throw new Error("Purchase order not found");
    if (po.status === PurchaseOrderStatus.CANCELLED) {
      throw new Error("Cannot receive items on a cancelled purchase order");
    }

    const line = po.items.find((i) => i.id === input.poItemId);
    if (!line) throw new Error("PO line item not found");

    const remaining = line.orderedQty - line.receivedQty;
    if (remaining <= 0) {
      throw new Error("Line item is already fully received");
    }

    const isSerialized = line.item.trackingMode === TrackingMode.SERIALIZED;
    const serials = Array.from(
      new Set((input.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean))
    );
    const qtyToReceive = isSerialized ? serials.length : input.receivedQty ?? 0;

    if (qtyToReceive < 1) {
      throw new Error(
        isSerialized
          ? "Enter at least one serial number to receive"
          : "Enter a receive quantity >= 1"
      );
    }
    if (qtyToReceive > remaining) {
      throw new Error(
        `Cannot receive ${qtyToReceive}; only ${remaining} remaining on ${po.poNumber}`
      );
    }

    if (isSerialized) {
      const existing = await tx.componentUnit.findMany({
        where: { serialNumber: { in: serials } },
        select: { serialNumber: true },
      });
      if (existing.length > 0) {
        throw new Error(
          `Serial already exists: ${existing.map((e) => e.serialNumber).join(", ")}`
        );
      }

      for (const sn of serials) {
        const unit = await tx.componentUnit.create({
          data: {
            itemId: line.itemId,
            serialNumber: sn,
            brand: line.item.brand,
            model: line.item.model,
            cpu: line.item.cpu,
            ram: line.item.ram,
            storage: line.item.storage,
            os: line.item.os,
            status: ComponentStatus.IN_STOCK,
            locationId: input.locationId,
            supplierId: po.supplierId ?? null,
            unitCost: line.unitCost,
          },
        });

        await recordMovement(tx, {
          itemId: line.itemId,
          componentUnitId: unit.id,
          toLocationId: input.locationId,
          movementType: MovementType.IN,
          quantity: 1,
          referenceType: "PURCHASE_ORDER",
          referenceId: po.poNumber,
          note: input.note?.trim() || `Received against ${po.poNumber}`,
          performedById,
        });
      }
    } else {
      await recordMovement(tx, {
        itemId: line.itemId,
        toLocationId: input.locationId,
        movementType: MovementType.IN,
        quantity: qtyToReceive,
        referenceType: "PURCHASE_ORDER",
        referenceId: po.poNumber,
        note: input.note?.trim() || `Received against ${po.poNumber}`,
        performedById,
      });
    }

    await applyStockDelta(tx, {
      itemId: line.itemId,
      locationId: input.locationId,
      delta: qtyToReceive,
    });

    await tx.purchaseOrderItem.update({
      where: { id: line.id },
      data: { receivedQty: line.receivedQty + qtyToReceive },
    });

    const refreshedLines = await tx.purchaseOrderItem.findMany({
      where: { poId: po.id },
    });
    const allDone = refreshedLines.every((l) => l.receivedQty >= l.orderedQty);
    const anyDone = refreshedLines.some((l) => l.receivedQty > 0);
    const nextStatus = allDone
      ? PurchaseOrderStatus.RECEIVED
      : anyDone
        ? PurchaseOrderStatus.PARTIAL
        : PurchaseOrderStatus.ORDERED;

    await tx.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: nextStatus,
        receivedAt: allDone ? new Date() : po.receivedAt,
      },
    });

    await recordAuditLog(tx, {
      entityType: "PurchaseOrder",
      entityId: po.id,
      action: "PO_RECEIVED",
      summary: `Received ${qtyToReceive} ${line.item.uom} of ${line.item.name} on ${po.poNumber}`,
      beforeData: { receivedQty: line.receivedQty, poStatus: po.status },
      afterData: {
        receivedQty: line.receivedQty + qtyToReceive,
        poStatus: nextStatus,
      },
      reason: input.note?.trim() || null,
      performedById,
    });

    return { poNumber: po.poNumber, received: qtyToReceive, status: nextStatus };
  });
}

export async function cancelPurchaseOrder(
  input: z.infer<typeof cancelPurchaseOrderSchema>,
  performedById: string,
) {
  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({
      where: { id: input.poId },
      include: { items: { select: { receivedQty: true } } },
    });
    if (!po) throw new Error("Purchase order not found");
    if (po.status === PurchaseOrderStatus.CANCELLED) {
      throw new Error("Purchase order is already cancelled");
    }
    const anyReceived = po.items.some((i) => i.receivedQty > 0);
    if (anyReceived || po.status === PurchaseOrderStatus.RECEIVED) {
      throw new Error(
        "Cannot cancel a purchase order that already has received items",
      );
    }

    const updated = await tx.purchaseOrder.update({
      where: { id: po.id },
      data: { status: PurchaseOrderStatus.CANCELLED },
    });

    await recordAuditLog(tx, {
      entityType: "PurchaseOrder",
      entityId: po.id,
      action: "PO_CANCELLED",
      summary: `Cancelled purchase order ${po.poNumber}`,
      beforeData: { status: po.status },
      afterData: { status: PurchaseOrderStatus.CANCELLED },
      reason: input.reason?.trim() || null,
      performedById,
    });

    return { poNumber: updated.poNumber, status: updated.status };
  });
}
