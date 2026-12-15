import { describe, expect, it } from "vitest";
import {
  computeStepCounts,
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
});
