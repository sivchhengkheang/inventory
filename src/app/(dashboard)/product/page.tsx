import { redirect } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StockListsView } from "@/modules/settings/components/stock-lists-view";
import { listStockListsData } from "@/modules/settings/settings.service";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab === "locations") {
    redirect("/locations");
  }
  if (tab === "location-types") {
    redirect("/locations?tab=types");
  }

  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const data = await listStockListsData();

  return (
    <StockListsView
      items={data.items}
      categories={data.categories}
      brands={data.brands}
      units={data.units}
      segments={data.segments}
      suppliers={data.suppliers}
      initialTab={tab}
    />
  );
}
