import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.join(
  "/home/chheng/.gemini/antigravity/brain/dd99cadb-9462-42f3-8f86-0a488923ff26/scratch",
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
    test.setTimeout(120_000);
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

    // 0. Mobile bottom navigation bar + tap targets + drawer trigger
    await page.goto("/", { waitUntil: "networkidle" });
    const bottomNav = page.getByRole("navigation", {
      name: "Mobile navigation",
    });
    await expect(bottomNav).toBeVisible();
    const bottomNavBox = await bottomNav.boundingBox();
    expect(bottomNavBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    const navButtons = bottomNav.locator("a, button");
    const navCount = await navButtons.count();
    expect(navCount).toBe(5);
    for (let i = 0; i < navCount; i++) {
      const btnBox = await navButtons.nth(i).boundingBox();
      expect(btnBox?.height ?? 0, `Bottom nav item ${i} tap height`).toBeGreaterThanOrEqual(44);
    }
    await bottomNav.getByRole("button", { name: /more/i }).click();
    await expect(page.getByRole("dialog", { name: "Navigation Menu" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-overview.png"),
      fullPage: false,
    });

    // 1. /product: dropdown tabs switch sections & mobile cards render instead of desktop table
    await page.goto("/product", { waitUntil: "networkidle" });
    const sectionDropdown = page.getByRole("combobox", {
      name: /Product section/i,
    });
    await expect(sectionDropdown).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /Filter items by category/i }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="mobile-card-list"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="table-container"]').first(),
    ).toBeHidden();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-product-items.png"),
      fullPage: false,
    });

    await sectionDropdown.click();
    await page.getByRole("option", { name: "Categories" }).click();
    await expect(
      page.getByRole("button", { name: /New Category/i }),
    ).toBeVisible();

    // 2. /inventory: dropdown filters + mobile cards render (desktop table hidden)
    await page.goto("/inventory", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("combobox", { name: /Filter by category/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: /Filter by status/i }),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="mobile-card-list"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="table-container"]').first(),
    ).toBeHidden();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "mobile-inventory.png"),
      fullPage: false,
    });

    await page.getByRole("button", { name: /^Select$/i }).first().click();
    await expect(
      page.getByRole("button", { name: /Select All/i }).first(),
    ).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/i }).first().click();

    // 3. /purchasing: status dropdown + New Order bottom-sheet modal + >=16px inputs
    await page.goto("/purchasing", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("combobox", { name: /Filter purchase orders/i }),
    ).toBeVisible();
    await page.getByRole("button", { name: /New Order/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box?.width ?? 999).toBeLessThanOrEqual(375);
    expect(
      (box?.y ?? 0) + (box?.height ?? 0),
      "Bottom-sheet dialog docks to bottom of viewport",
    ).toBeGreaterThanOrEqual(800);
    const smallInputs = await dialog.evaluate((el) => {
      const nodes = Array.from(
        el.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select'),
      );
      return nodes
        .map((n) => ({
          tag: n.tagName,
          fontSize: parseFloat(window.getComputedStyle(n).fontSize),
        }))
        .filter((item) => item.fontSize < 16);
    });
    expect(smallInputs, "Mobile inputs must be >= 16px to prevent iOS zoom").toEqual([]);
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
    await expect(
      page.getByRole("navigation", { name: "Mobile navigation" }),
    ).toBeHidden();
    await expect(page.getByRole("tab", { name: "Items" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Categories" })).toBeVisible();
    await expect(page.locator("table").first()).toBeVisible();
    await expect(
      page.locator('[data-slot="mobile-card-list"]').first(),
    ).toBeHidden();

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
    const firstUnitLink = page.locator('table a[href^="/inventory/units/"]').first();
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
