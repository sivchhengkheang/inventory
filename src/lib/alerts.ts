import {
  ComponentStatus,
  LocationType,
  TicketStatus,
  TrackingMode,
} from "@/generated/prisma/client";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

export interface LowStockAlertItem {
  id: string;
  name: string;
  hqQuantity: number;
  minStockLevel: number;
}

export interface UnconfirmedDeliveryAlert {
  id: string;
  deploymentNo: string;
  recipient: string;
  handoverDate: string;
  daysPending: number;
}

export interface OverdueTicketAlert {
  id: string;
  ticketNo: string;
  serialNumber: string;
  holder: string;
  status: string;
  collectedAt: string;
  daysOpen: number;
}

export interface OperationsAlertDigest {
  generatedAt: string;
  unconfirmedDaysThreshold: number;
  overdueTicketDaysThreshold: number;
  lowStock: LowStockAlertItem[];
  unconfirmedDeliveries: UnconfirmedDeliveryAlert[];
  overdueTickets: OverdueTicketAlert[];
}

export interface AlertConfigurationStatus {
  telegramConfigured: boolean;
  webhookConfigured: boolean;
  cronSecretConfigured: boolean;
  unconfirmedDays: number;
  overdueTicketDays: number;
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  const num = Number(raw);
  if (Number.isInteger(num) && num >= 1 && num <= 365) {
    return num;
  }
  return fallback;
}

export function getAlertConfigurationStatus(): AlertConfigurationStatus {
  const hasTelegram = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  const hasWebhook = Boolean(process.env.ALERT_WEBHOOK_URL?.trim());
  const hasCronSecret = Boolean(process.env.ALERTS_CRON_SECRET?.trim());

  return {
    telegramConfigured: hasTelegram,
    webhookConfigured: hasWebhook,
    cronSecretConfigured: hasCronSecret,
    unconfirmedDays: parsePositiveIntEnv(
      process.env.ALERT_UNCONFIRMED_DAYS,
      3,
    ),
    overdueTicketDays: parsePositiveIntEnv(
      process.env.ALERT_OVERDUE_TICKET_DAYS,
      7,
    ),
  };
}

function daysElapsedSince(date: Date, now: Date): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)),
  );
}

export async function buildOperationsAlertDigest(options?: {
  now?: Date;
  unconfirmedDays?: number;
  overdueTicketDays?: number;
}): Promise<OperationsAlertDigest> {
  const config = getAlertConfigurationStatus();
  const now = options?.now ?? new Date();
  const unconfirmedDays = options?.unconfirmedDays ?? config.unconfirmedDays;
  const overdueTicketDays =
    options?.overdueTicketDays ?? config.overdueTicketDays;

  if (!isDatabaseConfigured()) {
    return {
      generatedAt: now.toISOString(),
      unconfirmedDaysThreshold: unconfirmedDays,
      overdueTicketDaysThreshold: overdueTicketDays,
      lowStock: [],
      unconfirmedDeliveries: [],
      overdueTickets: [],
    };
  }

  const unconfirmedCutoff = new Date(
    now.getTime() - unconfirmedDays * 24 * 60 * 60 * 1000,
  );
  const overdueCutoff = new Date(
    now.getTime() - overdueTicketDays * 24 * 60 * 60 * 1000,
  );

  const [catalogItems, pendingDeployments, openTickets] = await Promise.all([
    prisma.itemCatalog.findMany({
      where: { minStockLevel: { gt: 0 } },
      select: {
        id: true,
        name: true,
        trackingMode: true,
        minStockLevel: true,
        balances: {
          where: {
            location: {
              type: { in: [LocationType.HQ_STOCK, LocationType.REFURBISHED] },
            },
          },
          select: { quantity: true },
        },
        components: {
          where: {
            status: {
              in: [ComponentStatus.IN_STOCK, ComponentStatus.REFURBISHED],
            },
          },
          select: { id: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.deployment.findMany({
      where: {
        cancelledAt: null,
        returnedAt: null,
        handoverSignedBy: null,
        handoverDate: { lte: unconfirmedCutoff },
      },
      select: {
        id: true,
        deploymentNo: true,
        handoverDate: true,
        recipientName: true,
        school: { select: { name: true } },
        funder: { select: { name: true } },
      },
      orderBy: { handoverDate: "asc" },
      take: 25,
    }),
    prisma.serviceTicket.findMany({
      where: {
        cancelledAt: null,
        status: { not: TicketStatus.CLOSED },
        collectedAt: { lte: overdueCutoff },
      },
      select: {
        id: true,
        ticketNo: true,
        status: true,
        collectedAt: true,
        recipientName: true,
        school: { select: { name: true } },
        originLocation: { select: { name: true } },
        componentUnit: { select: { serialNumber: true } },
      },
      orderBy: { collectedAt: "asc" },
      take: 25,
    }),
  ]);

  const lowStock: LowStockAlertItem[] = catalogItems
    .map((item) => {
      const hqQuantity =
        item.trackingMode === TrackingMode.SERIALIZED
          ? item.components.length
          : item.balances.reduce((sum, b) => sum + b.quantity, 0);
      return {
        id: item.id,
        name: item.name,
        hqQuantity,
        minStockLevel: item.minStockLevel,
      };
    })
    .filter((item) => item.hqQuantity <= item.minStockLevel)
    .sort((a, b) => a.hqQuantity - b.hqQuantity);

  const unconfirmedDeliveries: UnconfirmedDeliveryAlert[] =
    pendingDeployments.map((d) => ({
      id: d.id,
      deploymentNo: d.deploymentNo,
      recipient:
        d.school?.name ?? d.recipientName ?? d.funder?.name ?? "External",
      handoverDate: d.handoverDate.toISOString().slice(0, 10),
      daysPending: daysElapsedSince(d.handoverDate, now),
    }));

  const overdueTickets: OverdueTicketAlert[] = openTickets.map((t) => ({
    id: t.id,
    ticketNo: t.ticketNo,
    serialNumber: t.componentUnit.serialNumber,
    holder:
      t.school?.name ??
      t.recipientName ??
      t.originLocation?.name ??
      "External",
    status: t.status,
    collectedAt: t.collectedAt.toISOString().slice(0, 10),
    daysOpen: daysElapsedSince(t.collectedAt, now),
  }));

  return {
    generatedAt: now.toISOString(),
    unconfirmedDaysThreshold: unconfirmedDays,
    overdueTicketDaysThreshold: overdueTicketDays,
    lowStock,
    unconfirmedDeliveries,
    overdueTickets,
  };
}

export function digestHasAlerts(digest: OperationsAlertDigest): boolean {
  return (
    digest.lowStock.length > 0 ||
    digest.unconfirmedDeliveries.length > 0 ||
    digest.overdueTickets.length > 0
  );
}

export function formatAlertDigestMessage(
  digest: OperationsAlertDigest,
  appUrl?: string,
): string {
  const dateLabel = digest.generatedAt.slice(0, 10);
  if (!digestHasAlerts(digest)) {
    const cleanUrl = appUrl?.trim().replace(/\/+$/, "");
    return [
      `KOOMPI Stock Alert (${dateLabel})`,
      "All clear: no low-stock items, overdue deliveries, or overdue service tickets.",
      ...(cleanUrl ? [`Open app: ${cleanUrl}`] : []),
    ].join("\n");
  }

  const lines: string[] = [`KOOMPI Stock Alert (${dateLabel})`];

  if (digest.lowStock.length > 0) {
    lines.push("", `Low Stock (${digest.lowStock.length}):`);
    for (const item of digest.lowStock.slice(0, 8)) {
      lines.push(
        `- ${item.name}: ${item.hqQuantity} in stock (min ${item.minStockLevel})`,
      );
    }
    if (digest.lowStock.length > 8) {
      lines.push(`... +${digest.lowStock.length - 8} more item(s)`);
    }
  }

  if (digest.unconfirmedDeliveries.length > 0) {
    lines.push(
      "",
      `Unconfirmed Deliveries >= ${digest.unconfirmedDaysThreshold}d (${digest.unconfirmedDeliveries.length}):`,
    );
    for (const d of digest.unconfirmedDeliveries.slice(0, 8)) {
      lines.push(
        `- ${d.deploymentNo} · ${d.recipient} (${d.daysPending}d since ${d.handoverDate})`,
      );
    }
    if (digest.unconfirmedDeliveries.length > 8) {
      lines.push(
        `... +${digest.unconfirmedDeliveries.length - 8} more deployment(s)`,
      );
    }
  }

  if (digest.overdueTickets.length > 0) {
    lines.push(
      "",
      `Open Service Tickets >= ${digest.overdueTicketDaysThreshold}d (${digest.overdueTickets.length}):`,
    );
    for (const t of digest.overdueTickets.slice(0, 8)) {
      lines.push(
        `- ${t.ticketNo} (${t.serialNumber}) · ${t.holder} [${t.status}, ${t.daysOpen}d]`,
      );
    }
    if (digest.overdueTickets.length > 8) {
      lines.push(`... +${digest.overdueTickets.length - 8} more ticket(s)`);
    }
  }

  const cleanUrl = appUrl?.trim().replace(/\/+$/, "");
  if (cleanUrl) {
    lines.push("", `Open dashboard: ${cleanUrl}`);
  }

  return lines.join("\n");
}

function escapeDigestHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatTelegramDigestMessage(
  digest: OperationsAlertDigest,
  appUrl?: string,
): string {
  const cleanUrl = appUrl?.trim().replace(/\/+$/, "");

  if (!digestHasAlerts(digest)) {
    const lines = [
      "✅  <b>Daily Stock Check</b>",
      "",
      "Everything looks good — no low stock, pending signatures, or overdue repairs.",
    ];
    if (cleanUrl) {
      lines.push(
        "",
        `<a href="${escapeDigestHtml(cleanUrl)}">Open Dashboard ↗</a>`,
      );
    }
    return lines.join("\n");
  }

  const lines: string[] = ["🔔  <b>Daily Stock Check</b>"];

  if (digest.lowStock.length > 0) {
    lines.push("", "⚠️  <b>Running Low on Stock</b>");
    for (const item of digest.lowStock.slice(0, 8)) {
      lines.push(
        `• ${escapeDigestHtml(item.name)} — only <b>${item.hqQuantity}</b> left`,
      );
    }
    if (digest.lowStock.length > 8) {
      lines.push(`• ...and ${digest.lowStock.length - 8} more`);
    }
  }

  if (digest.unconfirmedDeliveries.length > 0) {
    lines.push("", "🚚  <b>Waiting for Delivery Sign-Off</b>");
    for (const d of digest.unconfirmedDeliveries.slice(0, 8)) {
      lines.push(
        `• <code>${escapeDigestHtml(d.deploymentNo)}</code> · ${escapeDigestHtml(d.recipient)} (${d.daysPending} ${d.daysPending === 1 ? "day" : "days"})`,
      );
    }
    if (digest.unconfirmedDeliveries.length > 8) {
      lines.push(`• ...and ${digest.unconfirmedDeliveries.length - 8} more`);
    }
  }

  if (digest.overdueTickets.length > 0) {
    lines.push("", "🛠️  <b>Repairs Open a Long Time</b>");
    for (const t of digest.overdueTickets.slice(0, 8)) {
      lines.push(
        `• <code>${escapeDigestHtml(t.ticketNo)}</code> · ${escapeDigestHtml(t.holder)} (${t.daysOpen} ${t.daysOpen === 1 ? "day" : "days"} open)`,
      );
    }
    if (digest.overdueTickets.length > 8) {
      lines.push(`• ...and ${digest.overdueTickets.length - 8} more`);
    }
  }

  if (cleanUrl) {
    lines.push(
      "",
      `<a href="${escapeDigestHtml(cleanUrl)}">Open Dashboard ↗</a>`,
    );
  }

  return lines.join("\n");
}

export const DEFAULT_PUBLIC_APP_URL = "https://inventory.public.koompi.cloud";

/**
 * Resolves the public URL for Telegram action buttons and links, normalizing
 * the legacy inventory.koompi.cloud host to inventory.public.koompi.cloud.
 */
export function resolveTelegramAppUrl(explicitAppUrl?: string): string {
  const raw =
    (explicitAppUrl ?? process.env.TELEGRAM_APP_URL ?? process.env.APP_URL)
      ?.trim()
      .replace(/\/+$/, "") || DEFAULT_PUBLIC_APP_URL;

  if (
    raw === "https://inventory.koompi.cloud" ||
    raw === "http://inventory.koompi.cloud"
  ) {
    return DEFAULT_PUBLIC_APP_URL;
  }
  return raw;
}

export interface TelegramInlineButton {
  text: string;
  url: string;
}

export function buildTelegramInlineKeyboard(
  button?: TelegramInlineButton | null,
) {
  if (!button?.text || !button.url) return undefined;
  try {
    const parsed = new URL(button.url);
    if (parsed.protocol !== "https:") return undefined;
    if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return undefined;
    }
    return {
      inline_keyboard: [[{ text: button.text, url: parsed.toString() }]],
    };
  } catch {
    return undefined;
  }
}

export async function sendTelegramAlertMessage(
  text: string,
  config?: {
    botToken?: string;
    chatId?: string;
    parseMode?: "HTML";
    replyMarkup?: unknown;
  },
): Promise<void> {
  const botToken =
    config?.botToken?.trim() || process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const chatId =
    config?.chatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || "";

  if (!botToken || !chatId) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required to send Telegram alerts",
    );
  }

  const body: {
    chat_id: string;
    text: string;
    disable_web_page_preview: boolean;
    parse_mode?: "HTML";
    reply_markup?: unknown;
  } = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (config?.parseMode) {
    body.parse_mode = config.parseMode;
  }
  if (config?.replyMarkup) {
    body.reply_markup = config.replyMarkup;
  }

  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );

  const payload = (await res.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
  } | null;

  if (!res.ok || !payload?.ok) {
    throw new Error(
      payload?.description || `Telegram sendMessage failed (${res.status})`,
    );
  }
}

export async function sendTelegramDocument(
  params: {
    document: Uint8Array;
    filename: string;
    caption?: string;
    parseMode?: "HTML";
    replyMarkup?: unknown;
  },
  config?: { botToken?: string; chatId?: string },
): Promise<void> {
  const botToken =
    config?.botToken?.trim() || process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const chatId =
    config?.chatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || "";

  if (!botToken || !chatId) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required to send Telegram documents",
    );
  }

  const form = new FormData();
  form.append("chat_id", chatId);
  form.append(
    "document",
    new Blob([Buffer.from(params.document)], { type: "application/pdf" }),
    params.filename,
  );
  if (params.caption) {
    form.append("caption", params.caption);
  }
  if (params.parseMode) {
    form.append("parse_mode", params.parseMode);
  }
  if (params.replyMarkup) {
    form.append("reply_markup", JSON.stringify(params.replyMarkup));
  }

  const res = await fetch(
    `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendDocument`,
    {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );

  const payload = (await res.json().catch(() => null)) as {
    ok?: boolean;
    description?: string;
  } | null;

  if (!res.ok || !payload?.ok) {
    throw new Error(
      payload?.description || `Telegram sendDocument failed (${res.status})`,
    );
  }
}

export async function sendWebhookAlertMessage(
  payload: {
    text: string;
    digest: OperationsAlertDigest;
  },
  webhookUrl?: string,
): Promise<void> {
  const target =
    webhookUrl?.trim() || process.env.ALERT_WEBHOOK_URL?.trim() || "";
  if (!target) {
    throw new Error("ALERT_WEBHOOK_URL is not configured");
  }

  const res = await fetch(target, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: payload.text,
      generatedAt: payload.digest.generatedAt,
      counts: {
        lowStock: payload.digest.lowStock.length,
        unconfirmedDeliveries: payload.digest.unconfirmedDeliveries.length,
        overdueTickets: payload.digest.overdueTickets.length,
      },
      digest: payload.digest,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Alert webhook request failed (${res.status})`);
  }
}

export async function dispatchOperationsAlerts(options?: {
  forceEmpty?: boolean;
}): Promise<{
  ok: boolean;
  hasAlerts: boolean;
  sentChannels: Array<"telegram" | "webhook">;
  skippedReason: string | null;
  message: string;
  digest: OperationsAlertDigest;
  config: AlertConfigurationStatus;
}> {
  const config = getAlertConfigurationStatus();
  const digest = await buildOperationsAlertDigest();
  const hasAlerts = digestHasAlerts(digest);
  const message = formatAlertDigestMessage(digest, process.env.APP_URL);

  if (!config.telegramConfigured && !config.webhookConfigured) {
    return {
      ok: true,
      hasAlerts,
      sentChannels: [],
      skippedReason:
        "No alert channel configured (set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID or ALERT_WEBHOOK_URL)",
      message,
      digest,
      config,
    };
  }

  if (!hasAlerts && !options?.forceEmpty) {
    return {
      ok: true,
      hasAlerts: false,
      sentChannels: [],
      skippedReason: "No active alerts to send",
      message,
      digest,
      config,
    };
  }

  const sentChannels: Array<"telegram" | "webhook"> = [];
  if (config.telegramConfigured) {
    const cleanAppUrl = resolveTelegramAppUrl();
    const telegramMessage = formatTelegramDigestMessage(digest, cleanAppUrl);
    await sendTelegramAlertMessage(telegramMessage, {
      parseMode: "HTML",
      replyMarkup: buildTelegramInlineKeyboard({
        text: "Open Dashboard ↗",
        url: cleanAppUrl,
      }),
    });
    sentChannels.push("telegram");
  }
  if (config.webhookConfigured) {
    await sendWebhookAlertMessage({ text: message, digest });
    sentChannels.push("webhook");
  }

  return {
    ok: true,
    hasAlerts,
    sentChannels,
    skippedReason: null,
    message,
    digest,
    config,
  };
}
