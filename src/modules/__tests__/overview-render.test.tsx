import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OverviewView } from "@/modules/overview/components/overview-view";
import { resolveDateRange } from "@/lib/date-range";
import { buildMovementTrendSeries } from "@/modules/overview/overview-helpers";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("range=7d"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

describe("OverviewView SSR render", () => {
  it("renders populated overview dashboard without runtime errors", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const trend = buildMovementTrendSeries(
      [
        {
          movementType: "IN",
          quantity: 10,
          createdAt: "2026-12-22T09:00:00.000",
        },
        {
          movementType: "DEPLOY_OUT",
          quantity: 4,
          createdAt: "2026-12-23T10:00:00.000",
        },
      ],
      resolveDateRange({ range: "7d" }, now),
      now,
    );

    const html = renderToStaticMarkup(
      <OverviewView
        rangeLabel="Last 7 days"
        serverNow={now.toISOString()}
        stats={{
          inStockUnits: 39,
          inStockBulk: 136,
          allocatedUnits: 12,
          deployedSchoolsCount: 2,
          deployedLabsCount: 3,
          openTicketsCount: 1,
          lowStockCount: 1,
          stockInThisWeek: 10,
          deployedThisWeek: 4,
          ticketsThisWeek: 1,
          lowStockOnOrderCount: 1,
        }}
        pendingInspection={[
          {
            id: "t1",
            ticketNo: "FIX2026_0001",
            collectedAt: "2026-12-23T08:00:00.000",
            school: { name: "Test School" },
            componentUnit: {
              serialNumber: "KMPMINI2600001",
              item: { name: "KOOMPI Mini PC" },
            },
          },
        ]}
        needSchoolNotice={[]}
        lowStockSkus={[
          {
            id: "sku1",
            name: "KOOMPI Content Server",
            category: "MINI_PC",
            minStockLevel: 5,
            hqQuantity: 2,
            onOrderQty: 3,
          },
        ]}
        recentMovements={[
          {
            id: "m1",
            movementType: "IN",
            quantity: 1,
            note: "PO2026_0001",
            createdAt: "2026-12-23T09:15:40.000",
            item: { id: "i1", name: "KOOMPI Mini PC" },
            componentUnit: { id: "u1", serialNumber: "SN001" },
            fromLocation: { name: "Office" },
            toLocation: { name: "KOOMPI Office" },
            performedBy: { name: "Admin" },
          },
          {
            id: "m2",
            movementType: "IN",
            quantity: 1,
            note: "PO2026_0001",
            createdAt: "2026-12-23T09:15:10.000",
            item: { id: "i1", name: "KOOMPI Mini PC" },
            componentUnit: { id: "u2", serialNumber: "SN002" },
            fromLocation: { name: "Office" },
            toLocation: { name: "KOOMPI Office" },
            performedBy: { name: "Admin" },
          },
          {
            id: "m3",
            movementType: "DEPLOY_OUT",
            quantity: 1,
            note: null,
            createdAt: "2026-12-22T14:30:00.000",
            item: { id: "i2", name: "KOOMPI Monitor" },
            componentUnit: { id: "u3", serialNumber: "MON001" },
            fromLocation: { name: "KOOMPI Office" },
            toLocation: { name: "Computer Lab 1" },
            performedBy: { name: "Admin" },
          },
        ]}
        schoolHealth={[
          {
            id: "s1",
            name: "School A",
            province: "Siem Reap",
            labCount: 2,
            itemCount: 10,
            healthyCount: 9,
            inRepairCount: 1,
          },
          {
            id: "s2",
            name: "School B",
            province: "Phnom Penh",
            labCount: 1,
            itemCount: 0,
            healthyCount: 0,
            inRepairCount: 0,
          },
        ]}
        categoryBreakdown={[
          {
            key: "mini pc",
            categoryCode: "MINI_PC",
            label: "Mini PC",
            serializedCount: 23,
            bulkCount: 0,
            totalCount: 23,
          },
          {
            key: "mouse pad",
            categoryCode: "MOUSE_PAD",
            label: "Mouse Pad",
            serializedCount: 0,
            bulkCount: 104,
            totalCount: 104,
          },
        ]}
        movementTrend={trend}
      />,
    );

    expect(html).toContain('href="/inventory?status=IN_STOCK"');
    expect(html).toContain('href="/inventory?status=DEPLOYED"');
    expect(html).toContain('href="/service"');
    expect(html).toContain('href="/inventory?lowStock=1"');
    expect(html).toContain("Stock Movement");
    expect(html).toContain("Needs Action");
    expect(html).toContain("Categories");
    expect(html).toContain("School Labs");
    expect(html).toContain("History");
    expect(html).toContain(">Title<");
    expect(html).toContain(">Movement<");
    expect(html).toContain(">Status<");
    expect(html).toContain(">Date<");
    expect(html).toContain("Today");
    expect(html).toContain("Yesterday");
    expect(html).toContain('href="/deployments/new?schoolId=s2"');
  });

  it("renders empty states cleanly without errors", () => {
    const now = new Date("2026-12-23T12:00:00.000");
    const html = renderToStaticMarkup(
      <OverviewView
        rangeLabel="All time"
        serverNow={now.toISOString()}
        stats={{
          inStockUnits: 0,
          inStockBulk: 0,
          allocatedUnits: 0,
          deployedSchoolsCount: 0,
          deployedLabsCount: 0,
          openTicketsCount: 0,
          lowStockCount: 0,
          stockInThisWeek: 0,
          deployedThisWeek: 0,
          ticketsThisWeek: 0,
          lowStockOnOrderCount: 0,
        }}
        pendingInspection={[]}
        needSchoolNotice={[]}
        lowStockSkus={[]}
        recentMovements={[]}
        schoolHealth={[]}
        categoryBreakdown={[]}
        movementTrend={buildMovementTrendSeries([], { preset: "all" }, now)}
      />,
    );

    expect(html).toContain("No movements in all time");
    expect(html).toContain("Nothing to inspect");
    expect(html).toContain("No HQ stock");
    expect(html).toContain("No schools yet");
    expect(html).toContain("No history in all time");
  });
});
