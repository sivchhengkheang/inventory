export const ITEM_CATEGORY_META: Array<{
  value: string;
  label: string;
}> = [
  { value: "MINI_PC", label: "Mini PC" },
  { value: "MONITOR", label: "Monitor" },
  { value: "KEYBOARD", label: "Keyboard & Mouse Set" },
  { value: "MOUSE_PAD", label: "Mouse Pad" },
  { value: "SPARE_PART", label: "Spare Part" },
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

/** Derive a short uppercase code from a school or location name (e.g. "Hun Sen Saang Height School" -> "HSSHS"). */
export function buildBaseCodeFromName(
  name: string,
  fallbackPrefix = "ITEM"
): string {
  const words = name
    .trim()
    .replace(/[^A-Za-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    const initials = words
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 8);
    if (initials.length >= 2) return initials;
  }

  if (words.length === 1) {
    const single = words[0].toUpperCase().slice(0, 10);
    if (single.length >= 2) return single;
  }

  return fallbackPrefix;
}

/** Find a unique code by appending -2, -3, ... when the base code already exists. */
export async function resolveUniqueCode(
  baseCode: string,
  exists: (candidate: string) => Promise<boolean>
): Promise<string> {
  if (!(await exists(baseCode))) {
    return baseCode;
  }
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${baseCode}-${n}`;
    if (!(await exists(candidate))) {
      return candidate;
    }
  }
  return `${baseCode}-${Date.now().toString(36).toUpperCase()}`;
}
