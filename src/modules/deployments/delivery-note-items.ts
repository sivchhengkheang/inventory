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

/**
 * Builds Delivery Note rows keeping KOOMPI MiniStation sets separate from extra unique items.
 */
export function buildDeliveryNoteItems(params: {
  setCount?: number | null;
  setComponents?: SetComponentSpec[];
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
        specLines.push(`- ${pc.name}`);
        for (const token of parseSpecLines(pc.remarkLines)) {
          specLines.push(`- ${token}`);
        }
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
