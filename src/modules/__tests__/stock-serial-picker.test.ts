import { describe, expect, it } from "vitest";
import {
  buildStockSerialGroups,
  getStockSerialVariantKey,
  type StockSerialOption,
} from "@/components/shared/stock-serial-picker";

function makeMonitorOption(
  serialNumber: string,
  itemId: string,
  model: string,
  name = "KOOMPI Monitor"
): StockSerialOption {
  return {
    id: serialNumber,
    serialNumber,
    status: "IN_STOCK",
    locationName: "KOOMPI Office",
    item: {
      id: itemId,
      name,
      model,
      category: "MONITOR",
    },
  };
}

describe("StockSerialPicker variant grouping", () => {
  it("groups multi-size monitors cleanly on one side with concise size labels", () => {
    const options: StockSerialOption[] = [
      makeMonitorOption("MON-24-01", "item-24", "24-inch"),
      makeMonitorOption("MON-24-02", "item-24", "24-inch"),
      makeMonitorOption("MON-238-01", "item-238", "23.8-inch"),
      makeMonitorOption("MON-215-01", "item-215", "21.5-inch"),
      makeMonitorOption("MON-215-02", "item-215", "21.5-inch"),
    ];

    const groups = buildStockSerialGroups(options);
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => `${g.label} (${g.count})`)).toEqual([
      "21.5-inch (2)",
      "23.8-inch (1)",
      "24-inch (2)",
    ]);
    expect(groups.every((g) => g.subtitle === null)).toBe(true);
    expect(getStockSerialVariantKey(options[0])).toBe("item-24");
  });

  it("keeps distinct item names + models when variants have different names", () => {
    const options: StockSerialOption[] = [
      makeMonitorOption("S-01", "i1", "24-inch", "KOOMPI Display"),
      makeMonitorOption("S-02", "i2", "27-inch", "Dell Display"),
    ];

    const groups = buildStockSerialGroups(options);
    expect(groups).toEqual([
      { key: "i2", label: "Dell Display", subtitle: "27-inch", count: 1 },
      { key: "i1", label: "KOOMPI Display", subtitle: "24-inch", count: 1 },
    ]);
  });
});
