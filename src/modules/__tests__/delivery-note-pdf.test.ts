import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { generateDeliveryNotePdf } from "@/modules/deployments/delivery-note-pdf";
import {
  buildDeliveryNoteFilename,
  type DeliveryNoteData,
} from "@/modules/deployments/delivery-note-items";

function makeSampleNote(itemCount = 2): DeliveryNoteData {
  return {
    deploymentNo: "SCH-20261221-TEST",
    allocationType: "SCHOOL",
    date: "Dec 21, 2026",
    toName: "Kandal High School",
    contactPerson: "Sokha",
    phoneNumber: "012 345 678",
    province: "Kandal",
    address: "Kandal Province",
    items: Array.from({ length: itemCount }, (_, i) => ({
      name: `KOOMPI MiniStation Set #${i + 1}`,
      qty: 5,
      remarkLines: [
        "Specifications:",
        "- KOOMPI Mini PC v2",
        "- CPU: Intel N150 · RAM: 16GB · Storage: 256GB NVMe",
        "",
        "Free accessories:",
        "- Keyboard & Mouse Set · Mouse Pad",
      ],
    })),
    note: "Handover scheduled morning — confirm phone first",
  };
}

describe("generateDeliveryNotePdf", () => {
  it("generates a 1-page A4 landscape 2-copy PDF for normal item lists", async () => {
    const bytes = await generateDeliveryNotePdf(makeSampleNote(1));
    expect(bytes.byteLength).toBeGreaterThan(1000);

    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    const page = parsed.getPage(0);
    const { width, height } = page.getSize();
    expect(width).toBeGreaterThan(height); // A4 Landscape
  });

  it("auto-switches to a 2-page A4 portrait PDF when items exceed landscape height", async () => {
    const bytes = await generateDeliveryNotePdf(makeSampleNote(8));
    expect(bytes.byteLength).toBeGreaterThan(1000);

    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(2);
    const page = parsed.getPage(0);
    const { width, height } = page.getSize();
    expect(height).toBeGreaterThan(width); // A4 Portrait
  });

  it("builds short, safe deliver-note filenames from school or partner names", () => {
    expect(
      buildDeliveryNoteFilename("Kandal High School", "SCH-20261221-0001"),
    ).toBe("deliver-note-Kandal-High-School.pdf");
    expect(
      buildDeliveryNoteFilename("TG Live / Partner #2", "PAR-20261221-0002"),
    ).toBe("deliver-note-TG-Live-Partner-2.pdf");
    expect(
      buildDeliveryNoteFilename("Kandal High School", "SCH-20261221-0001", true),
    ).toBe("cancellation-note-Kandal-High-School.pdf");
    expect(buildDeliveryNoteFilename("", "DEP-20261221-9999")).toBe(
      "deliver-note-DEP-20261221-9999.pdf",
    );
  });
});
