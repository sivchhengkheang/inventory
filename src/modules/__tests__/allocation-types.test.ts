import { describe, expect, it } from "vitest";
import {
  ALLOCATION_TYPES,
  getAllocationTypeMeta,
} from "@/modules/deployments/allocation-types";

describe("allocation-types metadata", () => {
  it("lists all send types with matching delivery-note representative titles", () => {
    expect(ALLOCATION_TYPES).toEqual([
      { value: "SCHOOL", label: "School" },
      { value: "PARTNER", label: "Partner" },
      { value: "CUSTOMER", label: "Sale" },
      { value: "DONATE", label: "Donate" },
      { value: "TEAM", label: "Team" },
      { value: "TESTING", label: "Demo" },
    ]);

    expect(getAllocationTypeMeta("SCHOOL").representativeTitle).toBe(
      "School Representative",
    );
    expect(getAllocationTypeMeta("PARTNER").representativeTitle).toBe(
      "Partner Representative",
    );
    expect(getAllocationTypeMeta("CUSTOMER").representativeTitle).toBe(
      "Customer Representative",
    );
    expect(getAllocationTypeMeta("DONATE").representativeTitle).toBe(
      "Recipient Representative",
    );
    expect(getAllocationTypeMeta("TEAM").representativeTitle).toBe(
      "Team Representative",
    );
    expect(getAllocationTypeMeta("TESTING").representativeTitle).toBe(
      "Demo Representative",
    );
  });

  it("handles lowercase values and falls back to SCHOOL when omitted or unknown", () => {
    expect(getAllocationTypeMeta("partner").representativeTitle).toBe(
      "Partner Representative",
    );
    expect(getAllocationTypeMeta(undefined).value).toBe("SCHOOL");
    expect(getAllocationTypeMeta(null).value).toBe("SCHOOL");
    expect(getAllocationTypeMeta("UNKNOWN").value).toBe("SCHOOL");
  });
});
