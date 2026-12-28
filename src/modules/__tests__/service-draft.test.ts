import { describe, expect, it } from "vitest";
import {
  getServiceStepDraftKey,
  parseInspectDraft,
  parseNotifyDraft,
  parseReceiveDraft,
  parseRepairDraft,
  parseReplaceDraft,
  parseReturnDraft,
  parseServiceDraftPayload,
  sanitizeDraftImage,
  SERVICE_RECEIVE_DRAFT_KEY,
} from "@/modules/service/service-draft";

describe("service-draft helpers", () => {
  it("builds stable per-step and per-ticket storage keys", () => {
    expect(SERVICE_RECEIVE_DRAFT_KEY).toBe("koompi:service-draft:receive:v1");
    expect(getServiceStepDraftKey("inspect", "t_123")).toBe(
      "koompi:service-draft:inspect:t_123:v1",
    );
    expect(getServiceStepDraftKey("unrepairable", "t_456")).toBe(
      "koompi:service-draft:unrepairable:t_456:v1",
    );
    expect(getServiceStepDraftKey("return", "t_999")).toBe(
      "koompi:service-draft:return:t_999:v1",
    );
  });

  it("drops oversized inline data URLs while preserving stored URLs", () => {
    expect(sanitizeDraftImage("/api/storage/file/abc123")).toBe(
      "/api/storage/file/abc123",
    );
    expect(sanitizeDraftImage("data:image/png;base64,tiny")).toBe(
      "data:image/png;base64,tiny",
    );
    expect(
      sanitizeDraftImage(`data:image/png;base64,${"A".repeat(130_000)}`),
    ).toBeNull();
    expect(sanitizeDraftImage("   ")).toBeNull();
  });

  it("parses valid payloads for every Service Prepare step and rejects bad versions", () => {
    expect(parseServiceDraftPayload(null, parseInspectDraft)).toBeNull();
    expect(parseServiceDraftPayload("{bad", parseInspectDraft)).toBeNull();
    expect(
      parseServiceDraftPayload(
        JSON.stringify({ version: 2, notes: "x" }),
        parseInspectDraft,
      ),
    ).toBeNull();

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          updatedAt: "2026-12-28T03:00:00.000Z",
          componentUnitId: "u1",
          collectedAt: "2026-12-28",
          issueCategory: "Power",
          reportedIssue: "Will not boot",
          intakePhoto: "/api/storage/file/p1",
        }),
        parseReceiveDraft,
      ),
    ).toMatchObject({
      componentUnitId: "u1",
      issueCategory: "Power",
      reportedIssue: "Will not boot",
      intakePhoto: "/api/storage/file/p1",
    });

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          decision: "FIX",
          notes: "Bad SSD",
        }),
        parseInspectDraft,
      ),
    ).toMatchObject({ decision: "FIX", notes: "Bad SSD" });

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          nextAction: "INVALID",
          repairFee: "25",
          note: "Called school",
        }),
        parseNotifyDraft,
      ),
    ).toMatchObject({
      nextAction: "PROCEED_REPAIR",
      repairFee: "25",
      note: "Called school",
    });

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          qcNotes: "Replaced fan",
          repairFee: "15.00",
        }),
        parseRepairDraft,
      ),
    ).toMatchObject({ qcNotes: "Replaced fan", repairFee: "15.00" });

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          newComponentId: "u2",
          replacementType: "FIRST_YEAR_WARRANTY",
          repairFee: "",
          notes: "Swap unit",
          receiverName: "Sok",
          contactPhone: "012 345 678",
          proofImage: "/api/storage/file/p2",
        }),
        parseReplaceDraft,
      ),
    ).toMatchObject({
      newComponentId: "u2",
      receiverName: "Sok",
      proofImage: "/api/storage/file/p2",
    });

    expect(
      parseServiceDraftPayload(
        JSON.stringify({
          version: 1,
          repairFee: "10",
          receiverName: "Dara",
          contactPhone: "099 888 777",
          proofImage: "/api/storage/file/p3",
        }),
        parseReturnDraft,
      ),
    ).toMatchObject({
      repairFee: "10",
      receiverName: "Dara",
      contactPhone: "099 888 777",
      proofImage: "/api/storage/file/p3",
    });
  });
});
