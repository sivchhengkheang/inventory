import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  buildTelegramEventReplyMarkup,
  formatTelegramEventMessage,
  isLiveTelegramEventsEnabled,
  notifyAuditEvent,
  notifyTelegramEvent,
} from "@/lib/telegram-events";

describe("telegram live activity cards", () => {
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

  it("formats structured mobile card with header code, key-value lines, and timestamp footer", () => {
    const msg = formatTelegramEventMessage(
      {
        category: "Deployments",
        action: "Created",
        code: "KMP2026_0001",
        summary: "Sent KMP2026_0001",
        fields: [
          { label: "To", value: "Lab 1 <Main>" },
          { label: "Items", value: "KOOMPI Mini PC ×10" },
          { label: "Total", value: "$4500.00" },
        ],
        details: [null, "Contact: Kandal & Takeo"],
        actor: { name: "Chheng", role: "ADMIN" },
        path: "/deployments",
      },
      {
        now: new Date("2026-12-21T08:00:00.000Z"),
      },
    );

    expect(msg).toContain("🚚  <b>Deploy Out</b> · <code>KMP2026_0001</code>");
    expect(msg).toContain("<b>To:</b> Lab 1 &lt;Main&gt;");
    expect(msg).toContain("<b>Items:</b> KOOMPI Mini PC ×10");
    expect(msg).toContain("<b>Total:</b> $4500.00");
    expect(msg).toContain("<b>Phone:</b> Kandal &amp; Takeo");
    expect(msg).not.toContain("Running Low on Stock");
    expect(msg).toContain("👤 Chheng · Dec 21, 15:00");
  });

  it("builds inline button with inventory.public.koompi.cloud (and normalizes legacy host)", () => {
    expect(
      buildTelegramEventReplyMarkup(
        { category: "Deployments", path: "/deployments" },
        "https://inventory.public.koompi.cloud/",
      ),
    ).toEqual({
      inline_keyboard: [
        [
          {
            text: "View Deployments ↗",
            url: "https://inventory.public.koompi.cloud/deployments",
          },
        ],
      ],
    });

    expect(
      buildTelegramEventReplyMarkup(
        { category: "Deployments", path: "/deployments" },
        "https://inventory.koompi.cloud/",
      ),
    ).toEqual({
      inline_keyboard: [
        [
          {
            text: "View Deployments ↗",
            url: "https://inventory.public.koompi.cloud/deployments",
          },
        ],
      ],
    });

    expect(
      buildTelegramEventReplyMarkup(
        { category: "Deployments", path: "/deployments" },
        "http://localhost:3000",
      ),
    ).toBeUndefined();
  });

  it("dispatches live cards with inline button and skips low-stock digest queries", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";
    process.env.APP_URL = "https://inventory.public.koompi.cloud";

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    notifyTelegramEvent({
      category: "Inventory",
      action: "Units Deleted",
      summary: "Removed 1 unit(s) from stock",
      actor: { name: "Chheng", role: "ADMIN" },
      path: "/inventory",
      includeLowStockCheck: true,
    });

    expect(pendingAfterCallbacks).toHaveLength(1);
    await pendingAfterCallbacks[0]();

    expect(mockPrisma.itemCatalog.findMany).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as {
      chat_id: string;
      text: string;
      parse_mode?: string;
      reply_markup?: { inline_keyboard: Array<Array<{ text: string; url: string }>> };
    };
    expect(body.chat_id).toBe("-10012345");
    expect(body.parse_mode).toBe("HTML");
    expect(body.text).toContain("🗑️  <b>Items Removed</b>");
    expect(body.text).toContain("Removed 1 item from stock");
    expect(body.text).not.toContain("Running Low on Stock");
    expect(body.reply_markup?.inline_keyboard[0][0]).toEqual({
      text: "View Stock ↗",
      url: "https://inventory.public.koompi.cloud/inventory",
    });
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

  it("humanizes service and audit summaries into clean header-code cards", () => {
    const inspectMsg = formatTelegramEventMessage(
      {
        category: "Service",
        action: "Inspected",
        summary: "Inspected FIX2026_0001: FIX (Non-warranty)",
        details: ["Checked power & SSD"],
        actor: { name: "Dara", role: "TECHNICIAN" },
      },
      { now: new Date("2026-12-23T07:20:00.000Z") },
    );
    expect(inspectMsg).toContain("🔍  <b>Item Checked</b> · <code>FIX2026_0001</code>");
    expect(inspectMsg).toContain("Will fix (Out of Warranty)");
    expect(inspectMsg).toContain("Checked power &amp; SSD");
    expect(inspectMsg).toContain("👤 Dara · Dec 23, 14:20");

    const signedMsg = formatTelegramEventMessage(
      {
        category: "Deployments",
        action: "Delivery Signed",
        code: "KMP2026_0001",
        summary: "Confirmed delivery & signed KMP2026_0001 by Teacher TG",
        fields: [
          { label: "Signed by", value: "Teacher TG" },
          { label: "Phone", value: "012 888 777" },
        ],
        actor: { name: "Chheng", role: "ADMIN" },
      },
      { now: new Date("2026-12-23T07:20:00.000Z") },
    );
    expect(signedMsg).toContain("✍️  <b>Delivery Signed</b> · <code>KMP2026_0001</code>");
    expect(signedMsg).toContain("<b>Signed by:</b> Teacher TG");
    expect(signedMsg).toContain("<b>Phone:</b> 012 888 777");
  });

  it("sends PDF attachment via sendDocument with enriched card caption and inline button", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "123:bot_secret";
    process.env.TELEGRAM_CHAT_ID = "-10012345";
    process.env.APP_URL = "https://inventory.public.koompi.cloud";

    mockPrisma.auditLog.findFirst.mockResolvedValueOnce({
      summary: "Sent 5 item(s) (KMP2026_0002) to Computer Lab 1",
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
      code: "KMP2026_0002",
      fallbackSummary: "Sent deployment",
      actor: { name: "Chheng", role: "ADMIN" },
      path: "/deployments",
      enrich: async () => ({
        code: "KMP2026_0002",
        fields: [
          { label: "To", value: "Kandal High School" },
          { label: "Items", value: "KOOMPI Mini PC ×5" },
        ],
        pdf: {
          filename: "deliver-note-Kandal-High-School.pdf",
          bytes: new Uint8Array([37, 80, 68, 70]),
        },
      }),
    });

    expect(pendingAfterCallbacks).toHaveLength(1);
    await pendingAfterCallbacks[0]();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/sendDocument");
    const form = fetchMock.mock.calls[0][1]?.body as FormData;
    const caption = String(form.get("caption"));
    expect(caption).toContain("🚚  <b>Deploy Out</b> · <code>KMP2026_0002</code>");
    expect(caption).toContain("<b>To:</b> Kandal High School");
    expect(caption).toContain("<b>Items:</b> KOOMPI Mini PC ×5");
    expect(String(form.get("reply_markup"))).toContain("View Deployments ↗");
    const uploaded = form.get("document") as File | null;
    expect(uploaded?.name).toBe("deliver-note-Kandal-High-School.pdf");
  });
});
