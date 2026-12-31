import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { restorePartUsagesToStock } from "@/modules/service/repair.service";
import { TicketDetailView } from "@/modules/service/components/ticket-detail-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/service/t1",
}));

const {
  applyStockDeltaMock,
  getSystemLocationMock,
  recordMovementMock,
  recordAuditLogMock,
} = vi.hoisted(() => ({
  applyStockDeltaMock: vi.fn(),
  getSystemLocationMock: vi.fn(),
  recordMovementMock: vi.fn(),
  recordAuditLogMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  DB_TX_OPTIONS: {},
  prisma: {},
}));

vi.mock("@/modules/inventory/ledger.service", () => ({
  applyStockDelta: applyStockDeltaMock,
  getSystemLocation: getSystemLocationMock,
  recordMovement: recordMovementMock,
}));

vi.mock("@/modules/audit/audit.service", () => ({
  recordAuditLog: recordAuditLogMock,
}));

describe("TicketDetailView parts & replacements history", () => {
  it("lists individual installed parts, replacement details, and action badges on a closed ticket", () => {
    const html = renderToStaticMarkup(
      <TicketDetailView
        ticket={{
          id: "t1",
          ticketNo: "FIX2026_0010",
          status: "CLOSED",
          decision: "REPLACE_NEW",
          reportedIssue: "[Power / No Boot] Won't power on",
          collectedAt: "2026-12-20T09:00:00.000Z",
          warrantyEligible: true,
          inspectionNotes: "Motherboard fault",
          schoolNotifiedAt: "2026-12-21T08:00:00.000Z",
          schoolNotificationNote: "Confirmed warranty replacement",
          repairFee: "5.00",
          qcPassedAt: null,
          qcNotes: "Verified boot",
          closedAt: "2026-12-22T11:00:00.000Z",
          returnSignedBy: "Dara",
          returnContactPhone: "012345678",
          school: {
            id: "s1",
            name: "Angkor High",
            focalPerson: "Dara",
            phone: "012345678",
          },
          station: { id: "st1", stationCode: "ST-01" },
          componentUnit: {
            id: "u-old",
            itemId: "i1",
            serialNumber: "KMPMINI2600001",
            status: "SCRAPPED_RMA",
            warrantyStart: "2026-01-01T00:00:00.000Z",
            warrantyEnd: "2027-01-01T00:00:00.000Z",
            item: { name: "KOOMPI Mini PC" },
            funder: null,
            deployment: {
              id: "d1",
              deploymentNo: "DEP2026_0001",
              allocationType: "SCHOOL",
              recipientName: null,
              recipientPhone: null,
            },
          },
          partUsages: [
            {
              id: "p1",
              quantity: 2,
              unitCost: "12.50",
              createdAt: "2026-12-21T10:00:00.000Z",
              item: { name: "DC Power Cable" },
              componentUnit: null,
            },
            {
              id: "p2",
              quantity: 1,
              unitCost: "35.00",
              createdAt: "2026-12-21T10:05:00.000Z",
              item: { name: "SSD 512GB" },
              componentUnit: { id: "u-ssd", serialNumber: "SSD2600099" },
            },
          ],
          replacement: {
            replacementType: "FIRST_YEAR_WARRANTY",
            notes: "Swapped full unit",
            oldComponent: { id: "u-old", serialNumber: "KMPMINI2600001" },
            newComponent: {
              id: "u-new",
              serialNumber: "KMPMINI2600088",
              item: { name: "KOOMPI Mini PC" },
            },
          },
        }}
        auditLogs={[
          {
            id: "a1",
            action: "SERVICE_PART_CONSUMED",
            summary: "Consumed SSD 512GB (SSD2600099) on FIX2026_0010",
            reason: null,
            createdAt: "2026-12-21T10:05:00.000Z",
            performedBy: { id: "stf1", name: "Sokha", role: "TECHNICIAN" },
          },
          {
            id: "a2",
            action: "SERVICE_PART_RESTORED",
            summary: "Restored 1x Thermal Paste back to stock (FIX2026_0010)",
            reason: "Returned unused test parts before unit replacement",
            createdAt: "2026-12-22T10:55:00.000Z",
            performedBy: { id: "stf1", name: "Sokha", role: "TECHNICIAN" },
          },
        ]}
        bulkSpareParts={[]}
        replacementCandidates={[]}
      />,
    );

    expect(html).toContain("Parts Used (2)");
    expect(html).toContain("DC Power Cable");
    expect(html).toContain("× 2");
    expect(html).toContain("SSD 512GB");
    expect(html).toContain("S/N SSD2600099");
    expect(html).toContain('href="/inventory/units/SSD2600099"');
    expect(html).toContain("Unit Replaced");
    expect(html).toContain("KMPMINI2600001");
    expect(html).toContain("KMPMINI2600088");
    expect(html).toContain("Swapped full unit");
    expect(html).toContain("Part Used");
    expect(html).toContain("Part Restored");
    expect(html).toContain("Service Fee");
    expect(html).toContain("Total Cost");
  });
});

describe("restorePartUsagesToStock audit logging", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSystemLocationMock.mockImplementation(
      async (_tx: unknown, code: string) => ({ id: `loc-${code}` }),
    );
  });

  it("records SERVICE_PART_RESTORED audit log when ticketId is provided", async () => {
    const tx = {
      componentUnit: { update: vi.fn() },
      repairPartUsage: { deleteMany: vi.fn() },
    };

    await restorePartUsagesToStock(tx as never, {
      ticketId: "t1",
      ticketNo: "FIX2026_0010",
      usages: [
        {
          id: "p1",
          itemId: "i1",
          componentUnitId: "u-ssd",
          quantity: 1,
          item: { name: "SSD 512GB" },
          componentUnit: { serialNumber: "SSD2600099" },
        },
        {
          id: "p2",
          itemId: "i2",
          componentUnitId: null,
          quantity: 2,
          item: { name: "DC Cable" },
          componentUnit: null,
        },
      ],
      staffId: "stf1",
      notePrefix: "Returned from cancelled ticket:",
      reason: "Customer withdrew request",
    });

    expect(recordMovementMock).toHaveBeenCalledTimes(2);
    expect(recordMovementMock).toHaveBeenNthCalledWith(
      1,
      tx,
      expect.objectContaining({
        note: "Returned from cancelled ticket: SSD 512GB (S/N SSD2600099) back to stock",
      }),
    );
    expect(recordAuditLogMock).toHaveBeenCalledTimes(1);
    expect(recordAuditLogMock).toHaveBeenCalledWith(tx, {
      entityType: "ServiceTicket",
      entityId: "t1",
      action: "SERVICE_PART_RESTORED",
      summary:
        "Restored SSD 512GB (S/N SSD2600099), 2x DC Cable back to stock (FIX2026_0010)",
      afterData: {
        count: 2,
        parts: [
          {
            itemId: "i1",
            itemName: "SSD 512GB",
            componentUnitId: "u-ssd",
            serialNumber: "SSD2600099",
            quantity: 1,
          },
          {
            itemId: "i2",
            itemName: "DC Cable",
            componentUnitId: null,
            serialNumber: null,
            quantity: 2,
          },
        ],
      },
      reason: "Customer withdrew request",
      performedById: "stf1",
    });
  });

  it("skips SERVICE_PART_RESTORED audit log when ticketId is omitted", async () => {
    const tx = {
      componentUnit: { update: vi.fn() },
      repairPartUsage: { deleteMany: vi.fn() },
    };

    await restorePartUsagesToStock(tx as never, {
      ticketNo: "FIX2026_0010",
      usages: [
        {
          id: "p2",
          itemId: "i2",
          componentUnitId: null,
          quantity: 1,
          item: { name: "DC Cable" },
          componentUnit: null,
        },
      ],
      staffId: "stf1",
      notePrefix: "Returned",
    });

    expect(recordMovementMock).toHaveBeenCalledTimes(1);
    expect(recordAuditLogMock).not.toHaveBeenCalled();
  });
});
