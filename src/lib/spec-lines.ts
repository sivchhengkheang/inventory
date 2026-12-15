/** Splits newline- or " - "-delimited specifications into unique clean lines. */
export function parseSpecLines(
  input: string | Array<string | null | undefined> | null | undefined,
): string[] {
  if (!input) return [];
  const rawList = Array.isArray(input) ? input : [input];
  const tokens: string[] = [];
  const seen = new Set<string>();

  for (const raw of rawList) {
    if (!raw) continue;
    for (const part of raw.split(/\r?\n|\s+-\s+/)) {
      const clean = part.trim().replace(/^-\s+/, "").trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      tokens.push(clean);
    }
  }

  return tokens;
}

/** Serializes edited specification rows as newline-separated text for storage. */
export function serializeSpecLines(lines: string[]): string {
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim().replace(/^-\s+/, "").trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
  }

  return clean.join("\n");
}

/** Hydrates a unified Specifications value from legacy hardware fields plus `specs`. */
export function buildItemSpecsValue(item: {
  cpu?: string | null;
  ram?: string | null;
  storage?: string | null;
  os?: string | null;
  specs?: string | null;
}): string {
  const existingLines = parseSpecLines(item.specs);
  const hasPrefix = (prefix: string) =>
    existingLines.some((line) =>
      line.toLowerCase().startsWith(`${prefix.toLowerCase()}:`),
    );

  const merged: string[] = [];
  if (item.cpu?.trim() && !hasPrefix("CPU")) {
    merged.push(`CPU: ${item.cpu.trim()}`);
  }
  if (item.ram?.trim() && !hasPrefix("RAM")) {
    merged.push(`RAM: ${item.ram.trim()}`);
  }
  if (item.storage?.trim() && !hasPrefix("Storage")) {
    merged.push(`Storage: ${item.storage.trim()}`);
  }
  if (item.os?.trim() && !hasPrefix("OS")) {
    merged.push(`OS: ${item.os.trim()}`);
  }

  return serializeSpecLines([...merged, ...existingLines]);
}

/** Extracts labeled CPU/RAM/Storage/OS fields from unified specification lines. */
export function extractSpecMetaFields(specsText: string): {
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  os: string | null;
} {
  let cpu: string | null = null;
  let ram: string | null = null;
  let storage: string | null = null;
  let os: string | null = null;

  for (const line of parseSpecLines(specsText)) {
    const match = line.match(/^(cpu|ram|storage|os)\s*:\s*(.+)$/i);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    if (!val) continue;
    if (key === "cpu" && !cpu) cpu = val;
    else if (key === "ram" && !ram) ram = val;
    else if (key === "storage" && !storage) storage = val;
    else if (key === "os" && !os) os = val;
  }

  return { cpu, ram, storage, os };
}

/** Formats a catalog/unit model string as `Model: <value>` unless already prefixed. */
export function formatModelSpec(
  model: string | null | undefined,
): string | null {
  const clean = model?.trim();
  if (!clean) return null;
  return /^model\s*:/i.test(clean) ? clean : `Model: ${clean}`;
}
