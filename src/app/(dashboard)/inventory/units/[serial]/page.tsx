import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { UnitDetailView } from "@/modules/inventory/components/unit-detail-view";
import { getComponentBySerialOrId } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function InventoryUnitDetailPage({
  params,
}: {
  params: Promise<{ serial: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { serial } = await params;
  const unit = await getComponentBySerialOrId(serial);
  if (!unit) notFound();

  return <UnitDetailView unit={unit} backHref="/inventory" />;
}
