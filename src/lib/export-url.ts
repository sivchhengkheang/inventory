export type ExportType =
  | "stock"
  | "inventory"
  | "units"
  | "labs"
  | "allocations"
  | "movements"
  | "service";

export function buildExportHref(
  type: ExportType,
  searchParams?: { get(name: string): string | null } | null,
): string {
  const query = new URLSearchParams();
  query.set("type", type);
  if (searchParams) {
    for (const key of ["range", "from", "to"] as const) {
      const value = searchParams.get(key);
      if (value) query.set(key, value);
    }
  }
  return `/api/export?${query.toString()}`;
}
