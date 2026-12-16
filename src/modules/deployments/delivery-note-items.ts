import type { DeliveryNoteItemRow } from "@/components/shared/delivery-note-sheet";
import { parseSpecLines } from "@/lib/spec-lines";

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
