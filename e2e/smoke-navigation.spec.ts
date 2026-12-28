import { expect, test } from "@playwright/test";

const DASHBOARD_ROUTES: Array<{ path: string; heading: RegExp }> = [
  { path: "/", heading: /Overview/i },
  { path: "/purchasing", heading: /Purchasing/i },
  { path: "/inventory", heading: /Stock Lists/i },
  { path: "/inventory/stock-in", heading: /Stock In/i },
  { path: "/schools", heading: /Schools/i },
  { path: "/funders", heading: /Funders/i },
  { path: "/deployments", heading: /Deployments/i },
  { path: "/deployments/new", heading: /New Deployment/i },
  { path: "/service", heading: /Service/i },
  { path: "/service/new", heading: /Receive/i },
  { path: "/service/inspect", heading: /Inspect/i },
  { path: "/service/notify", heading: /Notify/i },
  { path: "/service/repair", heading: /Repair/i },
  { path: "/service/return", heading: /Return/i },
  { path: "/reports", heading: /Reports/i },
  { path: "/product", heading: /Product/i },
  { path: "/locations", heading: /Locations/i },
  { path: "/team", heading: /Staff & Roles/i },
  { path: "/audit-log", heading: /Audit Log/i },
  { path: "/settings/appearance", heading: /Theme Style/i },
];

test.describe("Smoke navigation & API checks", () => {
  test("health, alerts digest, and CSV exports respond cleanly", async ({
    request,
  }) => {
    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      database: string;
    };
    expect(healthJson.ok).toBe(true);
    expect(healthJson.database).toBe("connected");

    const digestRes = await request.get("/api/alerts/digest");
    expect(digestRes.status()).toBe(200);
    const digestJson = (await digestRes.json()) as {
      ok: boolean;
      message: string;
      config: { telegramConfigured: boolean };
    };
    expect(digestJson.ok).toBe(true);
    expect(typeof digestJson.message).toBe("string");

    for (const [type, expectedHeader] of [
      ["stock", "No.,Name,Model,Category,Mode,UOM,Unit Price,Total Value,Location,School,Quantity"],
      ["units", "No.,Serial,Item,Category,Model"],
      ["labs", "School,Lab,Station,Status,Funder,Serials"],
      ["allocations", "No.,Batch #,Date,Type"],
      ["service", "No.,Ticket #,Status,Stage"],
      ["movements", "Time,Type,Product,Serial"],
      ["audit", "Time,User,Role,Entity,Entity ID,Action,Summary"],
      ["suppliers", "No.,Supplier,Contact Person,Phone,Email,Warranty / RMA"],
    ] as const) {
      const exportRes = await request.get(`/api/export?type=${type}`);
      expect(exportRes.status(), `export ${type} status`).toBe(200);
      expect(exportRes.headers()["content-type"]).toContain("text/csv");
      const csvText = await exportRes.text();
      expect(csvText.replace(/^\uFEFF/, "").split("\n")[0]).toContain(expectedHeader);
    }
  });

  test("primary dashboard pages load without server errors or uncaught exceptions", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => {
      pageErrors.push(`${page.url()}: ${err.message}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    for (const route of DASHBOARD_ROUTES) {
      const res = await page.goto(route.path, { waitUntil: "domcontentloaded" });
      expect(res?.status(), `status on ${route.path}`).toBeLessThan(400);
      await expect(
        page.getByRole("heading", { name: route.heading }).first(),
      ).toBeVisible();
    }

    await expect(page.getByText("Proactive Alerts").first()).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
