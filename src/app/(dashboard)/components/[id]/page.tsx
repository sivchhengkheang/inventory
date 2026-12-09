import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { UnitDetailView } from "@/modules/inventory/components/unit-detail-view";
import { getComponentTimeline } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function ComponentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id } = await params;
  const unit = await getComponentTimeline(id);
  if (!unit) notFound();

  return <UnitDetailView unit={unit} backHref="/components" />;
}
