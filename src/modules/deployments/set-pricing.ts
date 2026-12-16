export type DeploymentPickMode = "UNIQUE" | "SET" | "SET_AND_UNIQUE";
export type DiscountMode = "FIXED" | "PERCENT";

export const DEFAULT_SET_UNIT_PRICE = "450.00";

/** Computes a validated dollar discount from either fixed dollar or percentage input. */
export function resolveDiscountAmount(params: {
  subtotal: number;
  mode: DiscountMode;
  rawValue: string;
}): { valid: boolean; discountAmount: number; error?: string } {
  const trimmed = params.rawValue.trim();
  if (!trimmed) {
    return { valid: true, discountAmount: 0 };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, discountAmount: 0, error: "Invalid discount value" };
  }
  if (params.mode === "PERCENT") {
    if (num > 100) {
      return {
        valid: false,
        discountAmount: 0,
        error: "Percent discount cannot exceed 100%",
      };
    }
    const pctAmount = Math.round(params.subtotal * (num / 100) * 100) / 100;
    return {
      valid: true,
      discountAmount: Math.min(params.subtotal, pctAmount),
    };
  }
  const rounded = Math.round(num * 100) / 100;
  return {
    valid: true,
    discountAmount: Math.min(params.subtotal, rounded),
  };
}

/** Computes net deployment total from set pricing, content server sets, custom sets, extra unique items, and discount. */
export function computeDeploymentTotals(params: {
  setCount: number;
  setUnitPrice: number | null;
  serverSetCount?: number;
  serverSetUnitPrice?: number | null;
  customSets?: Array<{ setCount: number; setUnitPrice: number | null }>;
  extraSaleSubtotal: number;
  discountAmount: number;
}): {
  setSubtotal: number;
  serverSetSubtotal: number;
  customSetsSubtotal: number;
  grossSubtotal: number;
  appliedDiscount: number;
  netTotal: number;
} {
  const setSubtotal =
    params.setCount > 0 && params.setUnitPrice !== null
      ? Math.round(params.setCount * params.setUnitPrice * 100) / 100
      : 0;
  const serverCount = params.serverSetCount ?? 0;
  const serverPrice = params.serverSetUnitPrice ?? null;
  const serverSetSubtotal =
    serverCount > 0 && serverPrice !== null
      ? Math.round(serverCount * serverPrice * 100) / 100
      : 0;
  const customSetsSubtotal =
    Math.round(
      (params.customSets ?? []).reduce(
        (sum, cs) =>
          sum +
          (cs.setCount > 0 && cs.setUnitPrice !== null
            ? cs.setCount * cs.setUnitPrice
            : 0),
        0,
      ) * 100,
    ) / 100;
  const grossSubtotal =
    Math.round(
      (setSubtotal +
        serverSetSubtotal +
        customSetsSubtotal +
        params.extraSaleSubtotal) *
        100,
    ) / 100;
  const appliedDiscount = Math.min(
    grossSubtotal,
    Math.max(0, Math.round(params.discountAmount * 100) / 100),
  );
  const netTotal = Math.max(
    0,
    Math.round((grossSubtotal - appliedDiscount) * 100) / 100,
  );
  return {
    setSubtotal,
    serverSetSubtotal,
    customSetsSubtotal,
    grossSubtotal,
    appliedDiscount,
    netTotal,
  };
}
