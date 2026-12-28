import { redirect } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StockLevelsView } from "@/modules/inventory/components/stock-levels-view";
import { getStockLevelsData } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    category?: string;
    status?: string;
    lowStock?: string;
  }>;
}) {
  const { tab, category, status, lowStock } = await searchParams;
  if (tab === "stock-in") redirect("/inventory/stock-in");
  if (tab === "ledger") redirect("/audit-log?tab=movements");
  if (tab === "adjust") redirect("/inventory/adjust");

  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const initialStatus =
    status === "IN_STOCK" || status === "DEPLOYED" || status === "IN_REPAIR"
      ? status
      : "ALL";
  const initialLowStock = lowStock === "1" || lowStock === "true";

  const data = await getStockLevelsData();
  return (
    <StockLevelsView
      items={data.items}
      categoryTotals={data.categoryTotals}
      locations={data.locations}
      batchLocations={data.batchLocations}
      initialCategory={category ?? "ALL"}
      initialStatus={initialStatus}
      initialLowStock={initialLowStock}
      reconciled={data.reconciled}
    />
  );
}
