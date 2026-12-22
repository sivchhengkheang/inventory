import { parseSpecLines } from "@/lib/spec-lines";
import { formatDate } from "@/lib/utils";

export function getDeploymentYearPrefix(handoverDate: Date): string {
  try {
    const year = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Phnom_Penh",
      year: "numeric",
    }).format(handoverDate);
    if (/^\d{4}$/.test(year)) {
      return `KMP${year}_`;
    }
  } catch {
    // Fallback to UTC year below
  }
  return `KMP${handoverDate.toISOString().slice(0, 4)}_`;
}

export function computeNextYearlyDeploymentNo(
  prefix: string,
  existingNos: string[],
): string {
  let maxSeq = 0;
  for (const code of existingNos) {
    if (!code.startsWith(prefix)) continue;
    const suffix = code.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      const n = Number.parseInt(suffix, 10);
      if (Number.isSafeInteger(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export interface DeliveryNoteItemRow {
  name: string;
  qty: number;
  remarkLines: string[];
}

export interface DeliveryNoteData {
  deploymentNo: string;
  allocationType?: string | null;
  date: string;
  toName: string;
  contactPerson: string;
  phoneNumber: string;
  province: string;
  address: string;
  items: DeliveryNoteItemRow[];
  koompiRepName?: string | null;
  schoolRepName?: string | null;
  signedAtLabel?: string | null;
  note?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  originalItemCount?: number | null;
}

export interface DeliveryNoteSourceRow {
  deploymentNo: string;
  allocationType?: string | null;
  handoverDate: string | Date;
  recipientName?: string | null;
  recipientPhone?: string | null;
  handoverSignedBy?: string | null;
  handoverSignedAt?: string | Date | null;
  notes?: string | null;
  cancelledAt?: string | Date | null;
  cancelReason?: string | null;
  stationCount: number;
  school?: {
    name: string;
    province?: string | null;
    address?: string | null;
    focalPerson?: string | null;
    phone?: string | null;
  } | null;
  funder?: { name: string; phone?: string | null } | null;
  components?: Array<{ item: { name: string } }>;
  deliveryItems?: DeliveryNoteItemRow[];
}

export function buildDeliveryNoteFilename(
  recipientName: string | null | undefined,
  deploymentNo: string,
  isCancellation = false,
): string {
  const prefix = isCancellation ? "cancellation-note" : "deliver-note";
  const raw = (recipientName ?? "").trim();
  const sanitized =
    raw && raw !== "—" && raw !== "-"
      ? raw
          .replace(/[/\\:*?"<>|#]+/g, "-")
          .replace(/\s+/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-+|-+$/g, "")
      : "";

  const base = sanitized || deploymentNo.trim() || "document";
  const clipped = base.length > 60 ? base.slice(0, 60).replace(/-+$/g, "") : base;
  return `${prefix}-${clipped || "document"}.pdf`;
}

export function buildDeliveryNoteDataFromDeployment(
  d: DeliveryNoteSourceRow,
): DeliveryNoteData {
  const items: DeliveryNoteItemRow[] =
    d.deliveryItems && d.deliveryItems.length > 0
      ? d.deliveryItems
      : d.components && d.components.length > 0
        ? [
            {
              name: d.components[0]?.item.name || "Hardware Package",
              qty: d.components.length,
              remarkLines: [],
            },
          ]
        : [
            {
              name: d.school ? `${d.school.name} Package` : "Deployment Items",
              qty: d.stationCount,
              remarkLines: [],
            },
          ];

  const toName = d.school?.name ?? d.recipientName ?? d.funder?.name ?? "—";
  const contactPerson = d.school
    ? d.recipientName || d.handoverSignedBy || d.school.focalPerson || ""
    : d.handoverSignedBy && d.handoverSignedBy !== toName
      ? d.handoverSignedBy
      : "";

  return {
    deploymentNo: d.deploymentNo,
    allocationType: d.allocationType,
    date: formatDate(d.handoverDate),
    toName,
    contactPerson,
    phoneNumber: d.recipientPhone || d.school?.phone || d.funder?.phone || "",
    province: d.school?.province || "",
    address: d.school?.address || "",
    items,
    koompiRepName: null,
    schoolRepName: d.handoverSignedBy || null,
    signedAtLabel: d.handoverSignedAt ? formatDate(d.handoverSignedAt) : null,
    note: d.notes || null,
    cancelledAt: d.cancelledAt ? formatDate(d.cancelledAt) : null,
    cancelReason: d.cancelReason ?? null,
    originalItemCount: d.stationCount,
  };
}

export interface SetComponentSpec {
  name: string;
  category: string;
  remarkLines: string[];
}

function detectMonitorSizeLabel(monitors: SetComponentSpec[]): string | null {
  for (const mon of monitors) {
    const haystack = [mon.name, ...mon.remarkLines].join(" ");
    const match = haystack.match(/\b(\d{2})\s*[- ]?inch\b/i);
    if (match?.[1]) {
      return `${match[1]}inch`;
    }
  }
  return null;
}

function appendSpecBullets(lines: string[], comp: SetComponentSpec) {
  lines.push(`- ${comp.name}`);
  for (const token of parseSpecLines(comp.remarkLines)) {
    lines.push(`- ${token}`);
  }
}

export interface CustomSetDeliveryGroup {
  title: string;
  setCount: number;
  components: SetComponentSpec[];
}

/**
 * Builds Delivery Note rows keeping KOOMPI MiniStation sets, KOOMPI Content Server sets,
 * and optional custom set segments separate from extra unique items.
 */
export function buildDeliveryNoteItems(params: {
  setCount?: number | null;
  setComponents?: SetComponentSpec[];
  serverSetCount?: number | null;
  serverSetComponents?: SetComponentSpec[];
  customSets?: CustomSetDeliveryGroup[];
  extraItems?: DeliveryNoteItemRow[];
}): DeliveryNoteItemRow[] {
  const rows: DeliveryNoteItemRow[] = [];
  const count = params.setCount ?? 0;
  const setComponents = params.setComponents ?? [];

  if (count > 0 && setComponents.length > 0) {
    const specLines: string[] = [];
    const miniPcs = setComponents.filter((c) => c.category === "MINI_PC");
    const monitors = setComponents.filter((c) => c.category === "MONITOR");
    const accessories = setComponents.filter(
      (c) => c.category !== "MINI_PC" && c.category !== "MONITOR",
    );

    if (miniPcs.length > 0) {
      specLines.push("Specifications:");
      for (const pc of miniPcs) {
        appendSpecBullets(specLines, pc);
      }
    }

    if (monitors.length > 0) {
      if (specLines.length > 0) specLines.push("");
      for (const mon of monitors) {
        specLines.push(mon.name);
        for (const token of parseSpecLines(mon.remarkLines)) {
          specLines.push(`- ${token}`);
        }
      }
    }

    if (accessories.length > 0) {
      if (specLines.length > 0) specLines.push("");
      specLines.push("Free accessories:");
      for (const acc of accessories) {
        const detail =
          acc.remarkLines.length > 0 ? ` (${acc.remarkLines.join(", ")})` : "";
        specLines.push(`- ${acc.name}${detail}`);
      }
    }

    const sizeLabel = detectMonitorSizeLabel(monitors);
    rows.push({
      name: sizeLabel
        ? `KOOMPI MiniStation (${sizeLabel})`
        : "KOOMPI MiniStation",
      qty: count,
      remarkLines: specLines,
    });
  }

  const serverCount = params.serverSetCount ?? 0;
  const serverComponents = params.serverSetComponents ?? [];
  if (serverCount > 0 && serverComponents.length > 0) {
    const serverLines: string[] = [];
    const serverUnits = serverComponents.filter(
      (c) =>
        c.category === "MINI_PC" ||
        (c.name.toLowerCase().includes("server") &&
          !c.name.toLowerCase().includes("router")),
    );
    const others = serverComponents.filter((c) => !serverUnits.includes(c));

    if (serverUnits.length > 0) {
      serverLines.push("Specifications:");
      for (const unit of serverUnits) {
        appendSpecBullets(serverLines, unit);
      }
    }
    if (others.length > 0) {
      if (serverLines.length > 0) serverLines.push("");
      if (serverUnits.length === 0) serverLines.push("Specifications:");
      for (const item of others) {
        serverLines.push(item.name);
        for (const token of parseSpecLines(item.remarkLines)) {
          serverLines.push(`- ${token}`);
        }
      }
    }

    rows.push({
      name: "KOOMPI Content Server",
      qty: serverCount,
      remarkLines: serverLines,
    });
  }

  for (const custom of params.customSets ?? []) {
    if (custom.setCount <= 0 || custom.components.length === 0) continue;
    const customLines: string[] = [];
    custom.components.forEach((comp, idx) => {
      if (idx === 0) {
        customLines.push("Specifications:");
        appendSpecBullets(customLines, comp);
      } else {
        customLines.push("");
        customLines.push(comp.name);
        for (const token of parseSpecLines(comp.remarkLines)) {
          customLines.push(`- ${token}`);
        }
      }
    });
    rows.push({
      name: custom.title,
      qty: custom.setCount,
      remarkLines: customLines,
    });
  }

  for (const extra of params.extraItems ?? []) {
    const tokens = parseSpecLines(extra.remarkLines);
    rows.push({
      name: extra.name,
      qty: extra.qty,
      remarkLines:
        tokens.length > 0
          ? ["Specifications:", ...tokens.map((token) => `- ${token}`)]
          : [],
    });
  }

  return rows;
}
