export const STOCK_IN_DRAFT_STORAGE_KEY = "koompi:stock-in-draft:v1";

export interface StockInDraftData {
  version: 1;
  updatedAt: string;
  itemId: string;
  categoryCode: string;
  brand: string;
  model: string;
  unitPrice: string;
  saleCost: string;
  unitCost: string;
  quantity: string;
  locationId: string;
  supplierId: string;
  note: string;
  specs: string;
  showExtraDetails: boolean;
  serialPrefix: string;
  serialList: string[];
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asBoolean(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function asSerialArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== "string") continue;
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function buildStockInDraftHash(
  draft: Omit<StockInDraftData, "updatedAt"> & { updatedAt?: string }
): string {
  return JSON.stringify({ ...draft, updatedAt: "" });
}

export function parseStockInDraft(
  raw: string | null | undefined
): StockInDraftData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
      return null;
    }

    return {
      version: 1,
      updatedAt: asString(parsed.updatedAt, new Date().toISOString()),
      itemId: asString(parsed.itemId),
      categoryCode: asString(parsed.categoryCode),
      brand: asString(parsed.brand),
      model: asString(parsed.model),
      unitPrice: asString(parsed.unitPrice),
      saleCost: asString(parsed.saleCost),
      unitCost: asString(parsed.unitCost),
      quantity: asString(parsed.quantity, "1"),
      locationId: asString(parsed.locationId),
      supplierId: asString(parsed.supplierId),
      note: asString(parsed.note),
      specs: asString(parsed.specs),
      showExtraDetails: asBoolean(parsed.showExtraDetails, false),
      serialPrefix: asString(parsed.serialPrefix),
      serialList: asSerialArray(parsed.serialList),
    };
  } catch {
    return null;
  }
}

export function hasStockInDraftContent(
  draft: Pick<
    StockInDraftData,
    "serialList" | "quantity" | "note" | "unitCost" | "showExtraDetails"
  >
): boolean {
  if (draft.serialList.length > 0) return true;
  if (draft.note.trim().length > 0) return true;
  if (draft.showExtraDetails) return true;
  const qty = Math.floor(Number(draft.quantity) || 0);
  if (qty > 1) return true;
  return false;
}
