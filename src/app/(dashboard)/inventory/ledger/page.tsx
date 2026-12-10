import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function InventoryLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams({ tab: "movements" });
  if (params.range) qs.set("range", params.range);
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  redirect(`/settings/audit?${qs.toString()}`);
}
