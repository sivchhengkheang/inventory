import { after } from "next/server";
import {
  buildOperationsAlertDigest,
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

export interface TelegramActivityEvent {
  category: TelegramEventCategory;
  action: string;
  summary: string;
  details?: Array<string | null | undefined>;
  actor?: TelegramEventActor | null;
  path?: string;
  includeLowStockCheck?: boolean;
}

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
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Phnom_Penh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(now)
      .replace(", ", " ");
  } catch {
    return now.toISOString().slice(0, 16).replace("T", " ");
  }
}

const ACTION_PRESENTATION: Record<string, { badge: string; title: string }> = {
  // Inventory
  "Stock In": { badge: "📥", title: "New Stock Added" },
  "Returned Unit to Stock": { badge: "↩️", title: "Item Returned to Stock" },
  "Bulk Stock Adjusted": { badge: "📊", title: "Stock Count Updated" },
  "Stocktake Completed": { badge: "📋", title: "Stock Check Finished" },
  "Batch Updated Units": { badge: "✏️", title: "Updated Multiple Items" },
  "Unit Updated": { badge: "✏️", title: "Item Updated" },
  "Units Deleted": { badge: "🗑️", title: "Removed Items" },
  "Bulk Stock Cleared": { badge: "🧹", title: "Cleared Bulk Stock" },
  "Lookup Option Created": { badge: "🏷️", title: "New List Option Added" },

  // Catalog
  "Product Created": { badge: "🆕", title: "New Product Added" },
  "Quick Product Created": { badge: "🆕", title: "New Product Added" },
  "Product Updated": { badge: "🏷️", title: "Product Updated" },
  "Prices Updated": { badge: "💲", title: "Prices Updated" },
  "Serial Prefix Updated": { badge: "🔢", title: "Serial Prefix Updated" },
  "Product Deleted": { badge: "🗑️", title: "Product Removed" },

  // Purchasing
  "Purchase Order Created": { badge: "🛒", title: "New Purchase Order" },
  "PO Items Received": { badge: "📥", title: "Order Items Arrived" },

  // Deployments
  Created: { badge: "🚚", title: "Sent Items Out" },
  "Delivery Signed": { badge: "✍️", title: "Delivery Signed" },
  Cancelled: { badge: "🚫", title: "Delivery Cancelled" },
  Returned: { badge: "↩️", title: "Items Returned" },

  // Service
  "Ticket Received": { badge: "🛠️", title: "New Repair Request" },
  "Technician Assigned": { badge: "👷", title: "Technician Assigned" },
  Inspected: { badge: "🔍", title: "Item Checked" },
  "Owner Notified": { badge: "📣", title: "Customer Notified" },
  "Paid Repair Started": { badge: "💳", title: "Paid Repair Started" },
  "Spare Part Used": { badge: "⚙️", title: "Spare Part Used" },
  "Spare Part Returned": { badge: "↩️", title: "Spare Part Returned" },
  "QC Passed": { badge: "✅", title: "Fixed & Ready" },
  "QC Failed": { badge: "❌", title: "Needs More Repair" },
  "Ticket Closed / Returned": { badge: "🏁", title: "Repair Finished" },
  "Replaced With New Unit": { badge: "🔁", title: "Replaced With New Item" },
  "Ticket Cancelled": { badge: "🚫", title: "Repair Cancelled" },

  // Schools & Funders
  "Funder Created": { badge: "🤝", title: "New Funder Added" },
  "Funder Contacts Updated": { badge: "🤝", title: "Funder Updated" },
  "School Created": { badge: "🏫", title: "New School Added" },
  "School Updated": { badge: "🏫", title: "School Updated" },
  "School Lab Created": { badge: "💻", title: "New School Lab Added" },
  "Station Notes Updated": { badge: "📝", title: "Desk Note Updated" },
  "Unit Attached to Station": { badge: "🔌", title: "Item Linked to Desk" },

  // Settings
  "Location Created": { badge: "📍", title: "New Location Added" },
  "Location Updated": { badge: "📍", title: "Location Updated" },
  "Location Deleted": { badge: "🗑️", title: "Location Removed" },
  "Lookup Updated": { badge: "🏷️", title: "List Option Updated" },
  "Lookup Deleted": { badge: "🗑️", title: "List Option Removed" },
  "Staff Invited": { badge: "👤", title: "New Team Member" },
  "Staff Role Updated": { badge: "🛡️", title: "Team Role Updated" },
  "Staff Profile Updated": { badge: "🪪", title: "Name Updated" },
  "Segment Created": { badge: "🧩", title: "New Delivery Group" },
  "Segment Updated": { badge: "🧩", title: "Delivery Group Updated" },
  "Segment Deleted": { badge: "🗑️", title: "Delivery Group Removed" },

  // Auth
  "New User Pending Approval": {
    badge: "🛂",
    title: "New User Waiting for Role",
  },
  "Initial Admin Registered": { badge: "🔐", title: "Admin Joined App" },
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
    "All items from $1 returned to stock",
  );

  // Service workflow
  out = out.replace(
    /^Collected\s+(\S+)\s+\(([^)]+)\)\s+from\s+([^:]+):\s*(?:\[[^\]]+\]\s*)?(.+)$/i,
    "Received $1 from $3 ($2) — $4",
  );
  out = out.replace(
    /^Assigned\s+(\S+)\s+to\s+(.+)$/i,
    "$2 is now handling $1",
  );
  out = out.replace(
    /^Cancelled\s+(\S+)\s+and returned\s+(\S+):\s*(.+)$/i,
    "Cancelled $1 ($2) — $3",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*FIX\s*\(([^)]+)\)$/i,
    "Checked $1 — Will fix ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*REPLACE\s*\(([^)]+)\)$/i,
    "Checked $1 — Needs replacement ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*NO_ISSUE\s*\(([^)]+)\)$/i,
    "Checked $1 — No problem found ($2)",
  );
  out = out.replace(
    /^Inspected\s+(\S+):\s*SCRAP\s*\(([^)]+)\)$/i,
    "Checked $1 — Cannot fix ($2)",
  );
  out = out.replace(
    /^Notified recipient and moved\s+(\S+)\s+\(([^)]+)\)\s+to\s+Scrap\/RMA$/i,
    "Let owner know $1 ($2) cannot be fixed",
  );
  out = out.replace(
    /^Notified recipient for\s+(\S+):\s*(.+)$/i,
    "Updated owner on $1 — $2",
  );
  out = out.replace(
    /^Moved\s+(\S+)\s+to Paid Repair$/i,
    "Started paid repair on $1",
  );
  out = out.replace(
    /^Consumed\s+(.+?)\s+on\s+(\S+)$/i,
    "Used $1 for $2",
  );
  out = out.replace(
    /^Removed\s+(.+?)\s+on\s+(\S+)$/i,
    "Returned $1 from $2 to stock",
  );
  out = out.replace(/^Passed QC on\s+(\S+):\s*(.+)$/i, "$1 is fixed — $2");
  out = out.replace(
    /^QC failed on\s+(\S+):\s*(.+)$/i,
    "$1 needs more repair — $2",
  );
  out = out.replace(
    /^Moved repaired unit\s+\(([^)]+)\)\s+to refurbished stock$/i,
    "Kept repaired item ($1) back in stock",
  );
  out = out.replace(
    /^Returned unit\s+\(([^)]+)\)\s+to\s+(.+)$/i,
    "Returned fixed item ($1) to $2",
  );
  out = out.replace(
    /^Replaced\s+(\S+)\s+with\s+(\S+)\s+\(([^)]+)\)\s*·\s*received by\s+(.+)$/i,
    "Replaced $1 with $2 ($3) — signed by $4",
  );

  // Inventory & Parties
  out = out.replace(/^Returned\s+(\S+)\s+to stock$/i, "Returned $1 back to stock");
  out = out.replace(/^Updated unit\s+(.+)$/i, "Updated $1");
  out = out.replace(
    /^Updated contacts for\s+(.+)$/i,
    "Updated contact info for $1",
  );

  // Common wording cleanups
  out = out.replace(/\bNon-warranty\b/gi, "Out of Warranty");
  out = out.replace(/\s+->\s+/g, " to ");

  return out;
}

function humanizeDetailText(detail: string): string {
  let out = humanizeCountPlurals(detail.trim());
  out = out.replace(/^Contact:\s*/i, "Phone: ");
  out = out.replace(/^Fault Type:\s*/i, "Problem: ");
  out = out.replace(/^Serials:\s*/i, "Serial: ");
  out = out.replace(/^Reason:\s*/i, "Note: ");
  out = out.replace(/^Fee:\s*/i, "Repair fee: ");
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
  return escapedText.replace(
    /\b((?:DEP|SCH|PAR|RES|SRV|PO|ST|PUR)-\d{4,8}-[A-Z0-9]+|KMP[A-Z0-9_-]{4,})\b/g,
    "<code>$1</code>",
  );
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

export function formatTelegramEventMessage(
  event: TelegramActivityEvent,
  options?: {
    appUrl?: string;
    lowStockItems?: Array<{
      sku: string;
      name: string;
      hqQuantity: number;
      minStockLevel: number;
    }>;
    now?: Date;
  },
): string {
  const { badge, title } = getEventPresentation(event.category, event.action);
  const friendlySummary = humanizeSummaryText(event.summary);
  const lines: string[] = [
    `${badge}  <b>${escapeTelegramHtml(title)}</b>`,
    "",
    highlightCodeTokens(escapeTelegramHtml(friendlySummary)),
  ];

  const cleanDetails = (event.details ?? [])
    .map((d) => d?.trim())
    .filter((d): d is string => Boolean(d))
    .map(humanizeDetailText)
    .filter((d) => !friendlySummary.toLowerCase().includes(d.replace(/^Problem:\s*/i, "").toLowerCase()));
  for (const detail of cleanDetails.slice(0, 5)) {
    lines.push(`• ${highlightCodeTokens(escapeTelegramHtml(detail))}`);
  }

  const lowStock = options?.lowStockItems ?? [];
  if (lowStock.length > 0) {
    lines.push("", `⚠️  <b>Running Low on Stock</b>`);
    for (const item of lowStock.slice(0, 5)) {
      lines.push(
        `• ${escapeTelegramHtml(item.name)} — only <b>${item.hqQuantity}</b> left`,
      );
    }
    if (lowStock.length > 5) {
      lines.push(`• ...and ${lowStock.length - 5} more`);
    }
  }

  const baseUrl = (options?.appUrl ?? process.env.APP_URL)
    ?.trim()
    .replace(/\/+$/, "");
  const cleanPath = event.path
    ? event.path.startsWith("/")
      ? event.path
      : `/${event.path}`
    : "";
  const fullUrl = baseUrl ? `${baseUrl}${cleanPath}` : "";
  const linkPart = fullUrl
    ? `<a href="${escapeTelegramHtml(fullUrl)}">${escapeTelegramHtml(getPathLinkLabel(event.category, cleanPath))} ↗</a>`
    : "";

  lines.push("");
  if (event.actor?.name) {
    const actorPart = `👤 ${escapeTelegramHtml(event.actor.name)}`;
    lines.push(linkPart ? `${actorPart}  ·  ${linkPart}` : actorPart);
  } else if (linkPart) {
    lines.push(linkPart);
  } else {
    lines.push(`🕒 ${escapeTelegramHtml(formatCambodiaTime(options?.now))} UTC+7`);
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
 * Schedules a non-blocking Telegram group notice after the current Server Action
 * or Route Handler completes, never throwing or slowing down DB transactions.
 */
export function notifyTelegramEvent(event: TelegramActivityEvent): void {
  if (!isLiveTelegramEventsEnabled()) return;

  scheduleAfterResponse(async () => {
    let lowStockItems: Array<{
      sku: string;
      name: string;
      hqQuantity: number;
      minStockLevel: number;
    }> = [];

    if (event.includeLowStockCheck && isDatabaseConfigured()) {
      const digest = await buildOperationsAlertDigest().catch(() => null);
      if (digest) lowStockItems = digest.lowStock;
    }

    const message = formatTelegramEventMessage(event, { lowStockItems });
    await sendTelegramAlertMessage(message, { parseMode: "HTML" });
  });
}

/**
 * Schedules a Telegram notice using the latest AuditLog entry written for an
 * entity (ideal for workflows whose services already record detailed summaries).
 */
export function notifyAuditEvent(params: {
  category: TelegramEventCategory;
  action: string;
  entityType: string;
  entityId: string;
  fallbackSummary: string;
  details?: Array<string | null | undefined>;
  actor?: TelegramEventActor | null;
  path?: string;
  includeLowStockCheck?: boolean;
  pdfAttachment?: {
    generate: () => Promise<{ filename: string; bytes: Uint8Array } | null>;
  };
}): void {
  if (!isLiveTelegramEventsEnabled()) return;

  scheduleAfterResponse(async () => {
    let summary = params.fallbackSummary;
    const details = [...(params.details ?? [])];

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

    let lowStockItems: Array<{
      sku: string;
      name: string;
      hqQuantity: number;
      minStockLevel: number;
    }> = [];

    if (params.includeLowStockCheck && isDatabaseConfigured()) {
      const digest = await buildOperationsAlertDigest().catch(() => null);
      if (digest) lowStockItems = digest.lowStock;
    }

    const baseEvent: TelegramActivityEvent = {
      category: params.category,
      action: params.action,
      summary,
      details,
      actor: params.actor,
      path: params.path,
    };

    const message = formatTelegramEventMessage(baseEvent, { lowStockItems });

    if (params.pdfAttachment) {
      const pdfFile = await params.pdfAttachment.generate().catch((err) => {
        console.error(
          "Delivery note PDF generation failed:",
          err instanceof Error ? err.message : "unknown_error",
        );
        return null;
      });

      if (pdfFile) {
        // Telegram limits document captions to 1024 characters
        if (message.length <= 1024) {
          await sendTelegramDocument({
            document: pdfFile.bytes,
            filename: pdfFile.filename,
            caption: message,
            parseMode: "HTML",
          });
          return;
        }

        const shortCaption = formatTelegramEventMessage(baseEvent);
        await sendTelegramDocument({
          document: pdfFile.bytes,
          filename: pdfFile.filename,
          caption: shortCaption.length <= 1024 ? shortCaption : undefined,
          parseMode: shortCaption.length <= 1024 ? "HTML" : undefined,
        });
        if (lowStockItems.length > 0 || shortCaption.length > 1024) {
          await sendTelegramAlertMessage(message, { parseMode: "HTML" });
        }
        return;
      }
    }

    await sendTelegramAlertMessage(message, { parseMode: "HTML" });
  });
}
