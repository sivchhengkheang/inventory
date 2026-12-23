import { describe, expect, it } from "vitest";
import { resolveDateRange } from "@/lib/date-range";
import {
  buildMovementTrendSeries,
  computeStockProgress,
  groupAndCollapseMovements,
  type OverviewMovementEntry,
} from "@/modules/overview/overview-helpers";

function makeMovement(
  overrides: Partial<OverviewMovementEntry>,
): OverviewMovementEntry {
  return {
    id: "m1",
    movementType: "IN",
    quantity: 1,
    note: null,
    createdAt: "2026-12-23T09:15:10.000",
    item: { id: "item_1", name: "KOOMPI Mini PC" },
    componentUnit: { id: "u1", serialNumber: "KMPMINI2600001" },
    fromLocation: { name: "Office" },
    toLocation: { name: "KOOMPI Office" },
    performedBy: { name: "Admin" },
    ...overrides,
  };
}

describe("overview helpers", () => {
  it("groups movements under Today, Yesterday, and older dates", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const groups = groupAndCollapseMovements(
      [
        makeMovement({ id: "m1", createdAt: "2026-12-23T10:00:00.000" }),
        makeMovement({
          id: "m2",
          movementType: "DEPLOY_OUT",
          createdAt: "2026-12-22T15:00:00.000",
        }),
        makeMovement({
          id: "m3",
          movementType: "COLLECT_IN",
          createdAt: "2026-12-20T09:00:00.000",
        }),
      ],
      { now, filter: "ALL" },
    );

    expect(groups.map((g) => g.label)).toEqual([
      "Today",
      "Yesterday",
      "Dec 20",
    ]);
  });

  it("filters movements by All / In / Out / Collect chips", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const rows = [
      makeMovement({ id: "in1", movementType: "IN" }),
      makeMovement({ id: "out1", movementType: "DEPLOY_OUT" }),
      makeMovement({ id: "col1", movementType: "COLLECT_IN" }),
    ];

    expect(
      groupAndCollapseMovements(rows, { filter: "IN", now })[0]?.items.map(
        (i) => i.id,
      ),
    ).toEqual(["in1"]);
    expect(
      groupAndCollapseMovements(rows, { filter: "OUT", now })[0]?.items.map(
        (i) => i.id,
      ),
    ).toEqual(["out1"]);
    expect(
      groupAndCollapseMovements(rows, { filter: "COLLECT", now })[0]?.items.map(
        (i) => i.id,
      ),
    ).toEqual(["col1"]);
  });

  it("collapses consecutive identical Stock In items from the same minute", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const rows = [
      makeMovement({
        id: "m1",
        createdAt: "2026-12-23T09:15:42.000",
        componentUnit: { id: "u1", serialNumber: "SN001" },
      }),
      makeMovement({
        id: "m2",
        createdAt: "2026-12-23T09:15:05.000",
        componentUnit: { id: "u2", serialNumber: "SN002" },
      }),
      makeMovement({
        id: "m3",
        createdAt: "2026-12-23T09:14:55.000",
        componentUnit: { id: "u3", serialNumber: "SN003" },
      }),
    ];

    const collapsed = groupAndCollapseMovements(rows, {
      now,
      collapseSameMinuteIn: true,
    });
    expect(collapsed[0].items).toHaveLength(2);
    expect(collapsed[0].items[0]).toMatchObject({
      collapsedCount: 2,
      quantity: 2,
      serialNumbers: ["SN001", "SN002"],
    });
    expect(collapsed[0].items[1].collapsedCount).toBe(1);
  });

  it("builds daily trend buckets synced with 7d date range", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const range = resolveDateRange({ range: "7d" }, now);
    const series = buildMovementTrendSeries(
      [
        {
          movementType: "IN",
          quantity: 5,
          createdAt: "2026-12-22T10:00:00.000",
        },
        {
          movementType: "DEPLOY_OUT",
          quantity: 3,
          createdAt: "2026-12-23T11:00:00.000",
        },
      ],
      range,
      now,
    );

    expect(series.granularity).toBe("day");
    expect(series.buckets).toHaveLength(7);
    expect(series.totalIn).toBe(5);
    expect(series.totalOut).toBe(3);
    expect(series.maxCount).toBe(5);
  });

  it("computes low stock progress percentage and tone", () => {
    expect(computeStockProgress(0, 5)).toEqual({ percent: 0, tone: "rose" });
    expect(computeStockProgress(2, 5)).toEqual({ percent: 40, tone: "amber" });
  });
});
