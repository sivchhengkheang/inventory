import { describe, expect, it } from "vitest";
import {
  computeStepCounts,
  formatPartUsageLabel,
  getServiceAuditActionMeta,
  resolveTicketStage,
} from "@/modules/service/service-workflow";

describe("service-workflow", () => {
  it("resolves each ticket stage cleanly across all workflow statuses", () => {
    expect(
      resolveTicketStage({
        status: "COLLECTED",
        decision: "PENDING",
        schoolNotifiedAt: null,
      }),
    ).toBe("INSPECT");

    expect(
      resolveTicketStage({
        status: "INSPECTING",
        decision: "FIX",
        schoolNotifiedAt: null,
      }),
    ).toBe("NOTIFY");

    expect(
      resolveTicketStage({
        status: "SCHOOL_NOTIFIED",
        decision: "REPLACE_NEW",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("REPAIR");

    expect(
      resolveTicketStage({
        status: "IN_REPAIR",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("REPAIR");

    expect(
      resolveTicketStage({
        status: "QC_TESTING",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("REPAIR");

    expect(
      resolveTicketStage({
        status: "READY_TO_RETURN",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("RETURN");

    expect(
      resolveTicketStage({
        status: "CLOSED",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("CLOSED");

    expect(
      resolveTicketStage({
        status: "COLLECTED",
        decision: "PENDING",
        schoolNotifiedAt: null,
        cancelledAt: "2026-12-14T10:00:00Z",
      }),
    ).toBe("CLOSED");
  });

  it("computes open step counts accurately", () => {
    const counts = computeStepCounts([
      { status: "COLLECTED", decision: "PENDING", schoolNotifiedAt: null },
      { status: "INSPECTING", decision: "FIX", schoolNotifiedAt: null },
      {
        status: "IN_REPAIR",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      },
      {
        status: "SCHOOL_NOTIFIED",
        decision: "REPLACE_NEW",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      },
      {
        status: "READY_TO_RETURN",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      },
      {
        status: "CLOSED",
        decision: "FIX",
        schoolNotifiedAt: "2026-12-14T10:00:00Z",
      },
    ]);

    expect(counts).toEqual({
      allOpen: 5,
      inspect: 1,
      notify: 1,
      repair: 2,
      returnReady: 1,
    });
  });

  it("formats spare part usage labels for bulk and serialized parts", () => {
    expect(
      formatPartUsageLabel({
        quantity: 2,
        item: { name: "Power Adapter" },
        componentUnit: null,
      }),
    ).toBe("2x Power Adapter");

    expect(
      formatPartUsageLabel({
        quantity: 1,
        item: { name: "SSD 512GB" },
        componentUnit: { serialNumber: "SSD2600042" },
      }),
    ).toBe("SSD 512GB (S/N SSD2600042)");
  });

  it("maps service audit actions to readable labels and tones", () => {
    expect(getServiceAuditActionMeta("SERVICE_PART_CONSUMED")).toEqual({
      label: "Part Used",
      tone: "amber",
    });
    expect(getServiceAuditActionMeta("SERVICE_PART_REMOVED")).toEqual({
      label: "Part Removed",
      tone: "gray",
    });
    expect(getServiceAuditActionMeta("SERVICE_PART_RESTORED")).toEqual({
      label: "Part Restored",
      tone: "green",
    });
    expect(getServiceAuditActionMeta("SERVICE_REPLACED")).toEqual({
      label: "Unit Replaced",
      tone: "amber",
    });
    expect(getServiceAuditActionMeta("SERVICE_CUSTOM_STEP")).toEqual({
      label: "Custom Step",
      tone: "gray",
    });
  });
});
