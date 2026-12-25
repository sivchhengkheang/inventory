import type {
  DeploymentPickMode,
  DiscountMode,
} from "@/modules/deployments/set-pricing";

export const DEPLOYMENT_DRAFT_STORAGE_KEY = "koompi:deployment-draft:v1";

export interface DeploymentDraftData {
  version: 1;
  updatedAt: string;
  step: number;
  allocationType: string;
  funderId: string;
  schoolId: string;
  labLocationId: string;
  recipientName: string;
  recipientPhone: string;
  handoverDate: string;
  warrantyMonths: string;
  notes: string;
  pickMode: DeploymentPickMode;
  includeMiniSet: boolean;
  includeServerSet: boolean;
  includeProjector: boolean;
  activeCustomSegmentIds: string[];
  setCountDraft: string;
  stationMiniPcSerials: string[];
  stationMonitorSerials: string[];
  setKeyboardItemId: string;
  setMousePadItemId: string;
  setUnitPriceDraft: string;
  serverSetCountDraft: string;
  serverSetMiniPcSerials: string[];
  serverSetRouterSerials: string[];
  serverSetRouterItemId: string;
  serverRouterPickMode: "SERIAL" | "BULK";
  serverSetPriceOverride: string | null;
  projectorSerials: string[];
  customSetCounts: Record<string, string>;
  customSlotSerials: Record<string, string[]>;
  customSlotBulkIds: Record<string, string>;
  customSetPriceOverrides: Record<string, string | null>;
  customItemBulkCounts: Record<string, Record<string, string>>;
  miniPcSerials: string[];
  monitorSerials: string[];
  extraSerials: string[];
  bulkCounts: Record<string, string>;
  productSaleCosts: Record<string, string>;
  discountMode: DiscountMode;
  discountDraft: string;
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNullableString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function asBoolean(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === "string" && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function asStringRecord(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === "string") out[k] = val;
  }
  return out;
}

function asNullableStringRecord(v: unknown): Record<string, string | null> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string | null> = {};
  for (const [k, val] of Object.entries(v)) {
    if (val === null || typeof val === "string") out[k] = val;
  }
  return out;
}

function asStringArrayRecord(v: unknown): Record<string, string[]> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, val] of Object.entries(v)) {
    const arr = asStringArray(val);
    if (arr.length > 0) out[k] = arr;
  }
  return out;
}

function asNestedStringRecord(
  v: unknown
): Record<string, Record<string, string>> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, Record<string, string>> = {};
  for (const [k, val] of Object.entries(v)) {
    const inner = asStringRecord(val);
    if (Object.keys(inner).length > 0) out[k] = inner;
  }
  return out;
}

export function parseDeploymentDraft(
  raw: string | null | undefined
): DeploymentDraftData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
      return null;
    }
    const rawStep =
      typeof parsed.step === "number" && Number.isFinite(parsed.step)
        ? Math.min(3, Math.max(1, Math.floor(parsed.step)))
        : 1;
    const rawPickMode = parsed.pickMode;
    const pickMode: DeploymentPickMode =
      rawPickMode === "UNIQUE" ||
      rawPickMode === "SET" ||
      rawPickMode === "SET_AND_UNIQUE"
        ? rawPickMode
        : "UNIQUE";
    const routerPickMode =
      parsed.serverRouterPickMode === "SERIAL" ||
      parsed.serverRouterPickMode === "BULK"
        ? parsed.serverRouterPickMode
        : "SERIAL";
    const discountMode: DiscountMode =
      parsed.discountMode === "PERCENT" ? "PERCENT" : "FIXED";

    return {
      version: 1,
      updatedAt: asString(parsed.updatedAt, new Date().toISOString()),
      step: rawStep,
      allocationType: asString(parsed.allocationType, "SCHOOL"),
      funderId: asString(parsed.funderId),
      schoolId: asString(parsed.schoolId),
      labLocationId: asString(parsed.labLocationId),
      recipientName: asString(parsed.recipientName),
      recipientPhone: asString(parsed.recipientPhone),
      handoverDate: asString(parsed.handoverDate),
      warrantyMonths: asString(parsed.warrantyMonths, "12"),
      notes: asString(parsed.notes),
      pickMode,
      includeMiniSet: asBoolean(parsed.includeMiniSet, true),
      includeServerSet: asBoolean(parsed.includeServerSet, false),
      includeProjector: asBoolean(parsed.includeProjector, false),
      activeCustomSegmentIds: asStringArray(parsed.activeCustomSegmentIds),
      setCountDraft: asString(parsed.setCountDraft, "1"),
      stationMiniPcSerials: asStringArray(parsed.stationMiniPcSerials),
      stationMonitorSerials: asStringArray(parsed.stationMonitorSerials),
      setKeyboardItemId: asString(parsed.setKeyboardItemId),
      setMousePadItemId: asString(parsed.setMousePadItemId),
      setUnitPriceDraft: asString(parsed.setUnitPriceDraft),
      serverSetCountDraft: asString(parsed.serverSetCountDraft, "1"),
      serverSetMiniPcSerials: asStringArray(parsed.serverSetMiniPcSerials),
      serverSetRouterSerials: asStringArray(parsed.serverSetRouterSerials),
      serverSetRouterItemId: asString(parsed.serverSetRouterItemId),
      serverRouterPickMode: routerPickMode,
      serverSetPriceOverride: asNullableString(parsed.serverSetPriceOverride),
      projectorSerials: asStringArray(parsed.projectorSerials),
      customSetCounts: asStringRecord(parsed.customSetCounts),
      customSlotSerials: asStringArrayRecord(parsed.customSlotSerials),
      customSlotBulkIds: asStringRecord(parsed.customSlotBulkIds),
      customSetPriceOverrides: asNullableStringRecord(
        parsed.customSetPriceOverrides
      ),
      customItemBulkCounts: asNestedStringRecord(parsed.customItemBulkCounts),
      miniPcSerials: asStringArray(parsed.miniPcSerials),
      monitorSerials: asStringArray(parsed.monitorSerials),
      extraSerials: asStringArray(parsed.extraSerials),
      bulkCounts: asStringRecord(parsed.bulkCounts),
      productSaleCosts: asStringRecord(parsed.productSaleCosts),
      discountMode,
      discountDraft: asString(parsed.discountDraft),
    };
  } catch {
    return null;
  }
}

export function reconcileDraftSerials(
  serials: string[],
  validSerialSet: Set<string>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const sn of serials) {
    if (validSerialSet.has(sn) && !seen.has(sn)) {
      seen.add(sn);
      out.push(sn);
    }
  }
  return out;
}

export function reconcileDraftBulkCounts(
  counts: Record<string, string>,
  validBulkById: Map<string, number>
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [itemId, raw] of Object.entries(counts)) {
    const maxQty = validBulkById.get(itemId);
    if (maxQty === undefined || maxQty <= 0) continue;
    const qty = Math.floor(Number(raw) || 0);
    if (qty > 0) {
      next[itemId] = String(Math.min(qty, maxQty));
    }
  }
  return next;
}

export function countDraftSelectedSerialsAndBulk(
  draft: Pick<
    DeploymentDraftData,
    | "stationMiniPcSerials"
    | "stationMonitorSerials"
    | "serverSetMiniPcSerials"
    | "serverSetRouterSerials"
    | "projectorSerials"
    | "customSlotSerials"
    | "customItemBulkCounts"
    | "miniPcSerials"
    | "monitorSerials"
    | "extraSerials"
    | "bulkCounts"
  >
): number {
  const serialCount =
    draft.stationMiniPcSerials.length +
    draft.stationMonitorSerials.length +
    draft.serverSetMiniPcSerials.length +
    draft.serverSetRouterSerials.length +
    draft.projectorSerials.length +
    Object.values(draft.customSlotSerials).reduce(
      (sum, arr) => sum + arr.length,
      0
    ) +
    draft.miniPcSerials.length +
    draft.monitorSerials.length +
    draft.extraSerials.length;

  const bulkCount =
    Object.values(draft.bulkCounts).reduce(
      (sum, q) => sum + Math.max(0, Math.floor(Number(q) || 0)),
      0
    ) +
    Object.values(draft.customItemBulkCounts).reduce(
      (sum, map) =>
        sum +
        Object.values(map).reduce(
          (inner, q) => inner + Math.max(0, Math.floor(Number(q) || 0)),
          0
        ),
      0
    );

  return serialCount + bulkCount;
}
