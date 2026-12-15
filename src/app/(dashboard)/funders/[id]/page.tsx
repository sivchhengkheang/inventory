import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { FunderDetailView } from "@/modules/parties/components/funder-detail-view";
import { getFunderDetail } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function FunderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id } = await params;
  const funder = await getFunderDetail(id);
  if (!funder) notFound();

  const serializedFunder = {
    ...funder,
    deployments: funder.deployments.map((d) => ({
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
    components: funder.components.map((c) => ({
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

  return <FunderDetailView funder={serializedFunder} />;
}
