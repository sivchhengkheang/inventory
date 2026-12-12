import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { FounderDetailView } from "@/modules/parties/components/founder-detail-view";
import { getFounderDetail } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function FounderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id } = await params;
  const founder = await getFounderDetail(id);
  if (!founder) notFound();

  const serializedFounder = {
    ...founder,
    deployments: founder.deployments.map((d) => ({
      ...d,
      unitPrice: d.unitPrice ? d.unitPrice.toString() : null,
      totalAmount: d.totalAmount ? d.totalAmount.toString() : null,
      components: d.components.map((c) => ({
        ...c,
        item: {
          ...c.item,
          unitPrice: c.item.unitPrice ? c.item.unitPrice.toString() : null,
        },
      })),
    })),
    components: founder.components.map((c) => ({
      ...c,
      unitCost: c.unitCost ? c.unitCost.toString() : null,
      purchasePrice: c.purchasePrice ? c.purchasePrice.toString() : null,
      saleCost: c.saleCost ? c.saleCost.toString() : null,
      item: {
        ...c.item,
        unitPrice: c.item.unitPrice ? c.item.unitPrice.toString() : null,
      },
    })),
  };

  return <FounderDetailView founder={serializedFounder} />;
}
