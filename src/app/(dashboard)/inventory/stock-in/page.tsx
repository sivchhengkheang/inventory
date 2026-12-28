import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StockInView } from "@/modules/inventory/components/stock-in-view";
import { getStockInFormData } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function StockInPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [{ category }, data] = await Promise.all([
    searchParams,
    getStockInFormData(),
  ]);

  return (
    <StockInView
      balances={data.balances}
      items={data.items}
      locations={data.locations}
      suppliers={data.suppliers}
      existingSerials={data.existingSerials}
      lookups={data.lookups}
      initialCategory={category}
    />
  );
}
