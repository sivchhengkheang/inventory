import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ComponentStatus,
  LocationType,
  MovementType,
} from "@/generated/prisma/client";

const mocks = vi.hoisted(() => ({
  tx: {
    deployment: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    componentUnit: {
      updateMany: vi.fn(),
    },
    stockBalance: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    stockMovement: {
      findMany: vi.fn(),
      createMany: vi.fn(),
    },
  },
  applyStockDelta: vi.fn(),
  getSystemLocation: vi.fn(),
  recordMovement: vi.fn(),
  recordAuditLog: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: async (fn: (tx: typeof mocks.tx) => Promise<unknown>) =>
      fn(mocks.tx),
  },
}));

vi.mock("@/modules/inventory/ledger.service", () => ({
  applyStockDelta: mocks.applyStockDelta,
  getSystemLocation: mocks.getSystemLocation,
  recordMovement: mocks.recordMovement,
}));

vi.mock("@/modules/audit/audit.service", () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

import { cancelDeployment } from "@/modules/deployments/deploy.service";

describe("cancelDeployment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSystemLocation.mockResolvedValue({
      id: "loc_hq",
      code: "STOCK",
    });
    mocks.tx.deployment.update.mockImplementation(async ({ data }) => ({
      id: "dep_1",
      deploymentNo: "DEP-20261214-ABCD",
      schoolId: "school_1",
      ...data,
    }));
  });

  it("batches restoring serialized units, bulk items, and stock movements", async () => {
    mocks.tx.deployment.findUnique.mockResolvedValue({
      id: "dep_1",
      deploymentNo: "DEP-20261214-ABCD",
      recipientName: "Teacher Dara",
      cancelledAt: null,
      returnedAt: null,
      handoverSignedBy: null,
      handoverSignedAt: null,
      components: [
        {
          id: "unit_1",
          itemId: "item_pc",
          locationId: "loc_lab",
          status: ComponentStatus.IN_TRANSIT_OUT,
        },
        {
          id: "unit_2",
          itemId: "item_mon",
          locationId: "loc_lab",
          status: ComponentStatus.IN_TRANSIT_OUT,
        },
      ],
    });

    mocks.tx.stockMovement.findMany
      .mockResolvedValueOnce([
        {
          componentUnitId: "unit_1",
          fromLocationId: "loc_hq",
          fromLocation: { type: LocationType.HQ_STOCK },
        },
        {
          componentUnitId: "unit_2",
          fromLocationId: "loc_refurb",
          fromLocation: { type: LocationType.REFURBISHED },
        },
      ])
      .mockResolvedValueOnce([
        {
          itemId: "item_kb",
          fromLocationId: "loc_hq",
          toLocationId: "loc_lab",
          quantity: 5,
        },
      ]);

    mocks.tx.stockBalance.findMany.mockResolvedValue([
      { itemId: "item_pc", locationId: "loc_lab", quantity: 1 },
      { itemId: "item_pc", locationId: "loc_hq", quantity: 0 },
      { itemId: "item_mon", locationId: "loc_lab", quantity: 1 },
      { itemId: "item_mon", locationId: "loc_refurb", quantity: 0 },
      { itemId: "item_kb", locationId: "loc_lab", quantity: 5 },
      { itemId: "item_kb", locationId: "loc_hq", quantity: 10 },
    ]);

    const res = await cancelDeployment(
      { deploymentId: "dep_1", reason: "Wrong school selected" },
      "staff_1",
    );

    expect(res.cancelledAt).toBeInstanceOf(Date);
    expect(res.cancelReason).toBe("Wrong school selected");

    expect(mocks.tx.componentUnit.updateMany).toHaveBeenCalledTimes(2);
    expect(mocks.tx.componentUnit.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: { in: ["unit_1"] } },
      data: expect.objectContaining({
        status: ComponentStatus.IN_STOCK,
        locationId: "loc_hq",
        deploymentId: null,
        funderId: null,
        stationId: null,
        warrantyStart: null,
        warrantyEnd: null,
      }),
    });
    expect(mocks.tx.componentUnit.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: { in: ["unit_2"] } },
      data: expect.objectContaining({
        status: ComponentStatus.REFURBISHED,
        locationId: "loc_refurb",
        deploymentId: null,
      }),
    });

    expect(mocks.tx.stockBalance.upsert).toHaveBeenCalledWith({
      where: { itemId_locationId: { itemId: "item_kb", locationId: "loc_lab" } },
      update: { quantity: 0 },
      create: { itemId: "item_kb", locationId: "loc_lab", quantity: 0 },
    });
    expect(mocks.tx.stockBalance.upsert).toHaveBeenCalledWith({
      where: { itemId_locationId: { itemId: "item_kb", locationId: "loc_hq" } },
      update: { quantity: 15 },
      create: { itemId: "item_kb", locationId: "loc_hq", quantity: 15 },
    });

    expect(mocks.tx.stockMovement.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          itemId: "item_pc",
          componentUnitId: "unit_1",
          movementType: MovementType.COLLECT_IN,
          referenceType: "CANCEL",
          referenceId: "DEP-20261214-ABCD",
        }),
        expect.objectContaining({
          itemId: "item_kb",
          componentUnitId: null,
          movementType: MovementType.COLLECT_IN,
          quantity: 5,
          referenceType: "CANCEL",
          referenceId: "DEP-20261214-ABCD",
        }),
      ]),
    });

    expect(mocks.recordAuditLog).toHaveBeenCalledWith(
      mocks.tx,
      expect.objectContaining({
        action: "DEPLOYMENT_CANCELLED",
        entityId: "dep_1",
      }),
    );
  });

  it("rejects cancelling signed, returned, or already cancelled deployments", async () => {
    mocks.tx.deployment.findUnique.mockResolvedValueOnce({
      id: "dep_1",
      deploymentNo: "DEP-1",
      cancelledAt: null,
      returnedAt: null,
      handoverSignedBy: "Teacher Sok",
      handoverSignedAt: new Date(),
      components: [],
    });
    await expect(
      cancelDeployment({ deploymentId: "dep_1" }, "staff_1"),
    ).rejects.toThrow("Signed deliveries cannot be cancelled");

    mocks.tx.deployment.findUnique.mockResolvedValueOnce({
      id: "dep_2",
      deploymentNo: "DEP-2",
      cancelledAt: new Date(),
      returnedAt: null,
      handoverSignedBy: null,
      handoverSignedAt: null,
      components: [],
    });
    await expect(
      cancelDeployment({ deploymentId: "dep_2" }, "staff_1"),
    ).rejects.toThrow("already cancelled");

    mocks.tx.deployment.findUnique.mockResolvedValueOnce({
      id: "dep_3",
      deploymentNo: "DEP-3",
      cancelledAt: null,
      returnedAt: new Date(),
      handoverSignedBy: null,
      handoverSignedAt: null,
      components: [],
    });
    await expect(
      cancelDeployment({ deploymentId: "dep_3" }, "staff_1"),
    ).rejects.toThrow("Returned deployments cannot be cancelled");
  });
});
