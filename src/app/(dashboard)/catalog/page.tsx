import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { listCatalogItems } from "@/modules/catalog/catalog.service";
import { CatalogView } from "@/modules/catalog/components/catalog-view";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const data = await listCatalogItems();
  return <CatalogView items={data.items} />;
}
