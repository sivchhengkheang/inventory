import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { PurchasingView } from "@/modules/purchasing/components/purchasing-view";
import { getPurchasingPageData } from "@/modules/purchasing/purchasing.service";

export const dynamic = "force-dynamic";

export default async function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<{ skuId?: string; tab?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { skuId, tab } = await searchParams;
  const data = await getPurchasingPageData();

  return (
    <PurchasingView
      orders={data.orders}
      catalogItems={data.catalogItems}
      locations={data.locations}
      suppliers={data.suppliers}
      existingSerials={data.existingSerials}
      initialSkuId={skuId}
      initialTab={tab === "suppliers" ? "suppliers" : "orders"}
    />
  );
}
