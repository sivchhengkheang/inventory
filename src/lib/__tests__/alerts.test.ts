import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ComponentStatus,
  TrackingMode,
} from "@/generated/prisma/client";

const mockPrisma = vi.hoisted(() => ({
  itemCatalog: { findMany: vi.fn() },
  deployment: { findMany: vi.fn() },
  serviceTicket: { findMany: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
  isDatabaseConfigured: () => true,
  prisma: mockPrisma,
}));

import {
  buildOperationsAlertDigest,
  digestHasAlerts,
  dispatchOperationsAlerts,
  formatAlertDigestMessage,
  formatTelegramDigestMessage,
  getAlertConfigurationStatus,
  sendTelegramAlertMessage,
  sendTelegramDocument,
  sendWebhookAlertMessage,
  type OperationsAlertDigest,
} from "@/lib/alerts";

describe("proactive alerts", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("detects alert channel configuration and parses day thresholds safely", () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.ALERT_WEBHOOK_URL;
    delete process.env.ALERTS_CRON_SECRET;
    delete process.env.ALERT_UNCONFIRMED_DAYS;
    delete process.env.ALERT_OVERDUE_TICKET_DAYS;

    expect(getAlertConfigurationStatus()).toEqual({
      telegramConfigured: false,
      webhookConfigured: false,
      cronSecretConfigured: false,
      unconfirmedDays: 3,
      overdueTicketDays: 7,
    });

    process.env.TELEGRAM_BOT_TOKEN = "123456:ABC";
    process.env.TELEGRAM_CHAT_ID = "-100999888";
    process.env.ALERT_WEBHOOK_URL = "https://hooks.example.com/alert";
    process.env.ALERTS_CRON_SECRET = "cron_secret_123";
    process.env.ALERT_UNCONFIRMED_DAYS = "5";
    process.env.ALERT_OVERDUE_TICKET_DAYS = "invalid";

    expect(getAlertConfigurationStatus()).toEqual({
      telegramConfigured: true,
      webhookConfigured: true,
      cronSecretConfigured: true,
      unconfirmedDays: 5,
      overdueTicketDays: 7,
    });
  });

  it("formats clear vs active alert digests cleanly", () => {
    const emptyDigest: OperationsAlertDigest = {
      generatedAt: "2026-12-21T03:00:00.000Z",
      unconfirmedDaysThreshold: 3,
      overdueTicketDaysThreshold: 7,
      lowStock: [],
      unconfirmedDeliveries: [],
      overdueTickets: [],
    };
    expect(digestHasAlerts(emptyDigest)).toBe(false);
    expect(
      formatAlertDigestMessage(emptyDigest, "https://inventory.koompi.cloud/"),
    ).toContain("All clear:");

    const activeDigest: OperationsAlertDigest = {
      ...emptyDigest,
      lowStock: [
        {
          id: "item_1",
          sku: "KMP-MINI-V2",
          name: "KOOMPI Mini PC",
          hqQuantity: 2,
          minStockLevel: 5,
        },
      ],
      unconfirmedDeliveries: [
        {
          id: "dep_1",
          deploymentNo: "DEP-2026-0007",
          recipient: "Kandal High School",
          handoverDate: "2026-12-15",
          daysPending: 6,
        },
      ],
      overdueTickets: [
        {
          id: "t_1",
          ticketNo: "SRV-2026-0003",
          serialNumber: "KMPMINI26000011",
          holder: "Kandal High School",
          status: "IN_REPAIR",
          collectedAt: "2026-12-10",
          daysOpen: 11,
        },
      ],
    };

    expect(digestHasAlerts(activeDigest)).toBe(true);
    const formatted = formatAlertDigestMessage(
      activeDigest,
      "https://inventory.koompi.cloud",
    );
    expect(formatted).toContain("Low Stock (1):");
    expect(formatted).toContain(
      "KOOMPI Mini PC (KMP-MINI-V2): 2 in stock (min 5)",
    );
    expect(formatted).toContain("Unconfirmed Deliveries >= 3d (1):");
    expect(formatted).toContain(
      "DEP-2026-0007 · Kandal High School (6d since 2026-12-15)",
    );
    expect(formatted).toContain("Open Service Tickets >= 7d (1):");
    expect(formatted).toContain("SRV-2026-0003 (KMPMINI26000011)");
    expect(formatted).toContain("Open dashboard: https://inventory.koompi.cloud");

    const tgFriendly = formatTelegramDigestMessage(
      activeDigest,
      "https://inventory.koompi.cloud",
    );
    expect(tgFriendly).toContain("🔔  <b>Daily Stock Check</b>");
    expect(tgFriendly).toContain("⚠️  <b>Running Low on Stock</b>");
    expect(tgFriendly).toContain("• KOOMPI Mini PC — only <b>2</b> left");
    expect(tgFriendly).toContain("🚚  <b>Waiting for Delivery Sign-Off</b>");
    expect(tgFriendly).toContain(
      "• <code>DEP-2026-0007</code> · Kandal High School (6 days)",
    );
    expect(tgFriendly).toContain("🛠️  <b>Repairs Open a Long Time</b>");
    expect(tgFriendly).toContain(
      "• <code>SRV-2026-0003</code> · Kandal High School (11 days open)",
    );
    expect(tgFriendly).toContain(
      '<a href="https://inventory.koompi.cloud">Open Dashboard ↗</a>',
    );
  });

  it("builds digest from serialized/bulk low stock, unconfirmed deliveries, and overdue tickets", async () => {
    const now = new Date("2026-12-21T12:00:00.000Z");

    mockPrisma.itemCatalog.findMany.mockResolvedValueOnce([
      {
        id: "item_mini",
        sku: "KMP-MINI-V2",
        name: "KOOMPI Mini PC",
        trackingMode: TrackingMode.SERIALIZED,
        minStockLevel: 5,
        balances: [],
        components: [{ id: "u1" }, { id: "u2" }],
      },
      {
        id: "item_pad",
        sku: "KMP-MPAD-XL",
        name: "Mouse Pad",
        trackingMode: TrackingMode.BULK,
        minStockLevel: 10,
        balances: [{ quantity: 15 }],
        components: [],
      },
    ]);
    mockPrisma.deployment.findMany.mockResolvedValueOnce([
      {
        id: "dep_1",
        deploymentNo: "DEP-2026-0009",
        handoverDate: new Date("2026-12-16T00:00:00.000Z"),
        recipientName: null,
        school: { name: "Takeo Secondary School" },
        funder: null,
      },
    ]);
    mockPrisma.serviceTicket.findMany.mockResolvedValueOnce([
      {
        id: "t_9",
        ticketNo: "SRV-2026-0009",
        status: ComponentStatus.IN_REPAIR,
        collectedAt: new Date("2026-12-10T00:00:00.000Z"),
        recipientName: null,
        school: { name: "Takeo Secondary School" },
        originLocation: null,
        componentUnit: { serialNumber: "KMPMINI26000019" },
      },
    ]);

    const digest = await buildOperationsAlertDigest({
      now,
      unconfirmedDays: 3,
      overdueTicketDays: 7,
    });

    expect(digest.lowStock).toEqual([
      {
        id: "item_mini",
        sku: "KMP-MINI-V2",
        name: "KOOMPI Mini PC",
        hqQuantity: 2,
        minStockLevel: 5,
      },
    ]);
    expect(digest.unconfirmedDeliveries).toEqual([
      {
        id: "dep_1",
        deploymentNo: "DEP-2026-0009",
        recipient: "Takeo Secondary School",
        handoverDate: "2026-12-16",
        daysPending: 5,
      },
    ]);
    expect(digest.overdueTickets).toEqual([
      {
        id: "t_9",
        ticketNo: "SRV-2026-0009",
        serialNumber: "KMPMINI26000019",
        holder: "Takeo Secondary School",
        status: "IN_REPAIR",
        collectedAt: "2026-12-10",
        daysOpen: 11,
      },
    ]);
  });

  it("sends Telegram and webhook alerts with expected payloads", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    globalThis.fetch = fetchMock as typeof fetch;

    await sendTelegramAlertMessage("Test KOOMPI Alert", {
      botToken: "123:bot_secret",
      chatId: "-10012345",
    });

    const [tgUrl, tgInit] = fetchMock.mock.calls[0];
    expect(tgUrl).toBe(
      "https://api.telegram.org/bot123%3Abot_secret/sendMessage",
    );
    expect(JSON.parse(String(tgInit?.body))).toEqual({
      chat_id: "-10012345",
      text: "Test KOOMPI Alert",
      disable_web_page_preview: true,
    });

    const sampleDigest: OperationsAlertDigest = {
      generatedAt: "2026-12-21T03:00:00.000Z",
      unconfirmedDaysThreshold: 3,
      overdueTicketDaysThreshold: 7,
      lowStock: [],
      unconfirmedDeliveries: [],
      overdueTickets: [],
    };
    await sendWebhookAlertMessage(
      { text: "Webhook body", digest: sampleDigest },
      "https://hooks.example.com/notify",
    );

    const [whUrl, whInit] = fetchMock.mock.calls[1];
    expect(whUrl).toBe("https://hooks.example.com/notify");
    expect(JSON.parse(String(whInit?.body))).toMatchObject({
      text: "Webhook body",
      counts: { lowStock: 0, unconfirmedDeliveries: 0, overdueTickets: 0 },
    });
  });

  it("skips dispatching when channels are unconfigured and dispatches when active", async () => {
    mockPrisma.itemCatalog.findMany.mockResolvedValue([]);
    mockPrisma.deployment.findMany.mockResolvedValue([]);
    mockPrisma.serviceTicket.findMany.mockResolvedValue([]);

    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.ALERT_WEBHOOK_URL;

    const unconfigured = await dispatchOperationsAlerts();
    expect(unconfigured.sentChannels).toEqual([]);
    expect(unconfigured.skippedReason).toContain("No alert channel configured");

    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";
    mockPrisma.itemCatalog.findMany.mockResolvedValueOnce([
      {
        id: "item_mini",
        sku: "KMP-MINI-V2",
        name: "KOOMPI Mini PC",
        trackingMode: TrackingMode.SERIALIZED,
        minStockLevel: 5,
        balances: [],
        components: [],
      },
    ]);

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const dispatched = await dispatchOperationsAlerts();
    expect(dispatched.hasAlerts).toBe(true);
    expect(dispatched.sentChannels).toEqual(["telegram"]);
    expect(dispatched.skippedReason).toBeNull();
  });

  it("surfaces Telegram API error descriptions cleanly", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: false,
          description: "Bad Request: chat not found",
        }),
        { status: 400 },
      ),
    ) as typeof fetch;

    await expect(
      sendTelegramAlertMessage("Hello", {
        botToken: "123:abc",
        chatId: "999",
      }),
    ).rejects.toThrow("Bad Request: chat not found");
  });

  it("sends Telegram PDF documents via multipart sendDocument", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    await sendTelegramDocument(
      {
        document: new Uint8Array([37, 80, 68, 70]),
        filename: "Delivery-Note-DEP-1.pdf",
        caption: "🚚 <b>Sent Items Out</b>",
        parseMode: "HTML",
      },
      { botToken: "123:abc", chatId: "-100123" },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123%3Aabc/sendDocument");
    expect(init?.body).toBeInstanceOf(FormData);
    const form = init?.body as FormData;
    expect(form.get("chat_id")).toBe("-100123");
    expect(form.get("caption")).toBe("🚚 <b>Sent Items Out</b>");
    expect(form.get("parse_mode")).toBe("HTML");
    expect(form.get("document")).toBeTruthy();
  });
});
