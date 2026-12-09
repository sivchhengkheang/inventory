import { getStockLevelsData } from "@/modules/inventory/ledger.service";
import { listFounders } from "@/modules/parties/parties.service";
import { prisma } from "@/lib/prisma";

export async function getReportsData() {
  const [stockData, founders, deployments, auditCount] = await Promise.all([
    getStockLevelsData(),
    listFounders(),
    prisma.deployment.findMany({
      include: {
        components: {
          select: {
            status: true,
            item: { select: { unitPrice: true } },
          },
        },
      },
    }),
    prisma.auditLog.count(),
  ]);

  const founderImpact = founders.map((f) => {
    const fDeps = deployments.filter((d) => d.founderId === f.id);
    const activeOut = fDeps.reduce(
      (sum, d) =>
        sum +
        d.components.filter(
          (c) => c.status === "DEPLOYED" || c.status === "IN_TRANSIT_OUT"
        ).length,
      0
    );
    const totalValue = fDeps.reduce(
      (sum, d) => sum + (d.totalAmount ? Number(d.totalAmount) : 0),
      0
    );
    return {
      id: f.id,
      name: f.name,
      organization: f.organization,
      deployments: f._count.deployments,
      stations: f._count.stations,
      totalComponents: f._count.components,
      activeOut,
      totalValue,
    };
  });

  return {
    reconciled: stockData.reconciled,
    skuMatrix: stockData.items.map((i) => ({
      id: i.id,
      sku: i.sku,
      name: i.name,
      category: i.category,
      trackingMode: i.trackingMode,
      hqQuantity: i.hqQuantity,
      schoolQuantity: i.schoolQuantity,
      repairQuantity: i.repairQuantity,
      scrappedQuantity: i.scrappedQuantity,
      unitPrice: i.unitPrice ? Number(i.unitPrice) : 0,
      hqValue: i.hqQuantity * (i.unitPrice ? Number(i.unitPrice) : 0),
    })),
    founderImpact,
    auditCount,
  };
}
