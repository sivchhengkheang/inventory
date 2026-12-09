import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StockListsView } from "@/modules/settings/components/stock-lists-view";
import { listStockListsData } from "@/modules/settings/settings.service";

export const dynamic = "force-dynamic";

export default async function SettingsStockListsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [{ tab }, data] = await Promise.all([
    searchParams,
    listStockListsData(),
  ]);

  return (
    <StockListsView
      items={data.items}
      categories={data.categories}
      brands={data.brands}
      units={data.units}
      locations={data.locations}
      initialTab={tab}
    />
  );
}
