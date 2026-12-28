import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { LocationsView } from "@/modules/settings/components/locations-view";
import { listStockListsData } from "@/modules/settings/settings.service";

export const dynamic = "force-dynamic";

export default async function LocationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; create?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [{ tab, create }, data] = await Promise.all([
    searchParams,
    listStockListsData(),
  ]);

  return (
    <LocationsView
      locations={data.locations}
      locationTypes={data.locationTypes}
      initialTab={tab}
      initialCreate={create}
    />
  );
}
