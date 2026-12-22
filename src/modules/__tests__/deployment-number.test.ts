import { describe, expect, it } from "vitest";
import {
  computeNextYearlyDeploymentNo,
  getDeploymentYearPrefix,
} from "@/modules/deployments/delivery-note-items";

describe("yearly KMP deployment number generator", () => {
  it("builds Phnom Penh year prefix KMPYYYY_", () => {
    expect(getDeploymentYearPrefix(new Date("2026-12-31T18:00:00.000Z"))).toBe(
      "KMP2027_",
    );
    expect(getDeploymentYearPrefix(new Date("2026-12-21T11:00:00.000Z"))).toBe(
      "KMP2026_",
    );
  });

  it("starts at 0001, increments numerically past 9999, and ignores legacy prefixes", () => {
    expect(computeNextYearlyDeploymentNo("KMP2026_", [])).toBe("KMP2026_0001");
    expect(
      computeNextYearlyDeploymentNo("KMP2026_", [
        "DEP-20261221-RJ2M",
        "PAR-20261221-YOXJ",
        "KMP2026_0001",
        "KMP2026_0009",
      ]),
    ).toBe("KMP2026_0010");
    expect(
      computeNextYearlyDeploymentNo("KMP2026_", [
        "KMP2026_0002",
        "KMP2026_9999",
        "KMP2026_10000",
      ]),
    ).toBe("KMP2026_10001");
    expect(
      computeNextYearlyDeploymentNo("KMP2027_", ["KMP2026_0042"]),
    ).toBe("KMP2027_0001");
  });
});
