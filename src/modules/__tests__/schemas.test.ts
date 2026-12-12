import { describe, expect, it } from "vitest";
import {
  createCatalogItemSchema,
  deleteCatalogItemSchema,
  updateCatalogItemSchema,
  updateCatalogPricesSchema,
} from "@/modules/catalog/catalog.schema";
import {
  confirmDeliverySchema,
  createDeploymentSchema,
} from "@/modules/deployments/deployments.schema";
import {
  batchUpdateUnitsSchema,
  createInlineLocationSchema,
  createLookupSchema,
  quickCreateItemSchema,
  stockAdjustSchema,
  stockInSchema,
  stocktakeSchema,
  updateItemSerialPrefixSchema,
  updateUnitSchema,
} from "@/modules/inventory/inventory.schema";
import {
  updateFounderContactsSchema,
  updateSchoolContactsSchema,
} from "@/modules/parties/parties.schema";
import {
  createPurchaseOrderSchema,
  receivePurchaseOrderSchema,
} from "@/modules/purchasing/purchasing.schema";
import {
  collectFaultySchema,
  inspectTicketSchema,
  replaceWithNewSchema,
} from "@/modules/service/service.schema";
import {
  deleteLocationSchema,
  updateLocationSchema,
  updateLookupSchema,
} from "@/modules/settings/settings.schema";

describe("domain validation schemas", () => {
  it("validates stock in and rejects 0 delta adjustments", () => {
    const valid = stockInSchema.safeParse({
      itemId: "item_1",
      locationId: "loc_1",
      serialNumbers: ["SN-001", "SN-002"],
      unitEntries: [
        { serialNumber: "KOOMPIMINI2600059", barcode: "KMPM0059" },
        { serialNumber: "KOOMPIMINI26000101", barcode: "KMPM0101" },
      ],
    });
    expect(valid.success).toBe(true);

    const zeroAdj = stockAdjustSchema.safeParse({
      itemId: "item_1",
      locationId: "loc_1",
      quantityDelta: 0,
      note: "no-op",
    });
    expect(zeroAdj.success).toBe(false);
  });

  it("defaults deployment warranty to 12 months", () => {
    const parsed = createDeploymentSchema.parse({
      founderId: "f1",
      schoolId: "s1",
      labLocationId: "l1",
      handoverDate: "2026-12-04",
      stationCount: 10,
      miniPcSerials: ["PC-1"],
    });
    expect(parsed.allocationType).toBe("SCHOOL");
    expect(parsed.warrantyMonths).toBe(12);
    expect(parsed.stationPrefix).toBe("LAB1");

    const partnerAlloc = createDeploymentSchema.safeParse({
      allocationType: "PARTNER",
      recipientName: "KAPE",
      recipientPhone: "088 748 7373",
      handoverDate: "2026-12-08",
      unitPrice: "380.00",
      miniPcSerials: ["MPC-301"],
      saleCosts: [{ itemId: "item_1", saleCost: "450.00" }],
    });
    expect(partnerAlloc.success).toBe(true);

    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
      }).success,
    ).toBe(true);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: " ",
      }).success,
    ).toBe(false);
  });

  it("enforces non-pending decision on service inspection and valid replacement payload", () => {
    const collect = collectFaultySchema.safeParse({
      componentUnitId: "unit_1",
      reportedIssue: "Monitor power LED dead",
    });
    expect(collect.success).toBe(true);

    const pendingInspect = inspectTicketSchema.safeParse({
      ticketId: "t1",
      decision: "PENDING",
      warrantyEligible: true,
      inspectionNotes: "Waiting",
    });
    expect(pendingInspect.success).toBe(false);

    const replace = replaceWithNewSchema.safeParse({
      ticketId: "t1",
      newComponentId: "unit_2",
      replacementType: "FIRST_YEAR_WARRANTY",
    });
    expect(replace.success).toBe(true);
  });

  it("validates inline catalog lookup, location, and item creation schemas", () => {
    expect(
      createLookupSchema.safeParse({ kind: "CATEGORY", label: "Networking" })
        .success,
    ).toBe(true);
    expect(
      createLookupSchema.safeParse({ kind: "BRAND", label: " " }).success,
    ).toBe(false);
    expect(
      createInlineLocationSchema.safeParse({ name: "Office Cabinet A" })
        .success,
    ).toBe(true);
    expect(
      quickCreateItemSchema.safeParse({
        name: "TP-Link 8-Port Switch",
        categoryCode: "NETWORKING",
        uom: "pcs",
        trackingMode: "BULK",
      }).success,
    ).toBe(true);
  });

  it("validates purchasing PO, stocktake, signed handover, and contact update schemas", () => {
    expect(
      createPurchaseOrderSchema.safeParse({
        items: [{ itemId: "item_1", orderedQty: 5, unitCost: 120 }],
      }).success,
    ).toBe(true);

    expect(
      createPurchaseOrderSchema.safeParse({
        items: [],
      }).success,
    ).toBe(false);

    expect(
      receivePurchaseOrderSchema.safeParse({
        poId: "po_1",
        poItemId: "line_1",
        locationId: "loc_hq",
        receivedQty: 3,
      }).success,
    ).toBe(true);

    expect(
      stocktakeSchema.safeParse({
        locationId: "loc_hq",
        notes: "Monthly HQ cycle count",
        scannedSerials: ["SN-001", "SN-002"],
        bulkCounts: [{ itemId: "item_bulk", countedQty: 12 }],
      }).success,
    ).toBe(true);

    const signedHandover = createDeploymentSchema.safeParse({
      allocationType: "DONATE",
      recipientName: "Rural STEM Hub",
      handoverDate: "2026-12-08",
      miniPcSerials: ["KMP-01"],
      handoverSignedBy: "Mr. Dara",
      handoverSignature: "DARA-2026",
    });
    expect(signedHandover.success).toBe(true);

    expect(
      updateFounderContactsSchema.safeParse({
        founderId: "f_1",
        phone: "012 345 678",
        email: "founder@koompi.org",
      }).success,
    ).toBe(true);

    expect(
      updateSchoolContactsSchema.safeParse({
        schoolId: "s_1",
        province: "Siem Reap",
        focalPerson: "Director Sok",
        phone: "012 888 999",
      }).success,
    ).toBe(true);
  });

  it("validates stock lists create, update lookup, location, and item schemas", () => {
    expect(
      createCatalogItemSchema.safeParse({
        name: "KOOMPI USB-C Cable",
        category: "CABLES",
        trackingMode: "BULK",
        uom: "pcs",
        unitPrice: "8.00",
      }).success,
    ).toBe(true);

    expect(
      updateCatalogItemSchema.safeParse({
        id: "item_1",
        name: "KOOMPI Mini Station PC",
        category: "MINI_PC",
        trackingMode: "SERIALIZED",
        uom: "set",
        unitPrice: "390.00",
        cpu: "Intel N150",
      }).success,
    ).toBe(true);

    expect(
      updateLookupSchema.safeParse({ id: "lkp_1", label: "KOOMPI" }).success,
    ).toBe(true);
    expect(
      updateLookupSchema.safeParse({ id: "lkp_1", label: " " }).success,
    ).toBe(false);

    expect(
      updateLocationSchema.safeParse({
        id: "loc_1",
        name: "KOOMPI Shelf B",
        code: "HQ-SHELF-B",
        type: "HQ_STOCK",
        mapUrl: "https://maps.google.com/?q=Phnom+Penh",
      }).success,
    ).toBe(true);
    expect(
      updateLocationSchema.safeParse({
        id: "loc_1",
        name: "Bad Map",
        mapUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    expect(deleteCatalogItemSchema.parse({ id: "item_1" })).toEqual({
      id: "item_1",
      force: false,
    });
    expect(
      deleteCatalogItemSchema.parse({ id: "item_1", force: true }),
    ).toEqual({ id: "item_1", force: true });
    expect(deleteLocationSchema.parse({ id: "loc_1" })).toEqual({
      id: "loc_1",
      force: false,
    });
    expect(deleteLocationSchema.parse({ id: "loc_1", force: true })).toEqual({
      id: "loc_1",
      force: true,
    });
    expect(
      updateItemSerialPrefixSchema.safeParse({
        itemId: "item_1",
        serialPrefix: "KMPMINI26000",
      }).success,
    ).toBe(true);

    expect(
      batchUpdateUnitsSchema.safeParse({
        unitIds: ["unit_1", "unit_2"],
        status: "STAGED",
      }).success,
    ).toBe(true);
    expect(
      batchUpdateUnitsSchema.safeParse({
        unitIds: ["unit_1"],
        status: null,
        locationId: null,
      }).success,
    ).toBe(false);

    expect(
      updateCatalogPricesSchema.safeParse({
        items: [
          { id: "item_1", unitPrice: "390.00", saleCost: "450.00" },
          { id: "item_2", unitPrice: "189.5" },
          { id: "item_3", unitPrice: "", saleCost: "" },
        ],
        reason: "Q4 update",
      }).success,
    ).toBe(true);
    expect(
      updateCatalogPricesSchema.safeParse({
        items: [],
      }).success,
    ).toBe(false);
    expect(
      updateCatalogPricesSchema.safeParse({
        items: [{ id: "item_1", unitPrice: "-10" }],
      }).success,
    ).toBe(false);

    expect(
      updateUnitSchema.safeParse({
        id: "unit_1",
        serialNumber: "KMPMINI26000098",
        status: "DEPLOYED",
        locationId: "loc_1",
        unitPrice: "390.00",
        saleCost: "450.00",
      }).success,
    ).toBe(true);
    expect(
      updateUnitSchema.safeParse({
        id: "unit_1",
        serialNumber: "KMPMINI26000098",
        status: "IN_STOCK",
        locationId: "loc_1",
        unitPrice: "abc",
      }).success,
    ).toBe(false);
  });
});
