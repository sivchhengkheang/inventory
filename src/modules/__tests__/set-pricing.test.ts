import { describe, expect, it } from "vitest";
import { slotMatchesCatalogItem } from "@/modules/deployments/custom-segments";
import { buildDeliveryNoteItems } from "@/modules/deployments/delivery-note-items";
import { createDeploymentSchema } from "@/modules/deployments/deployments.schema";
import {
  computeDeploymentTotals,
  DEFAULT_SET_UNIT_PRICE,
  resolveDiscountAmount,
} from "@/modules/deployments/set-pricing";

describe("set-pricing and Set/Set+Unique schema validation", () => {
  it("computes fixed and percentage discounts accurately", () => {
    expect(DEFAULT_SET_UNIT_PRICE).toBe("450.00");

    expect(
      resolveDiscountAmount({
        subtotal: 4500,
        mode: "FIXED",
        rawValue: "200",
      }),
    ).toEqual({ valid: true, discountAmount: 200 });

    expect(
      resolveDiscountAmount({
        subtotal: 4500,
        mode: "PERCENT",
        rawValue: "10",
      }),
    ).toEqual({ valid: true, discountAmount: 450 });

    expect(
      resolveDiscountAmount({
        subtotal: 4500,
        mode: "PERCENT",
        rawValue: "120",
      }).valid,
    ).toBe(false);

    expect(
      resolveDiscountAmount({
        subtotal: 500,
        mode: "FIXED",
        rawValue: "900",
      }),
    ).toEqual({ valid: true, discountAmount: 500 });
  });

  it("computes net deployment totals for Set, Content Server Set, and Set + Unique", () => {
    expect(
      computeDeploymentTotals({
        setCount: 10,
        setUnitPrice: 450,
        extraSaleSubtotal: 240,
        discountAmount: 100,
      }),
    ).toEqual({
      setSubtotal: 4500,
      serverSetSubtotal: 0,
      customSetsSubtotal: 0,
      grossSubtotal: 4740,
      appliedDiscount: 100,
      netTotal: 4640,
    });

    expect(
      computeDeploymentTotals({
        setCount: 10,
        setUnitPrice: 450,
        serverSetCount: 1,
        serverSetUnitPrice: 435,
        customSets: [{ setCount: 2, setUnitPrice: 250 }],
        extraSaleSubtotal: 120,
        discountAmount: 55,
      }),
    ).toEqual({
      setSubtotal: 4500,
      serverSetSubtotal: 435,
      customSetsSubtotal: 500,
      grossSubtotal: 5555,
      appliedDiscount: 55,
      netTotal: 5500,
    });
  });

  it("validates SET and SET_AND_UNIQUE payloads and catches mismatches or duplicates", () => {
    const validSetAndUnique = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET_AND_UNIQUE",
      setCount: 2,
      setUnitPrice: "450.00",
      discountAmount: "50.00",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-14",
      setMiniPcSerials: ["PC-1", "PC-2"],
      setMonitorSerials: ["MON-1", "MON-2"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 2 },
        { itemId: "pad_1", quantity: 2 },
      ],
      monitorSerials: ["MON-3"],
      bulkItems: [{ itemId: "cable_1", quantity: 3 }],
      saleCosts: [
        { itemId: "item_mon", saleCost: "120.00" },
        { itemId: "cable_1", saleCost: "5.00" },
      ],
    });
    expect(validSetAndUnique.success).toBe(true);

    const missingMonitor = createDeploymentSchema.safeParse({
      allocationType: "PARTNER",
      pickMode: "SET",
      setCount: 2,
      setUnitPrice: "450.00",
      recipientName: "Partner Co",
      handoverDate: "2026-12-14",
      setMiniPcSerials: ["PC-1", "PC-2"],
      setMonitorSerials: ["MON-1"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 2 },
        { itemId: "pad_1", quantity: 2 },
      ],
    });
    expect(missingMonitor.success).toBe(false);

    const duplicateSerial = createDeploymentSchema.safeParse({
      allocationType: "PARTNER",
      pickMode: "SET_AND_UNIQUE",
      setCount: 1,
      setUnitPrice: "450.00",
      recipientName: "Partner Co",
      handoverDate: "2026-12-14",
      setMiniPcSerials: ["PC-1"],
      setMonitorSerials: ["MON-1"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 1 },
        { itemId: "pad_1", quantity: 1 },
      ],
      miniPcSerials: ["PC-1"],
    });
    expect(duplicateSerial.success).toBe(false);
  });

  it("separates KOOMPI MiniStation set row from extra unique items on the delivery note", () => {
    const rows = buildDeliveryNoteItems({
      setCount: 12,
      setComponents: [
        {
          name: "KOOMPI Mini",
          category: "MINI_PC",
          remarkLines: ["Model: V2", "CPU: Intel Processor Alder Lake-N150"],
        },
        {
          name: "KOOMPI Monitor",
          category: "MONITOR",
          remarkLines: [
            "24 inch FHD LED - Resolution: 1920x1080 @75Hz - Port: VGA+HDMI",
          ],
        },
        {
          name: "Keyboard & Mouse Set",
          category: "KEYBOARD",
          remarkLines: ["USB wireless"],
        },
        {
          name: "Mouse Pad",
          category: "MOUSE_PAD",
          remarkLines: [],
        },
      ],
      extraItems: [
        {
          name: "KOOMPI Mini",
          qty: 9,
          remarkLines: ["Model: V2", "CPU: Intel Processor Alder Lake-N150"],
        },
        {
          name: "KOOMPI Monitor",
          qty: 2,
          remarkLines: ["24 inch FHD LED - Resolution: 1920x1080 @75Hz"],
        },
        {
          name: "Mouse Pad",
          qty: 3,
          remarkLines: [],
        },
      ],
    });

    expect(rows).toEqual([
      {
        name: "KOOMPI MiniStation (24inch)",
        qty: 12,
        remarkLines: [
          "Specifications:",
          "- KOOMPI Mini",
          "- Model: V2",
          "- CPU: Intel Processor Alder Lake-N150",
          "",
          "KOOMPI Monitor",
          "- 24 inch FHD LED",
          "- Resolution: 1920x1080 @75Hz",
          "- Port: VGA+HDMI",
          "",
          "Free accessories:",
          "- Keyboard & Mouse Set (USB wireless)",
          "- Mouse Pad",
        ],
      },
      {
        name: "KOOMPI Mini",
        qty: 9,
        remarkLines: [
          "Specifications:",
          "- Model: V2",
          "- CPU: Intel Processor Alder Lake-N150",
        ],
      },
      {
        name: "KOOMPI Monitor",
        qty: 2,
        remarkLines: [
          "Specifications:",
          "- 24 inch FHD LED",
          "- Resolution: 1920x1080 @75Hz",
        ],
      },
      {
        name: "Mouse Pad",
        qty: 3,
        remarkLines: [],
      },
    ]);
  });

  it("validates combined Mini Station + KOOMPI Content Server sets and rejects cross-set duplicates", () => {
    const validCombined = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET_AND_UNIQUE",
      setCount: 2,
      setUnitPrice: "450.00",
      serverSetCount: 1,
      serverSetUnitPrice: "435.00",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      setMiniPcSerials: ["PC-1", "PC-2"],
      setMonitorSerials: ["MON-1", "MON-2"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 2 },
        { itemId: "pad_1", quantity: 2 },
      ],
      serverSetMiniPcSerials: ["PC-SERVER-1"],
      serverSetBulkItems: [{ itemId: "router_1", quantity: 1 }],
      extraSerials: [],
      bulkItems: [{ itemId: "cable_1", quantity: 2 }],
    });
    expect(validCombined.success).toBe(true);

    const validServerOnly = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET",
      serverSetCount: 1,
      serverSetUnitPrice: "435.00",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      serverSetMiniPcSerials: ["PC-SERVER-1"],
      serverSetRouterSerials: ["RTR-1"],
    });
    expect(validServerOnly.success).toBe(true);

    const crossSetDuplicate = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET",
      setCount: 1,
      setUnitPrice: "450.00",
      serverSetCount: 1,
      serverSetUnitPrice: "435.00",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      setMiniPcSerials: ["PC-1"],
      setMonitorSerials: ["MON-1"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 1 },
        { itemId: "pad_1", quantity: 1 },
      ],
      serverSetMiniPcSerials: ["PC-1"],
      serverSetBulkItems: [{ itemId: "router_1", quantity: 1 }],
    });
    expect(crossSetDuplicate.success).toBe(false);
  });

  it("outputs KOOMPI Content Server as its own row on the delivery note", () => {
    const rows = buildDeliveryNoteItems({
      setCount: 10,
      setComponents: [
        {
          name: "KOOMPI Mini",
          category: "MINI_PC",
          remarkLines: ["Model: V2"],
        },
        {
          name: "KOOMPI Monitor",
          category: "MONITOR",
          remarkLines: ["24 inch FHD LED"],
        },
      ],
      serverSetCount: 1,
      serverSetComponents: [
        {
          name: "KOOMPI Mini",
          category: "MINI_PC",
          remarkLines: ["Model: V2", "CPU: Intel Processor Alder Lake-N150"],
        },
        {
          name: "Router",
          category: "OTHER",
          remarkLines: ["Dual-band Wi-Fi Router"],
        },
      ],
    });

    expect(rows.map((r) => ({ name: r.name, qty: r.qty }))).toEqual([
      { name: "KOOMPI MiniStation (24inch)", qty: 10 },
      { name: "KOOMPI Content Server", qty: 1 },
    ]);
    expect(rows[1]?.remarkLines).toEqual([
      "Specifications:",
      "- KOOMPI Mini",
      "- Model: V2",
      "- CPU: Intel Processor Alder Lake-N150",
      "",
      "Router",
      "- Dual-band Wi-Fi Router",
    ]);
  });

  it("allows Projector-only or combined Mini Station + Server + Projector deployments in SET mode", () => {
    const projectorOnlyInSetMode = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      extraSerials: ["PROJ-001"],
      saleCosts: [{ itemId: "proj_item", saleCost: "315.00" }],
    });
    expect(projectorOnlyInSetMode.success).toBe(true);

    const combinedWithProjector = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET",
      setCount: 1,
      setUnitPrice: "450.00",
      serverSetCount: 1,
      serverSetUnitPrice: "1500.00",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      setMiniPcSerials: ["PC-1"],
      setMonitorSerials: ["MON-1"],
      setBulkItems: [
        { itemId: "kb_1", quantity: 1 },
        { itemId: "pad_1", quantity: 1 },
      ],
      serverSetMiniPcSerials: ["SRV-1"],
      serverSetRouterSerials: ["RTR-1"],
      extraSerials: ["PROJ-001"],
    });
    expect(combinedWithProjector.success).toBe(true);
  });

  it("matches custom segment slots, validates custom set schemas, and outputs custom set delivery note rows", () => {
    expect(
      slotMatchesCatalogItem(
        { matchType: "CATEGORY", matchValue: "Projector" },
        { id: "i_1", category: "OTHER", categoryLabel: "Projector" },
      ),
    ).toBe(true);
    expect(
      slotMatchesCatalogItem(
        { matchType: "ITEM", matchValue: "i_2" },
        { id: "i_2", category: "OTHER", categoryLabel: null },
      ),
    ).toBe(true);

    const validCustomSet = createDeploymentSchema.safeParse({
      allocationType: "SCHOOL",
      pickMode: "SET",
      funderId: "f_1",
      schoolId: "s_1",
      labLocationId: "lab_1",
      handoverDate: "2026-12-16",
      customSets: [
        {
          segmentId: "seg_solar",
          title: "KOOMPI Solar Kit",
          setCount: 2,
          unitPrice: "250.00",
          serialNumbers: ["SOL-1", "SOL-2"],
          bulkItems: [{ itemId: "cable_1", quantity: 2 }],
        },
      ],
    });
    expect(validCustomSet.success).toBe(true);

    const noteRows = buildDeliveryNoteItems({
      customSets: [
        {
          title: "KOOMPI Solar Kit",
          setCount: 2,
          components: [
            {
              name: "Solar Panel",
              category: "OTHER",
              remarkLines: ["100W Monocrystalline"],
            },
            {
              name: "Battery Pack",
              category: "OTHER",
              remarkLines: ["24V 50Ah"],
            },
          ],
        },
      ],
    });
    expect(noteRows).toEqual([
      {
        name: "KOOMPI Solar Kit",
        qty: 2,
        remarkLines: [
          "Specifications:",
          "- Solar Panel",
          "- 100W Monocrystalline",
          "",
          "Battery Pack",
          "- 24V 50Ah",
        ],
      },
    ]);
  });
});
