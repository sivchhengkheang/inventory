import { describe, expect, it } from "vitest";
import {
  buildItemSpecsValue,
  extractSpecMetaFields,
  formatModelSpec,
  parseSpecLines,
  serializeSpecLines,
} from "@/lib/spec-lines";
import {
  createCatalogItemSchema,
  deleteCatalogItemSchema,
  updateCatalogItemSchema,
  updateCatalogPricesSchema,
} from "@/modules/catalog/catalog.schema";
import {
  cancelDeploymentSchema,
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
  updateFunderContactsSchema,
  updateSchoolContactsSchema,
} from "@/modules/parties/parties.schema";
import {
  createInlineSupplierSchema,
  createPurchaseOrderSchema,
  deleteSupplierSchema,
  receivePurchaseOrderSchema,
  updateSupplierSchema,
} from "@/modules/purchasing/purchasing.schema";
import {
  assignTechnicianSchema,
  cancelServiceTicketSchema,
  collectFaultySchema,
  consumeRepairPartSchema,
  inspectTicketSchema,
  notifySchoolSchema,
  passQcSchema,
  removeRepairPartSchema,
  replaceWithNewSchema,
  returnComponentSchema,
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
      funderId: "f1",
      schoolId: "s1",
      labLocationId: "l1",
      handoverDate: "2026-12-04",
      stationCount: 10,
      miniPcSerials: ["PC-1"],
    });
    expect(parsed.allocationType).toBe("SCHOOL");
    expect(parsed.warrantyMonths).toBe(12);
    expect(parsed.stationPrefix).toBe("LAB1");

    const largeLab = createDeploymentSchema.safeParse({
      funderId: "f1",
      schoolId: "s1",
      labLocationId: "l1",
      handoverDate: "2026-10-30",
      pickMode: "SET",
      setCount: 72,
      stationCount: 288,
      setMiniPcSerials: Array.from({ length: 72 }, (_, i) => `PC-${i + 1}`),
      setMonitorSerials: Array.from({ length: 72 }, (_, i) => `MON-${i + 1}`),
      setBulkItems: [
        { itemId: "kb", quantity: 72 },
        { itemId: "mp", quantity: 72 },
      ],
    });
    expect(largeLab.success).toBe(true);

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
        recipientPhone: "012 345 678",
        handoverProofImage: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      }).success,
    ).toBe(true);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
        recipientPhone: "012 345 678",
        handoverProofImage: "/api/storage/file/65d8f9e2a1b2c3d4",
      }).success,
    ).toBe(true);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
        recipientPhone: "012 345 678",
        handoverProofImage: "/api/storage/file/../../etc/passwd",
      }).success,
    ).toBe(false);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
        handoverProofImage: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      }).success,
    ).toBe(false);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
        recipientPhone: "012 345 678",
      }).success,
    ).toBe(false);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: "Teacher Sok",
        recipientPhone: "012 345 678",
        handoverProofImage: "not-an-image",
      }).success,
    ).toBe(false);
    expect(
      confirmDeliverySchema.safeParse({
        deploymentId: "dep_1",
        handoverSignedBy: " ",
        recipientPhone: "012 345 678",
        handoverProofImage: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      }).success,
    ).toBe(false);
  });

  it("enforces non-pending decision on service inspection and valid replacement payload", () => {
    const collectMissingCategory = collectFaultySchema.safeParse({
      componentUnitId: "unit_1",
      reportedIssue: "Monitor power LED dead",
    });
    expect(collectMissingCategory.success).toBe(false);

    const collectShortDesc = collectFaultySchema.safeParse({
      componentUnitId: "unit_1",
      issueCategory: "Display / Screen",
      reportedIssue: "Broken",
    });
    expect(collectShortDesc.success).toBe(false);

    const collectWithDate = collectFaultySchema.safeParse({
      componentUnitId: "unit_1",
      collectedAt: "2026-12-14",
      issueCategory: "Display / Screen",
      reportedIssue: "Monitor power LED dead on arrival",
    });
    expect(collectWithDate.success).toBe(true);

    const collectInvalidDate = collectFaultySchema.safeParse({
      componentUnitId: "unit_1",
      collectedAt: "not-a-date",
      issueCategory: "Display / Screen",
      reportedIssue: "Monitor power LED dead on arrival",
    });
    expect(collectInvalidDate.success).toBe(false);

    const pendingInspect = inspectTicketSchema.safeParse({
      ticketId: "t1",
      decision: "PENDING",
      warrantyEligible: true,
      inspectionNotes: "Waiting",
    });
    expect(pendingInspect.success).toBe(false);

    const replaceMissingHandover = replaceWithNewSchema.safeParse({
      ticketId: "t1",
      newComponentId: "unit_2",
      replacementType: "FIRST_YEAR_WARRANTY",
    });
    expect(replaceMissingHandover.success).toBe(false);

    const replace = replaceWithNewSchema.safeParse({
      ticketId: "t1",
      newComponentId: "unit_2",
      replacementType: "FIRST_YEAR_WARRANTY",
      returnSignedBy: "Teacher Sok",
      returnContactPhone: "012 345 678",
      returnProofImage: "data:image/jpeg;base64,/9j/4AAQ",
      repairFee: "35.00",
      restoreParts: true,
    });
    expect(replace.success).toBe(true);

    expect(
      replaceWithNewSchema.safeParse({
        ticketId: "t1",
        newComponentId: "unit_2",
        replacementType: "PAID",
        returnSignedBy: "Teacher Sok",
        returnContactPhone: "012 345 678",
        returnProofImage: "data:image/jpeg;base64,/9j/4AAQ",
        repairFee: "abc",
      }).success,
    ).toBe(false);

    expect(
      consumeRepairPartSchema.safeParse({
        ticketId: "t1",
        itemId: "item_m2",
        componentUnitId: "unit_m2_1",
        quantity: 1,
      }).success,
    ).toBe(true);
    expect(
      consumeRepairPartSchema.safeParse({
        ticketId: "t1",
        itemId: "item_bulk",
        quantity: 2,
      }).success,
    ).toBe(true);

    expect(
      returnComponentSchema.safeParse({
        ticketId: "t1",
        destination: "ORIGINAL_STATION",
        returnSignedBy: "Teacher Sok",
        returnContactPhone: "012 345 678",
      }).success,
    ).toBe(false);
    expect(
      returnComponentSchema.safeParse({
        ticketId: "t1",
        destination: "ORIGINAL_STATION",
        returnSignedBy: "Teacher Sok",
        returnContactPhone: "012 345 678",
        returnProofImage: "data:image/jpeg;base64,/9j/4AAQ",
      }).success,
    ).toBe(true);
    expect(
      returnComponentSchema.safeParse({
        ticketId: "t1",
        destination: "REFURBISHED_STOCK",
      }).success,
    ).toBe(true);
    expect(
      returnComponentSchema.safeParse({
        ticketId: "t1",
        destination: "SCRAP",
      }).success,
    ).toBe(true);

    expect(
      collectFaultySchema.safeParse({
        componentUnitId: "unit_1",
        issueCategory: "Physical Damage",
        reportedIssue: "Cracked screen bezel and hinges",
        technicianId: "tech_1",
        intakePhoto: "data:image/jpeg;base64,/9j/4AAQ",
      }).success,
    ).toBe(true);

    expect(
      notifySchoolSchema.safeParse({
        ticketId: "t1",
        schoolNotificationNote: "Approved paid repair",
        nextAction: "PROCEED_REPAIR",
        repairFee: "25.00",
      }).success,
    ).toBe(true);
    expect(
      notifySchoolSchema.safeParse({
        ticketId: "t1",
        schoolNotificationNote: "Approved paid repair",
        repairFee: "abc",
      }).success,
    ).toBe(false);

    expect(
      passQcSchema.safeParse({
        ticketId: "t1",
        outcome: "FAIL",
        qcNotes: "Still flickers",
      }).success,
    ).toBe(true);

    expect(
      assignTechnicianSchema.safeParse({ ticketId: "t1", technicianId: "u1" })
        .success,
    ).toBe(true);
    expect(
      removeRepairPartSchema.safeParse({ ticketId: "t1", partUsageId: "p1" })
        .success,
    ).toBe(true);
    expect(
      cancelServiceTicketSchema.safeParse({
        ticketId: "t1",
        reason: "",
      }).success,
    ).toBe(false);
    expect(
      cancelServiceTicketSchema.safeParse({
        ticketId: "t1",
        reason: "Resolved on site by school tech",
      }).success,
    ).toBe(true);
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
      createInlineSupplierSchema.safeParse({
        name: "Smart Cam",
      }).success,
    ).toBe(true);
    expect(
      createInlineSupplierSchema.safeParse({
        name: "Smart Cam",
        contactName: "Sokha",
        phone: "012 345 678",
        email: "sales@smartcam.example",
        rmaTerms: "12 months warranty",
        notes: "Phnom Penh HQ",
      }).success,
    ).toBe(true);
    expect(
      createInlineSupplierSchema.safeParse({
        name: "Smart Cam",
        email: "not-an-email",
      }).success,
    ).toBe(false);
    expect(
      updateSupplierSchema.safeParse({
        id: "sup_1",
        name: "Smart Cam Co., Ltd.",
        email: "",
        phone: "012 999 888",
      }).success,
    ).toBe(true);
    expect(deleteSupplierSchema.safeParse({ id: "sup_1" }).success).toBe(true);
    expect(deleteSupplierSchema.safeParse({ id: " " }).success).toBe(false);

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
      updateFunderContactsSchema.safeParse({
        funderId: "f_1",
        phone: "012 345 678",
        email: "funder@koompi.org",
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
        name: "Mini_PC",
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

    expect(
      cancelDeploymentSchema.safeParse({
        deploymentId: "dep_1",
        reason: "Wrong lab selected",
      }).success,
    ).toBe(true);
    expect(
      cancelDeploymentSchema.safeParse({
        deploymentId: "",
      }).success,
    ).toBe(false);
  });

  it("parses, serializes, and validates multi-line product specifications", () => {
    const parsed = parseSpecLines(
      "- 24 inch FHD LED\n- Resolution: 1920x1080 @75Hz - Port: VGA+HDMI\n- Resolution: 1920x1080 @75Hz",
    );
    expect(parsed).toEqual([
      "24 inch FHD LED",
      "Resolution: 1920x1080 @75Hz",
      "Port: VGA+HDMI",
    ]);

    const serialized = serializeSpecLines([
      "- Graphics: Intel UHD Graphics",
      "  ",
      "Dimensions: 115mm*113mm*40mm",
      "Dimensions: 115mm*113mm*40mm",
    ]);
    expect(serialized).toBe(
      "Graphics: Intel UHD Graphics\nDimensions: 115mm*113mm*40mm",
    );

    const longSpecs = Array.from(
      { length: 12 },
      (_, i) => `Feature ${i + 1}: 1234567890abcdef1234567890`,
    ).join("\n");
    expect(
      createCatalogItemSchema.safeParse({
        name: "KOOMPI Mini V2",
        category: "MINI_PC",
        trackingMode: "SERIALIZED",
        specs: longSpecs,
      }).success,
    ).toBe(true);

    expect(
      quickCreateItemSchema.safeParse({
        name: "KOOMPI Monitor 24in",
        categoryCode: "MONITOR",
        trackingMode: "SERIALIZED",
        specs: serialized,
      }).success,
    ).toBe(true);

    expect(
      buildItemSpecsValue({
        cpu: "Intel N150",
        ram: "16GB DDR4",
        storage: "256GB NVMe",
        os: null,
        specs: "Graphics: Intel UHD Graphics",
      }),
    ).toBe(
      "CPU: Intel N150\nRAM: 16GB DDR4\nStorage: 256GB NVMe\nGraphics: Intel UHD Graphics",
    );

    expect(
      extractSpecMetaFields(
        "CPU: Intel N150\nRAM: 16GB DDR4\nStorage: 256GB NVMe\nOS: KOOMPI OS\nGraphics: Intel UHD Graphics",
      ),
    ).toEqual({
      cpu: "Intel N150",
      ram: "16GB DDR4",
      storage: "256GB NVMe",
      os: "KOOMPI OS",
    });

    expect(formatModelSpec("V2")).toBe("Model: V2");
    expect(formatModelSpec("Model: V2")).toBe("Model: V2");
    expect(formatModelSpec("  ")).toBeNull();
  });
});
