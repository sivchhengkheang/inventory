import { describe, expect, it } from "vitest";
import {
  buildStockInDraftHash,
  hasStockInDraftContent,
  parseStockInDraft,
  type StockInDraftData,
} from "@/modules/inventory/stock-in-draft";

describe("stock-in draft helpers", () => {
  it("parses valid draft payloads, deduplicates serials, and rejects invalid versions", () => {
    expect(parseStockInDraft(null)).toBeNull();
    expect(parseStockInDraft("{invalid")).toBeNull();
    expect(parseStockInDraft(JSON.stringify({ version: 2 }))).toBeNull();

    const sample: StockInDraftData = {
      version: 1,
      updatedAt: "2026-12-27T05:40:00.000Z",
      itemId: "item-1",
      categoryCode: "MINI_PC",
      brand: "KOOMPI",
      model: "Mini 2026",
      unitPrice: "250",
      saleCost: "180",
      unitCost: "150",
      quantity: "3",
      locationId: "loc-1",
      supplierId: "sup-1",
      note: "Batch from supplier",
      specs: "RAM: 16GB",
      showExtraDetails: true,
      serialPrefix: "KMPMINI26000",
      serialList: ["KMPMINI260001", "kmpmini260001", "  KMPMINI260002  ", ""],
    };

    const parsed = parseStockInDraft(JSON.stringify(sample));
    expect(parsed).not.toBeNull();
    expect(parsed?.itemId).toBe("item-1");
    expect(parsed?.locationId).toBe("loc-1");
    expect(parsed?.serialPrefix).toBe("KMPMINI26000");
    expect(parsed?.serialList).toEqual(["KMPMINI260001", "KMPMINI260002"]);
    expect(parsed?.showExtraDetails).toBe(true);
  });

  it("ignores updatedAt when computing content hash", () => {
    const base: StockInDraftData = {
      version: 1,
      updatedAt: "2026-12-27T05:40:00.000Z",
      itemId: "item-1",
      categoryCode: "MINI_PC",
      brand: "KOOMPI",
      model: "",
      unitPrice: "",
      saleCost: "",
      unitCost: "",
      quantity: "1",
      locationId: "loc-1",
      supplierId: "",
      note: "",
      specs: "",
      showExtraDetails: false,
      serialPrefix: "",
      serialList: ["SN-001"],
    };

    expect(buildStockInDraftHash(base)).toBe(
      buildStockInDraftHash({
        ...base,
        updatedAt: "2026-12-27T06:00:00.000Z",
      }),
    );
    expect(buildStockInDraftHash(base)).not.toBe(
      buildStockInDraftHash({ ...base, serialList: ["SN-001", "SN-002"] }),
    );
  });

  it("detects meaningful stock-in draft content", () => {
    expect(
      hasStockInDraftContent({
        serialList: [],
        quantity: "1",
        note: "",
        unitCost: "",
        showExtraDetails: false,
      }),
    ).toBe(false);

    expect(
      hasStockInDraftContent({
        serialList: ["SN-1"],
        quantity: "1",
        note: "",
        unitCost: "",
        showExtraDetails: false,
      }),
    ).toBe(true);

    expect(
      hasStockInDraftContent({
        serialList: [],
        quantity: "4",
        note: "",
        unitCost: "",
        showExtraDetails: false,
      }),
    ).toBe(true);

    expect(
      hasStockInDraftContent({
        serialList: [],
        quantity: "1",
        note: "Supplier delivery",
        unitCost: "",
        showExtraDetails: false,
      }),
    ).toBe(true);
  });
});
