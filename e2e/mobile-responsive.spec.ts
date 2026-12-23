import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.join(
  "/home/chheng/.gemini/antigravity/brain/206dde53-c6d2-4bdb-b366-45018f4cc22c/scratch",
  "mobile-verify",
);

const MOBILE_ROUTES = [
  "/",
  "/product",
  "/inventory",
  "/inventory/stock-in",
  "/purchasing",
  "/deployments",
  "/service",
  "/schools",
  "/funders",
  "/locations",
  "/team",
  "/audit-log",
  "/reports",
  "/settings/appearance",
];

test.describe("Mobile & desktop responsive layout", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  });

  test("mobile 375x812: zero horizontal overflow, dropdown tabs, mobile cards & dialogs", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on("pageerror", (err) => {
      pageErrors.push(`${page.url()}: ${err.message}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("favicon")) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 375, height: 812 });

    for (const route of MOBILE_ROUTES) {
      const res = await page.goto(route, { waitUntil: "networkidle" });
      expect(res?.status(), `HTTP status on ${route}`).toBeLessThan(400);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on mobile ${route}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`,
      ).toBeLessThanOrEqual(overflow.innerWidth);
    }

    // 1. /product: dropdown tabs switch sections & unwrapped table scrolls horizontally
    await page.goto("/product", { waitUntil: "networkidle" });
    const sectionDropdown = page.getByRole("combobox", {
      name: /Product section/i,
    });
    await expect(sectionDropdown).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /Filter items by category/i }),
    ).toBeVisible();
    const productTable = page.locator('[data-slot="table-container"]').first();
    await expect(productTable).toBeVisible();
    const productTableOverflow = await productTable.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(productTableOverflow.scrollWidth).toBeGreaterThan(
      productTableOverflow.clientWidth,
    );
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-product-items.png"),
      fullPage: false,
    });

    await sectionDropdown.click();
    await page.getByRole("option", { name: "Categories" }).click();
    await expect(
      page.getByRole("button", { name: /New Category/i }),
    ).toBeVisible();

    // 2. /inventory: dropdown filters + Select mode on horizontal table
    await page.goto("/inventory", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("combobox", { name: /Filter by category/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /Filter by status/i }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="table-container"]').first(),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-inventory.png"),
      fullPage: false,
    });

    await page.getByRole("button", { name: /^Select$/i }).first().click();
    await expect(
      page.getByRole("button", { name: /Select All/i }).first(),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/i }).first().click();

    // 3. /purchasing: status dropdown + New Order modal fits cleanly on 375px
    await page.goto("/purchasing", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("combobox", { name: /Filter purchase orders/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /New Order/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box?.width ?? 999).toBeLessThanOrEqual(375);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-purchasing-modal.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");

    // 4. /audit-log & /team & /schools mobile screenshots
    await page.goto("/team", { waitUntil: "networkidle" });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-team.png"),
      fullPage: false,
    });

    await page.goto("/audit-log", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("combobox", { name: /Filter movements by type/i }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-audit-log.png"),
      fullPage: false,
    });

    expect(pageErrors).toEqual([]);
    expect(failedResponses).toEqual([]);
  });

  test("desktop 1440x900: full pill tabs & tables remain intact", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto("/product", { waitUntil: "networkidle" });
    await expect(page.getByRole("tab", { name: "Items" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Categories" })).toBeVisible();
    await expect(page.locator("table").first()).toBeVisible();

    await page.goto("/inventory", { waitUntil: "networkidle" });
    await expect(page.locator("table").first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "desktop-inventory.png"),
      fullPage: false,
    });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/inventory/stock-in", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("main").getByRole("heading", { name: "Stock In" }),
    ).toBeVisible();
    await expect(page.getByText("Stock Summary")).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "desktop-stock-in.png"),
      fullPage: false,
    });

    await page.goto("/schools", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("main").getByRole("heading", { name: /Schools/i }),
    ).toBeVisible();
    await page.goto("/schools", { waitUntil: "networkidle" });
    const schoolWithItemsRow = page
      .locator("tbody tr")
      .filter({ hasNotText: "No Items" })
      .first();
    if ((await schoolWithItemsRow.count()) > 0) {
      await schoolWithItemsRow.getByRole("link", { name: /^View$/i }).click();
      await page.waitForLoadState("networkidle");
      await expect(page.getByText("Lab Rooms")).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Back/i })).toBeVisible();
      await expect(
        page.getByRole("columnheader", { name: "Item / Model" }),
      ).toBeVisible();
      await expect(
        page.getByRole("columnheader", { name: "Action" }),
      ).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "desktop-school-detail.png"),
        fullPage: false,
      });
    }

    await page.goto("/deployments", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("columnheader", { name: "Warranty" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Status" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Proof" }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "desktop-deployments.png"),
      fullPage: false,
    });

    await page.goto("/audit-log", { waitUntil: "networkidle" });
    const firstUnitLink = page.locator('a[href^="/inventory/units/"]').first();
    await expect(firstUnitLink).toBeVisible();
    await firstUnitLink.click();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("History", { exact: true })).toBeVisible();
    await expect(page.getByText("OS / Ports")).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "desktop-unit-detail.png"),
      fullPage: false,
    });

    await page.goto("/deployments/new", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("main").getByRole("heading", { name: "New Deployment" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Back/i })).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "desktop-new-deployment.png"),
      fullPage: false,
    });
  });
});
