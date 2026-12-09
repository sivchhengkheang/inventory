import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StocktakeView } from "@/modules/inventory/components/stocktake-view";
import { getStocktakePageData } from "@/modules/inventory/stocktake.service";

export const dynamic = "force-dynamic";

export default async function StocktakePage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const data = await getStocktakePageData();
  return (
    <StocktakeView
      locations={data.locations}
      bulkItems={data.bulkItems}
      expectedSerials={data.expectedSerials}
      recentSessions={data.recentSessions}
    />
  );
}
