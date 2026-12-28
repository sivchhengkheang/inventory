import "dotenv/config";
import pg from "pg";
import { expect, test } from "@playwright/test";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function cleanupE2EData(prefix: string) {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) return;

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const unitRes = await client.query<{
      id: string;
      deploymentId: string | null;
    }>(
      `SELECT "id", "deploymentId" FROM "ComponentUnit" WHERE "serialNumber" LIKE $1`,
      [`%${prefix}%`],
    );
    const unitIds = unitRes.rows.map((r) => r.id);
    const deploymentIds = Array.from(
      new Set(
        unitRes.rows
          .map((r) => r.deploymentId)
          .filter((v): v is string => Boolean(v)),
      ),
    );

    if (unitIds.length > 0) {
      const ticketRes = await client.query<{ id: string }>(
        `SELECT "id" FROM "ServiceTicket" WHERE "componentUnitId" = ANY($1::text[])`,
        [unitIds],
      );
      const ticketIds = ticketRes.rows.map((r) => r.id);

      if (ticketIds.length > 0) {
        await client.query(
          `DELETE FROM "RepairPartUsage" WHERE "serviceTicketId" = ANY($1::text[])`,
          [ticketIds],
        );
        await client.query(
          `DELETE FROM "ReplacementRecord" WHERE "serviceTicketId" = ANY($1::text[])`,
          [ticketIds],
        );
        await client.query(
          `DELETE FROM "ServiceTicket" WHERE "id" = ANY($1::text[])`,
          [ticketIds],
        );
      }

      await client.query(
        `DELETE FROM "StockMovement" WHERE "componentUnitId" = ANY($1::text[])`,
        [unitIds],
      );
      await client.query(
        `DELETE FROM "ComponentUnit" WHERE "id" = ANY($1::text[])`,
        [unitIds],
      );
    }

    if (deploymentIds.length > 0) {
      await client.query(
        `DELETE FROM "DeploymentCustomSegment" WHERE "deploymentId" = ANY($1::text[])`,
        [deploymentIds],
      );
      await client.query(
        `DELETE FROM "Deployment" WHERE "id" = ANY($1::text[])`,
        [deploymentIds],
      );
    }

    await client.query(
      `DELETE FROM "AuditLog" WHERE "summary" LIKE $1`,
      [`%${prefix}%`],
    );
  } finally {
    await client.end();
  }
}

test.describe("Core Stock -> Deploy -> Service lifecycle", () => {
  const runId = Date.now().toString().slice(-6);
  const serialPrefix = `E2E-${runId}`;
  const serial = `${serialPrefix}-001`;

  test.afterAll(async () => {
    await cleanupE2EData(serialPrefix);
  });

  test("Stock In -> Partner Deployment & Sign-Off -> Service Receive -> Inspect -> Repair QC -> Return", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // 1. Stock In a uniquely prefixed Mini PC unit
    await page.goto("/inventory/stock-in", { waitUntil: "networkidle" });
    await page.getByTestId("stock-in-item-combobox").click();
    await page
      .locator('[role="dialog"], [data-base-ui-portal], body')
      .getByRole("button", { name: /Mini PC/i })
      .first()
      .click();

    await page.locator("#quick-serial-input").fill(serial);
    await page.locator("#quick-serial-input").press("Enter");
    const chipRemoveBtn = page
      .locator(`button[aria-label^="Remove "][aria-label*="${serial}"]`)
      .first();
    await expect(chipRemoveBtn).toBeVisible();
    const ariaLabel = await chipRemoveBtn.getAttribute("aria-label");
    const fullSerial = ariaLabel ? ariaLabel.replace(/^Remove /, "") : serial;

    await page.getByRole("button", { name: /Save & Close \(1\)/i }).click();
    await page.waitForURL(/\/inventory$/);

    // Verify unit exists in stock detail view
    await page.goto(`/inventory/units/${encodeURIComponent(fullSerial)}`);
    await expect(page.getByRole("heading", { name: fullSerial })).toBeVisible();

    // 2. Deploy via Unique Partner mode + confirm delivery sign-off with proof photo
    await page.goto("/deployments/new", { waitUntil: "networkidle" });
    const partnerBtn = page.getByRole("button", { name: "Partner", exact: true });
    await partnerBtn.click();
    await expect(partnerBtn).toHaveClass(/bg-slate-900/);
    await page.getByPlaceholder("Person or group name").fill(`E2E Partner ${runId}`);
    await page.getByRole("button", { name: "Next", exact: true }).click();

    await page.getByRole("button", { name: "Unique", exact: true }).click();
    await page.getByTestId("mini-pc-stock-picker").click();
    await page.getByPlaceholder("Search S/N or model...").fill(fullSerial);
    await page.getByRole("button", { name: new RegExp(fullSerial) }).first().click();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();

    await page.getByRole("button", { name: /Save Deployment/i }).click();
    await expect(page.getByText(/Saved · /)).toBeVisible();

    await page
      .getByPlaceholder(/Full name of partner representative/i)
      .fill("Sokha Partner");
    await page.getByPlaceholder("012 345 678").fill("012 999 888");
    await page.getByTestId("proof-photo-input").setInputFiles({
      name: "delivery-sign.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByRole("button", { name: /Confirm Delivery/i }).click();
    await expect(
      page.getByText(/Confirmed delivered & signed by Sokha Partner/i),
    ).toBeVisible();

    // 3. Receive into Service
    await page.goto("/service/new", { waitUntil: "networkidle" });
    const searchInput = page.getByPlaceholder("Search S/N or school...");
    await searchInput.click();
    await searchInput.fill(fullSerial);
    await page.getByRole("button", { name: new RegExp(fullSerial) }).first().click();

    await page.getByRole("combobox").filter({ hasText: /Select problem/i }).click();
    await page.getByRole("option").first().click();
    await page
      .getByPlaceholder(/Describe the problem/i)
      .fill(`E2E fault test for ${fullSerial}`);
    await page.getByTestId("service-intake-photo-input").setInputFiles({
      name: "intake.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByRole("button", { name: /Save & Move to Inspect/i }).click();
    await expect(page.getByRole("link", { name: /Go to Inspect/i })).toBeVisible();

    // 4. Inspect -> Notify -> Repair & Test -> Return to Office Stock
    await page.getByRole("link", { name: /Go to Inspect/i }).click();
    await expect(page.getByText(fullSerial).first()).toBeVisible();
    await page.getByRole("combobox").filter({ hasText: /Select what to do/i }).click();
    await page.getByRole("option", { name: /Repair It \(Warranty\)/i }).click();
    await page
      .getByPlaceholder(/Write what is broken/i)
      .fill("Checked SSD & power rail");
    await page.getByRole("button", { name: /Save & Move to Notify/i }).click();
    await expect(page.getByRole("link", { name: /Go to Notify/i })).toBeVisible();

    await page.getByRole("link", { name: /Go to Notify/i }).click();
    await page
      .getByPlaceholder(/Who did you talk to and what did they agree to/i)
      .fill("Approved warranty repair");
    await page.getByRole("button", { name: /Confirm & Move to Repair/i }).click();
    await expect(
      page.getByRole("link", { name: /Go to Repair & Test/i }),
    ).toBeVisible();

    await page.getByRole("link", { name: /Go to Repair & Test/i }).click();
    await page.getByRole("button", { name: /Fixed — Ready to Return/i }).click();
    await expect(page.getByRole("link", { name: /Go to Return/i })).toBeVisible();

    await page.getByRole("link", { name: /Go to Return/i }).click();
    await page
      .getByRole("button", { name: /Keep in Stock \(Refurbished\)/i })
      .click();
    await expect(page.getByRole("link", { name: /Go to Overview/i })).toBeVisible();
  });
});
