export type DeploymentSegmentTypeValue = "ITEM" | "SET";
export type SegmentSlotMatchTypeValue = "CATEGORY" | "ITEM";

export interface DeploymentSegmentSlotRecord {
  id: string;
  label: string;
  matchType: SegmentSlotMatchTypeValue;
  matchValue: string;
  quantityPerSet: number;
  sortOrder: number;
}

export interface DeploymentSegmentRecord {
  id: string;
  name: string;
  deliveryTitle: string;
  segmentType: DeploymentSegmentTypeValue;
  defaultSetPrice: string | null;
  active: boolean;
  sortOrder: number;
  slots: DeploymentSegmentSlotRecord[];
  usedCount?: number;
}

/** Checks whether a catalog item matches a custom segment slot rule. */
export function slotMatchesCatalogItem(
  slot: Pick<DeploymentSegmentSlotRecord, "matchType" | "matchValue">,
  item: {
    id?: string;
    category: string;
    categoryLabel?: string | null;
  },
): boolean {
  const target = slot.matchValue.trim();
  if (!target) return false;
  if (slot.matchType === "ITEM") {
    return item.id === target;
  }
  const normalizedTarget = target.toLowerCase();
  return (
    item.category.toLowerCase() === normalizedTarget ||
    (item.categoryLabel ? item.categoryLabel.toLowerCase() === normalizedTarget : false)
  );
}
