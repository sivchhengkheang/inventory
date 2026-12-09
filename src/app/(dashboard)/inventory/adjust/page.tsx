import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { AdjustBulkView } from "@/modules/inventory/components/adjust-bulk-view";
import { getAdjustBulkFormData } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function AdjustBulkPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const data = await getAdjustBulkFormData();
  return (
    <AdjustBulkView
      items={data.items}
      locations={data.locations}
      balances={data.balances}
    />
  );
}
