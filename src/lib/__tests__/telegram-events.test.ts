import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrackingMode } from "@/generated/prisma/client";

const mockPrisma = vi.hoisted(() => ({
  auditLog: { findFirst: vi.fn() },
  itemCatalog: { findMany: vi.fn() },
  deployment: { findMany: vi.fn() },
  serviceTicket: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
  isDatabaseConfigured: () => true,
  prisma: mockPrisma,
}));

const pendingAfterCallbacks: Array<() => Promise<void> | void> = [];
vi.mock("next/server", () => ({
  after: (cb: () => Promise<void> | void) => {
    pendingAfterCallbacks.push(cb);
  },
}));

import {
  formatTelegramEventMessage,
  isLiveTelegramEventsEnabled,
  notifyAuditEvent,
  notifyTelegramEvent,
} from "@/lib/telegram-events";

describe("telegram live activity events", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    pendingAfterCallbacks.length = 0;
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("checks Telegram live event toggle safely", () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.TELEGRAM_LIVE_EVENTS;
    expect(isLiveTelegramEventsEnabled()).toBe(false);

    process.env.TELEGRAM_BOT_TOKEN = "123:abc";
    process.env.TELEGRAM_CHAT_ID = "-100999";
    expect(isLiveTelegramEventsEnabled()).toBe(true);

    process.env.TELEGRAM_LIVE_EVENTS = "false";
    expect(isLiveTelegramEventsEnabled()).toBe(false);
  });

  it("formats activity message with friendly wording, visual badge, spacing, and clean links", () => {
    const msg = formatTelegramEventMessage(
      {
        category: "Deployments",
        action: "Created",
        summary: "Allocated PAR-20261221-YMQI (PARTNER) to Lab 1 <Main>",
        details: ["Total: $4500.00", null, "Contact: Kandal & Takeo"],
        actor: { name: "Chheng", role: "ADMIN" },
        path: "/deployments",
      },
      {
        appUrl: "https://inventory.koompi.cloud/",
        now: new Date("2026-12-21T08:00:00.000Z"),
        lowStockItems: [
          {
            sku: "KMP-MINI-V2",
            name: "KOOMPI Mini PC",
            hqQuantity: 2,
            minStockLevel: 5,
          },
        ],
      },
    );

    expect(msg).toContain("🚚  <b>Sent Items Out</b>");
    expect(msg).toContain(
      "Sent <code>PAR-20261221-YMQI</code> to Lab 1 &lt;Main&gt;",
    );
    expect(msg).toContain("• Total: $4500.00");
    expect(msg).toContain("• Phone: Kandal &amp; Takeo");
    expect(msg).toContain("⚠️  <b>Running Low on Stock</b>");
    expect(msg).toContain("• KOOMPI Mini PC — only <b>2</b> left");
    expect(msg).toContain(
      '👤 Chheng  ·  <a href="https://inventory.koompi.cloud/deployments">View Deployments ↗</a>',
    );
  });

  it("dispatches non-blocking notifications after response and appends low stock when requested", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";
    process.env.APP_URL = "https://inventory.koompi.cloud";

    mockPrisma.itemCatalog.findMany.mockResolvedValueOnce([
      {
        id: "item_1",
        sku: "KMP-ROUTER",
        name: "Wifi Router",
        trackingMode: TrackingMode.SERIALIZED,
        minStockLevel: 5,
        balances: [],
        components: [{ id: "u1" }],
      },
    ]);
    mockPrisma.deployment.findMany.mockResolvedValueOnce([]);
    mockPrisma.serviceTicket.findMany.mockResolvedValueOnce([]);

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    notifyTelegramEvent({
      category: "Inventory",
      action: "Units Deleted",
      summary: "Deleted 1 unit(s) from stock",
      actor: { name: "Chheng", role: "ADMIN" },
      path: "/inventory",
      includeLowStockCheck: true,
    });

    expect(pendingAfterCallbacks).toHaveLength(1);
    await pendingAfterCallbacks[0]();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      chat_id: string;
      text: string;
      parse_mode?: string;
    };
    expect(body.chat_id).toBe("-10012345");
    expect(body.parse_mode).toBe("HTML");
    expect(body.text).toContain("🗑️  <b>Removed Items</b>");
    expect(body.text).toContain("Deleted 1 item from stock");
    expect(body.text).toContain("• Wifi Router — only <b>1</b> left");
  });

  it("enriches audit-backed events from AuditLog and swallows Telegram errors", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";

    mockPrisma.auditLog.findFirst.mockResolvedValueOnce({
      summary: "Passed QC on SRV-2026-0005: SSD replaced and booted",
      reason: "Hardware fault fixed",
    });

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: false, description: "Telegram unavailable" }),
        { status: 503 },
      ),
    ) as typeof fetch;

    notifyAuditEvent({
      category: "Service",
      action: "QC Passed",
      entityType: "ServiceTicket",
      entityId: "t_5",
      fallbackSummary: "QC passed",
      actor: { name: "Tech Dara", role: "TECHNICIAN" },
      path: "/service/t_5",
    });

    expect(pendingAfterCallbacks).toHaveLength(1);
    await expect(pendingAfterCallbacks[0]()).resolves.toBeUndefined();
    expect(errSpy).toHaveBeenCalledWith(
      "Telegram event notification failed:",
      "Telegram unavailable",
    );
  });

  it("humanizes service and audit messages into plain friendly wording", () => {
    const inspectMsg = formatTelegramEventMessage({
      category: "Service",
      action: "Inspected",
      summary: "Inspected SRV-261221-BX9F: FIX (Non-warranty)",
      details: ["Checked power & SSD"],
      actor: { name: "Dara", role: "TECHNICIAN" },
      path: "/service/t_1",
    });
    expect(inspectMsg).toContain("🔍  <b>Item Checked</b>");
    expect(inspectMsg).toContain(
      "Checked <code>SRV-261221-BX9F</code> — Will fix (Out of Warranty)",
    );

    const partMsg = formatTelegramEventMessage({
      category: "Service",
      action: "Spare Part Used",
      summary: "Consumed 1x SSD 256GB on SRV-261221-BX9F",
      actor: { name: "Dara", role: "TECHNICIAN" },
    });
    expect(partMsg).toContain("⚙️  <b>Spare Part Used</b>");
    expect(partMsg).toContain("Used 1x SSD 256GB for <code>SRV-261221-BX9F</code>");

    const kmpDepMsg = formatTelegramEventMessage({
      category: "Deployments",
      action: "Created",
      summary: "Sent 3 item(s) (KMP2026_0001) to Computer Lab 1",
      actor: { name: "Chheng", role: "ADMIN" },
    });
    expect(kmpDepMsg).toContain(
      "Sent 3 items (<code>KMP2026_0001</code>) to Computer Lab 1",
    );

    const signedMsg = formatTelegramEventMessage({
      category: "Deployments",
      action: "Delivery Signed",
      summary: "Confirmed delivery & signed PAR-20261221-YMQI by Teacher TG",
      details: ["Contact: 012 888 777"],
      actor: { name: "Chheng", role: "ADMIN" },
    });
    expect(signedMsg).toContain("✍️  <b>Delivery Signed</b>");
    expect(signedMsg).toContain(
      "Teacher TG signed for <code>PAR-20261221-YMQI</code>",
    );
    expect(signedMsg).toContain("• Phone: 012 888 777");
  });

  it("sends PDF attachment via sendDocument with caption when pdfAttachment is provided", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";

    mockPrisma.auditLog.findFirst.mockResolvedValueOnce({
      summary: "Sent 5 item(s) (SCH-20261221-TEST) to Kandal Lab",
      reason: null,
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    notifyAuditEvent({
      category: "Deployments",
      action: "Created",
      entityType: "Deployment",
      entityId: "dep_test_pdf",
      fallbackSummary: "Sent deployment",
      actor: { name: "Chheng", role: "ADMIN" },
      path: "/deployments",
      pdfAttachment: {
        generate: async () => ({
          filename: "deliver-note-Kandal-High-School.pdf",
          bytes: new Uint8Array([37, 80, 68, 70]),
        }),
      },
    });

    expect(pendingAfterCallbacks).toHaveLength(1);
    await pendingAfterCallbacks[0]();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/sendDocument");
    const form = fetchMock.mock.calls[0][1]?.body as FormData;
    expect(String(form.get("caption"))).toContain("🚚  <b>Sent Items Out</b>");
    expect(String(form.get("caption"))).toContain("Sent 5 items");
    const uploaded = form.get("document") as File | null;
    expect(uploaded?.name).toBe("deliver-note-Kandal-High-School.pdf");
  });
});
