import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { LocationsView } from "@/modules/settings/components/locations-view";
import { listStockListsData } from "@/modules/settings/settings.service";

export const dynamic = "force-dynamic";

export default async function SettingsLocationsPage({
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
    <LocationsView
      locations={data.locations}
      locationTypes={data.locationTypes}
      initialTab={tab}
    />
  );
}
