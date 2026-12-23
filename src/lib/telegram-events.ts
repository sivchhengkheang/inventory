import { after } from "next/server";
import {
  buildTelegramInlineKeyboard,
  sendTelegramAlertMessage,
  sendTelegramDocument,
} from "@/lib/alerts";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

export type TelegramEventCategory =
  | "Inventory"
  | "Catalog"
  | "Purchasing"
  | "Deployments"
  | "Service"
  | "Schools & Funders"
  | "Settings"
  | "Auth";

export interface TelegramEventActor {
  name: string;
  role?: string | null;
}

export interface TelegramCardField {
  label: string;
  value: string;
}

export interface TelegramActivityEvent {
  category: TelegramEventCategory;
  action: string;
  code?: string | null;
  summary: string;
  fields?: Array<TelegramCardField | null | undefined>;
  details?: Array<string | null | undefined>;
  actor?: TelegramEventActor | null;
  path?: string;
  /** @deprecated Low-stock warnings now appear exclusively in the daily digest. */
  includeLowStockCheck?: boolean;
}

const CODE_TOKEN_REGEX =
  /\b((?:DEP|SCH|PAR|RES|SRV|PO|ST|PUR)-\d{4,8}-[A-Z0-9]+|(?:KMP|FIX|PO)\d{4}_\d{3,6}|(?:KMP|FIX|PO)[A-Z0-9_-]{4,})\b/;
const CODE_TOKEN_GLOBAL_REGEX =
  /\b((?:DEP|SCH|PAR|RES|SRV|PO|ST|PUR)-\d{4,8}-[A-Z0-9]+|(?:KMP|FIX|PO)\d{4}_\d{3,6}|(?:KMP|FIX|PO)[A-Z0-9_-]{4,})\b/g;

export function isLiveTelegramEventsEnabled(): boolean {
  const hasTelegram = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim(),
  );
  if (!hasTelegram) return false;
  return (
    process.env.TELEGRAM_LIVE_EVENTS?.trim().toLowerCase() !== "false"
  );
}

function formatCambodiaTime(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Phnom_Penh",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 16).replace("T", " ");
  }
}

const ACTION_PRESENTATION: Record<string, { badge: string; title: string }> = {
  // Inventory
  "Stock In": { badge: "📥", title: "Stock In" },
  "Returned Unit to Stock": { badge: "↩️", title: "Returned to Stock" },
  "Bulk Stock Adjusted": { badge: "📊", title: "Stock Adjusted" },
  "Stocktake Completed": { badge: "📋", title: "Stock Check" },
  "Batch Updated Units": { badge: "✏️", title: "Units Updated" },
  "Unit Updated": { badge: "✏️", title: "Item Updated" },
  "Units Deleted": { badge: "🗑️", title: "Items Removed" },
  "Bulk Stock Cleared": { badge: "🧹", title: "Stock Cleared" },

  // Catalog
  "Product Created": { badge: "🆕", title: "New Product" },
  "Quick Product Created": { badge: "🆕", title: "New Product" },
  "Product Deleted": { badge: "🗑️", title: "Product Removed" },

  // Purchasing
  "Purchase Order Created": { badge: "🛒", title: "New Purchase Order" },
  "PO Items Received": { badge: "📥", title: "Order Arrived" },

  // Deployments
  Created: { badge: "🚚", title: "Deploy Out" },
  "Delivery Signed": { badge: "✍️", title: "Delivery Signed" },
  Cancelled: { badge: "🚫", title: "Deploy Cancelled" },
  Returned: { badge: "↩️", title: "Items Returned" },

  // Service
  "Ticket Received": { badge: "🛠️", title: "New Repair" },
  "Technician Assigned": { badge: "👷", title: "Technician Assigned" },
  Inspected: { badge: "🔍", title: "Item Checked" },
  "Owner Notified": { badge: "📣", title: "Owner Notified" },
  "Paid Repair Started": { badge: "💳", title: "Paid Repair" },
  "Spare Part Used": { badge: "⚙️", title: "Part Used" },
  "Spare Part Returned": { badge: "↩️", title: "Part Returned" },
  "QC Passed": { badge: "✅", title: "Fixed & Ready" },
  "QC Failed": { badge: "❌", title: "Needs Rework" },
  "Ticket Closed / Returned": { badge: "🏁", title: "Repair Closed" },
  "Replaced With New Unit": { badge: "🔁", title: "Item Replaced" },
  "Ticket Cancelled": { badge: "🚫", title: "Repair Cancelled" },

  // Schools & Funders
  "Funder Created": { badge: "🤝", title: "New Funder" },
  "School Created": { badge: "🏫", title: "New School" },
  "School Lab Created": { badge: "💻", title: "New School Lab" },
  "Unit Attached to Station": { badge: "🔌", title: "Item Linked" },

  // Team & Auth
  "Staff Invited": { badge: "👤", title: "New Team Member" },
  "Staff Role Updated": { badge: "🛡️", title: "Role Updated" },
  "New User Pending Approval": {
    badge: "🛂",
    title: "Pending Approval",
  },
  "Initial Admin Registered": { badge: "🔐", title: "Admin Joined" },
};

const CATEGORY_BADGES: Record<TelegramEventCategory, string> = {
  Inventory: "📦",
  Catalog: "🗂️",
  Purchasing: "🛒",
  Deployments: "🚚",
  Service: "🔧",
  "Schools & Funders": "🏫",
  Settings: "⚙️",
  Auth: "🔐",
};

function getEventPresentation(
  category: TelegramEventCategory,
  action: string,
): { badge: string; title: string } {
  const mapped = ACTION_PRESENTATION[action];
  if (mapped) return mapped;
  return {
    badge: CATEGORY_BADGES[category] ?? "🔔",
    title: action,
  };
}

function humanizeCountPlurals(text: string): string {
  return text.replace(
    /\b(\d+)\s+(unit|item|line|adjustment|serial|entry|product)\(s\)/gi,
    (_, count, word) => {
      const n = Number(count);
      const lower = word.toLowerCase();
      if (lower === "unit") return `${count} ${n === 1 ? "item" : "items"}`;
      if (lower === "entry") return `${count} ${n === 1 ? "entry" : "entries"}`;
      return `${count} ${n === 1 ? word : `${word}s`}`;
    },
  );
}

function humanizeSummaryText(summary: string): string {
  let out = summary.trim();
  out = humanizeCountPlurals(out);

  // Deployments
  out = out.replace(
    /^Allocated\s+(\S+)\s+\([^)]+\)\s+to\s+(.+)$/i,
    "Sent $1 to $2",
  );
  out = out.replace(
    /^Confirmed delivery & signed\s+(\S+)\s+by\s+(.+)$/i,
    "$2 signed for $1",
  );
  out = out.replace(
    /^Returned\s+(\S+)\s+items to stock$/i,
    "Returned $1 back to stock",
  );

  // Service workflow
  out = out.replace(
    /^Collected\s+(\S+)\s+\(([^)]+)\)\s+from\s+([^:]+):\s*(?:\[[^\]]+\]\s*)?(.+)$/i,
    "From $3 ($2) — $4",
  );
  out = out.replace(
    /^Assigned\s+(\S+)\s+to\s+(.+)$/i,
    "$2 assigned to $1",
  );
  out = out.replace(
    /^Cancelled\s+(\S+)\s+and returned\s+(\S+):\s*(.+)$/i,
    "Cancelled $1 ($2) — $3",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*FIX\s*\(([^)]+)\)$/i,
    "Will fix ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*REPLACE\s*\(([^)]+)\)$/i,
    "Needs replacement ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*NO_ISSUE\s*\(([^)]+)\)$/i,
    "No issue found ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*SCRAP\s*\(([^)]+)\)$/i,
    "Cannot fix ($2)",
  );
  out = out.replace(
    /^Notified recipient and moved\s+(\S+)\s+\(([^)]+)\)\s+to\s+Scrap\/RMA$/i,
    "Notified owner — $2 cannot be fixed",
  );
  out = out.replace(
    /^Notified recipient for\s+(\S+):\s*(.+)$/i,
    "Notified owner — $2",
  );
  out = out.replace(
    /^Moved\s+(\S+)\s+to Paid Repair$/i,
    "Started paid repair on $1",
  );
  out = out.replace(
    /^Consumed\s+(.+?)\s+on\s+(\S+)$/i,
    "Used $1",
  );
  out = out.replace(
    /^Removed\s+(.+?)\s+on\s+(\S+)$/i,
    "Returned $1 to stock",
  );
  out = out.replace(/^Passed QC on\s+(\S+):\s*(.+)$/i, "Fixed — $2");
  out = out.replace(/^QC failed on\s+(\S+):\s*(.+)$/i, "Needs rework — $2");
  out = out.replace(
    /^Moved repaired unit\s+\(([^)]+)\)\s+to refurbished stock$/i,
    "Returned $1 to Tested stock",
  );
  out = out.replace(
    /^Returned unit\s+\(([^)]+)\)\s+to\s+(.+)$/i,
    "Returned $1 to $2",
  );
  out = out.replace(
    /^Replaced\s+(\S+)\s+with\s+(\S+)\s+\(([^)]+)\)\s*·\s*received by\s+(.+)$/i,
    "Replaced $1 with $2 ($3) · Signed by $4",
  );

  // Inventory & Parties
  out = out.replace(/^Returned\s+(\S+)\s+to stock$/i, "Returned $1 to stock");
  out = out.replace(/^Updated unit\s+(.+)$/i, "Updated $1");
  out = out.replace(
    /^Updated contacts for\s+(.+)$/i,
    "Updated contacts for $1",
  );

  // Common wording cleanups
  out = out.replace(/\bNon-warranty\b/gi, "Out of Warranty");
  out = out.replace(/\s+->\s+/g, " → ");

  return out;
}

function humanizeDetailText(detail: string): string {
  let out = humanizeCountPlurals(detail.trim());
  out = out.replace(/^Contact:\s*/i, "Phone: ");
  out = out.replace(/^Fault Type:\s*/i, "Issue: ");
  out = out.replace(/^Serials:\s*/i, "Serial: ");
  out = out.replace(/^Reason:\s*/i, "Note: ");
  out = out.replace(/^Fee:\s*/i, "Fee: ");
  out = out.replace(/^Order status:\s*/i, "Status: ");
  out = out.replace(/^New status:\s*/i, "Status: ");
  return out;
}

function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightCodeTokens(escapedText: string): string {
  return escapedText.replace(CODE_TOKEN_GLOBAL_REGEX, "<code>$1</code>");
}

function extractHeaderCode(
  explicitCode: string | null | undefined,
  summary: string,
): string | null {
  const clean = explicitCode?.trim();
  if (clean) return clean;
  const match = summary.match(CODE_TOKEN_REGEX);
  return match ? match[1] : null;
}

function getPathLinkLabel(
  category: TelegramEventCategory,
  path?: string,
): string {
  if (!path) return "Open App";
  const clean = path.split("?")[0];
  if (clean.startsWith("/service/") && clean !== "/service/new") {
    return "View Ticket";
  }
  if (clean.startsWith("/deployments")) return "View Deployments";
  if (clean.startsWith("/inventory")) return "View Stock";
  if (clean.startsWith("/purchasing")) return "View Orders";
  if (clean.startsWith("/service")) return "View Repairs";
  if (clean.startsWith("/schools") || clean.startsWith("/funders")) {
    return "View Page";
  }
  return `Open ${category}`;
}

export function buildTelegramEventReplyMarkup(
  event: Pick<TelegramActivityEvent, "category" | "path">,
  appUrl?: string,
) {
  const baseUrl = (appUrl ?? process.env.APP_URL)
    ?.trim()
    .replace(/\/+$/, "");
  if (!baseUrl) return undefined;
  const cleanPath = event.path
    ? event.path.startsWith("/")
      ? event.path
      : `/${event.path}`
    : "";
  const fullUrl = `${baseUrl}${cleanPath}`;
  return buildTelegramInlineKeyboard({
    text: `${getPathLinkLabel(event.category, cleanPath)} ↗`,
    url: fullUrl,
  });
}

function formatDetailLine(detail: string): string {
  const kvMatch = detail.match(/^([A-Za-z][A-Za-z0-9 /()-]{1,20}):\s*(.+)$/);
  if (kvMatch) {
    const [, label, val] = kvMatch;
    return `<b>${escapeTelegramHtml(label.trim())}:</b> ${highlightCodeTokens(escapeTelegramHtml(val.trim()))}`;
  }
  return highlightCodeTokens(escapeTelegramHtml(detail));
}

export function formatTelegramEventMessage(
  event: TelegramActivityEvent,
  options?: {
    appUrl?: string;
    now?: Date;
  },
): string {
  const { badge, title } = getEventPresentation(event.category, event.action);
  const headerCode = extractHeaderCode(event.code, event.summary);
  const friendlySummary = humanizeSummaryText(event.summary);

  const header = headerCode
    ? `${badge}  <b>${escapeTelegramHtml(title)}</b> · <code>${escapeTelegramHtml(headerCode)}</code>`
    : `${badge}  <b>${escapeTelegramHtml(title)}</b>`;

  const lines: string[] = [header, ""];

  const validFields = (event.fields ?? []).filter(
    (f): f is TelegramCardField => Boolean(f && f.label.trim() && f.value.trim()),
  );

  if (validFields.length > 0) {
    for (const field of validFields.slice(0, 5)) {
      lines.push(
        `<b>${escapeTelegramHtml(field.label.trim())}:</b> ${highlightCodeTokens(escapeTelegramHtml(field.value.trim()))}`,
      );
    }
  } else if (friendlySummary) {
    lines.push(highlightCodeTokens(escapeTelegramHtml(friendlySummary)));
  }

  const seenText = [
    friendlySummary.toLowerCase(),
    ...validFields.map((f) => f.value.trim().toLowerCase()),
  ];

  const cleanDetails = (event.details ?? [])
    .map((d) => d?.trim())
    .filter((d): d is string => Boolean(d))
    .map(humanizeDetailText)
    .filter((d) => {
      const bare = d.replace(/^[A-Za-z ]+:\s*/i, "").trim().toLowerCase();
      return !seenText.some((existing) => existing.includes(bare));
    });

  for (const detail of cleanDetails.slice(0, 4)) {
    lines.push(formatDetailLine(detail));
  }

  const timeLabel = formatCambodiaTime(options?.now);
  lines.push("");
  if (event.actor?.name) {
    lines.push(`👤 ${escapeTelegramHtml(event.actor.name)} · ${escapeTelegramHtml(timeLabel)}`);
  } else {
    lines.push(`🕒 ${escapeTelegramHtml(timeLabel)}`);
  }

  return lines.join("\n");
}

function scheduleAfterResponse(task: () => Promise<void>) {
  const runSafe = async () => {
    try {
      await task();
    } catch (err) {
      console.error(
        "Telegram event notification failed:",
        err instanceof Error ? err.message : "unknown_error",
      );
    }
  };

  try {
    after(runSafe);
  } catch {
    void runSafe();
  }
}

/**
 * Schedules a non-blocking Telegram group card after the current Server Action
 * or Route Handler completes, never throwing or slowing down DB transactions.
 */
export function notifyTelegramEvent(event: TelegramActivityEvent): void {
  if (!isLiveTelegramEventsEnabled()) return;

  scheduleAfterResponse(async () => {
    const message = formatTelegramEventMessage(event);
    const replyMarkup = buildTelegramEventReplyMarkup(event);
    await sendTelegramAlertMessage(message, {
      parseMode: "HTML",
      replyMarkup,
    });
  });
}

export interface AuditEventEnrichment {
  code?: string | null;
  fields?: Array<TelegramCardField | null | undefined>;
  details?: Array<string | null | undefined>;
  pdf?: { filename: string; bytes: Uint8Array } | null;
}

/**
 * Schedules a Telegram card using the latest AuditLog entry and optional
 * enrichment / PDF attachment for an entity.
 */
export function notifyAuditEvent(params: {
  category: TelegramEventCategory;
  action: string;
  entityType: string;
  entityId: string;
  code?: string | null;
  fallbackSummary: string;
  fields?: Array<TelegramCardField | null | undefined>;
  details?: Array<string | null | undefined>;
  actor?: TelegramEventActor | null;
  path?: string;
  /** @deprecated Low-stock warnings now appear exclusively in the daily digest. */
  includeLowStockCheck?: boolean;
  enrich?: () => Promise<AuditEventEnrichment | null>;
  pdfAttachment?: {
    generate: () => Promise<{ filename: string; bytes: Uint8Array } | null>;
  };
}): void {
  if (!isLiveTelegramEventsEnabled()) return;

  scheduleAfterResponse(async () => {
    let summary = params.fallbackSummary;
    const details = [...(params.details ?? [])];
    let fields = [...(params.fields ?? [])];
    let code = params.code ?? null;

    if (isDatabaseConfigured()) {
      const latest = await prisma.auditLog
        .findFirst({
          where: {
            entityType: params.entityType,
            entityId: params.entityId,
          },
          orderBy: { createdAt: "desc" },
          select: { summary: true, reason: true },
        })
        .catch(() => null);

      if (latest?.summary) {
        summary = latest.summary;
      }
      if (latest?.reason && !details.some((d) => d?.includes(latest.reason!))) {
        details.push(`Reason: ${latest.reason}`);
      }
    }

    let pdfFile: { filename: string; bytes: Uint8Array } | null = null;
    if (params.enrich) {
      const enriched = await params.enrich().catch((err) => {
        console.error(
          "Telegram enrichment failed:",
          err instanceof Error ? err.message : "unknown_error",
        );
        return null;
      });
      if (enriched) {
        if (enriched.code) code = enriched.code;
        if (enriched.fields?.length) fields = [...enriched.fields];
        if (enriched.details?.length) details.push(...enriched.details);
        if (enriched.pdf) pdfFile = enriched.pdf;
      }
    }

    if (!pdfFile && params.pdfAttachment) {
      pdfFile = await params.pdfAttachment.generate().catch((err) => {
        console.error(
          "Delivery note PDF generation failed:",
          err instanceof Error ? err.message : "unknown_error",
        );
        return null;
      });
    }

    const eventPayload: TelegramActivityEvent = {
      category: params.category,
      action: params.action,
      code,
      summary,
      fields,
      details,
      actor: params.actor,
      path: params.path,
    };

    const message = formatTelegramEventMessage(eventPayload);
    const replyMarkup = buildTelegramEventReplyMarkup(eventPayload);

    if (pdfFile) {
      // Telegram limits document captions to 1024 characters
      const caption = message.length <= 1024 ? message : undefined;
      await sendTelegramDocument({
        document: pdfFile.bytes,
        filename: pdfFile.filename,
        caption,
        parseMode: caption ? "HTML" : undefined,
        replyMarkup: caption ? replyMarkup : undefined,
      });
      if (!caption) {
        await sendTelegramAlertMessage(message, {
          parseMode: "HTML",
          replyMarkup,
        });
      }
      return;
    }

    await sendTelegramAlertMessage(message, {
      parseMode: "HTML",
      replyMarkup,
    });
  });
}
