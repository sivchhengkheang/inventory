import { describe, expect, it } from "vitest";
import {
  countDraftSelectedSerialsAndBulk,
  parseDeploymentDraft,
  reconcileDraftBulkCounts,
  reconcileDraftSerials,
  type DeploymentDraftData,
} from "@/modules/deployments/deployment-draft";

describe("deployment draft helpers", () => {
  it("parses valid draft payloads and rejects invalid or version-mismatched data", () => {
    expect(parseDeploymentDraft(null)).toBeNull();
    expect(parseDeploymentDraft("{bad json")).toBeNull();
    expect(parseDeploymentDraft(JSON.stringify({ version: 2 }))).toBeNull();

    const sample: DeploymentDraftData = {
      version: 1,
      updatedAt: "2026-12-25T10:00:00.000Z",
      step: 2,
      allocationType: "SCHOOL",
      funderId: "f1",
      schoolId: "s1",
      labLocationId: "l1",
      recipientName: "Teacher A",
      recipientPhone: "012345678",
      handoverDate: "2026-12-25",
      warrantyMonths: "12",
      notes: "Lab setup",
      pickMode: "SET_AND_UNIQUE",
      includeMiniSet: true,
      includeServerSet: true,
      includeProjector: false,
      activeCustomSegmentIds: ["seg1", "seg1"],
      setCountDraft: "2",
      stationMiniPcSerials: ["PC-1", "PC-2", "PC-1"],
      stationMonitorSerials: ["MON-1"],
      setKeyboardItemId: "kb1",
      setMousePadItemId: "mp1",
      setUnitPriceDraft: "450",
      serverSetCountDraft: "1",
      serverSetMiniPcSerials: ["SRV-1"],
      serverSetRouterSerials: [],
      serverSetRouterItemId: "",
      serverRouterPickMode: "SERIAL",
      serverSetPriceOverride: null,
      projectorSerials: [],
      customSetCounts: { seg1: "1" },
      customSlotSerials: { "seg1:slot1": ["CS-1"] },
      customSlotBulkIds: {},
      customSetPriceOverrides: {},
      customItemBulkCounts: {},
      miniPcSerials: ["PC-3"],
      monitorSerials: [],
      extraSerials: [],
      bulkCounts: { kb1: "3" },
      productSaleCosts: {},
      discountMode: "FIXED",
      discountDraft: "10",
    };

    const parsed = parseDeploymentDraft(JSON.stringify(sample));
    expect(parsed).not.toBeNull();
    expect(parsed?.pickMode).toBe("SET_AND_UNIQUE");
    expect(parsed?.stationMiniPcSerials).toEqual(["PC-1", "PC-2"]);
    expect(parsed?.activeCustomSegmentIds).toEqual(["seg1"]);
    expect(countDraftSelectedSerialsAndBulk(parsed!)).toBe(9);
  });

  it("reconciles saved serials and bulk counts against live stock without wiping valid picks", () => {
    const validSerials = new Set(["PC-1", "PC-3", "SRV-1"]);
    expect(
      reconcileDraftSerials(["PC-1", "PC-2", "PC-3", "PC-1"], validSerials)
    ).toEqual(["PC-1", "PC-3"]);

    const bulkStock = new Map([
      ["kb1", 2],
      ["mp1", 0],
    ]);
    expect(
      reconcileDraftBulkCounts({ kb1: "5", mp1: "1", deleted: "3" }, bulkStock)
    ).toEqual({ kb1: "2" });
  });
});
