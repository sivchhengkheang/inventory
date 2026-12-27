import { describe, expect, it } from "vitest";
import {
  csvEscape,
  formatComponentUnitsCsv,
  formatServiceTicketsCsv,
  toCsv,
} from "@/lib/csv-export";
import { buildExportHref } from "@/lib/export-url";

describe("csv-export utilities", () => {
  it("escapes commas, quotes, newlines, and formula prefixes safely", () => {
    expect(csvEscape('Hello, "World"\nLine2')).toBe(
      '"Hello, ""World""\nLine2"',
    );
    expect(csvEscape(null)).toBe("");
    expect(csvEscape("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvEscape("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvEscape("@malicious")).toBe("'@malicious");
    expect(csvEscape("-12.50")).toBe("-12.50");
    expect(toCsv(["Col A", "Col B"], [["x,1", 42]])).toBe(
      'Col A,Col B\n"x,1",42',
    );
  });

  it("builds export URLs preserving active date filters", () => {
    const params = new URLSearchParams({
      range: "30d",
      from: "2026-11-01",
      to: "2026-12-01",
      ignored: "foo",
    });

    expect(buildExportHref("service", params)).toBe(
      "/api/export?type=service&range=30d&from=2026-11-01&to=2026-12-01",
    );
    expect(buildExportHref("units")).toBe("/api/export?type=units");
  });

  it("formats service tickets CSV with stage, fee, parts cost, and replacement", () => {
    const csv = formatServiceTicketsCsv([
      {
        ticketNo: "SRV-2026-0001",
        status: "IN_REPAIR",
        decision: "REPAIR_OUT_OF_WARRANTY",
        reportedIssue: 'SSD boot error, "No OS"',
        warrantyEligible: false,
        repairFee: { toString: () => "25" },
        collectedAt: new Date("2026-12-10T03:00:00.000Z"),
        schoolNotifiedAt: new Date("2026-12-11T04:00:00.000Z"),
        qcPassedAt: null,
        closedAt: null,
        cancelledAt: null,
        cancelReason: null,
        recipientName: null,
        school: { name: "Aranhraingsei Lower Secondary School" },
        station: { stationCode: "ST-01" },
        originLocation: null,
        componentUnit: {
          serialNumber: "KMPMINI26000001",
          warrantyEnd: new Date("2027-06-01T00:00:00.000Z"),
          item: { name: "KOOMPI Mini PC" },
        },
        technician: { name: "Sokha" },
        createdBy: { name: "Chheng" },
        partUsages: [
          { quantity: 1, unitCost: { toString: () => "18.50" } },
          { quantity: 2, unitCost: { toString: () => "3" } },
        ],
        replacement: { newComponent: { serialNumber: "KMPMINI26000099" } },
      },
    ]);

    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Ticket #,Status,Stage,Decision,Serial");
    expect(lines[1]).toContain("SRV-2026-0001,IN_REPAIR,REPAIR,REPAIR_OUT_OF_WARRANTY");
    expect(lines[1]).toContain('"SSD boot error, ""No OS"""');
    expect(lines[1]).toContain(",No,2027-06-01,25.00,24.50,Sokha,Chheng,");
    expect(lines[1]).toContain(",KMPMINI26000099");
  });

  it("formats serialized component units CSV with prices, P/L, and holder info", () => {
    const csv = formatComponentUnitsCsv([
      {
        serialNumber: "WCH20241013073",
        model: '24"',
        status: "DEPLOYED",
        purchasePrice: { toString: () => "110" },
        unitCost: null,
        saleCost: { toString: () => "145.5" },
        warrantyEnd: new Date("2027-10-13T00:00:00.000Z"),
        receivedAt: new Date("2026-10-01T00:00:00.000Z"),
        remark: "Clean unit",
        item: {
          name: 'Monitor 24"',
          category: "MONITOR",
          model: '24"',
          unitPrice: { toString: () => "100" },
          saleCost: { toString: () => "140" },
        },
        location: {
          name: "Lab 1",
          school: { name: "Kandal High School" },
        },
        station: { stationCode: "ST-02" },
        funder: { name: "Ministry Grant" },
        deployment: {
          deploymentNo: "DEP-2026-0012",
          allocationType: "SCHOOL",
          recipientName: "Teacher Dara",
        },
      },
    ]);

    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("Serial,Item,Category,Model,Status");
    expect(lines[1]).toContain(
      'WCH20241013073,"Monitor 24""",MONITOR,"24""",DEPLOYED',
    );
    expect(lines[1]).toContain(
      "Lab 1,Kandal High School,ST-02,DEP-2026-0012,SCHOOL,Teacher Dara,Ministry Grant,110.00,145.50,35.50,2027-10-13,2026-10-01,Clean unit",
    );
  });
});
