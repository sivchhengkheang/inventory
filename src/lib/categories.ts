export const ITEM_CATEGORY_META: Array<{
  value: string;
  label: string;
}> = [
  { value: "MINI_PC", label: "Mini PC" },
  { value: "MONITOR", label: "Monitor" },
  { value: "KEYBOARD", label: "Keyboard" },
  { value: "MOUSE_PAD", label: "Mouse Pad" },
];

export function formatCategoryLabel(category: string): string {
  const known = ITEM_CATEGORY_META.find((c) => c.value === category);
  if (known) return known.label;
  return category
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function normalizeCategoryCode(label: string): string {
  const normalized = label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "OTHER";
}
