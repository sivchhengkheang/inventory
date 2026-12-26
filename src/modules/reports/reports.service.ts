import { getStockLevelsData } from "@/modules/inventory/ledger.service";
import { listFunders } from "@/modules/parties/parties.service";
import { prisma } from "@/lib/prisma";
import { summarizeDeploymentsByYear } from "@/lib/year-group";

export async function getReportsData() {
  const [stockData, funders, deployments, auditCount] = await Promise.all([
    getStockLevelsData(),
    listFunders(),
    prisma.deployment.findMany({
      where: { cancelledAt: null },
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

  const yearlyDeployments = summarizeDeploymentsByYear(
    deployments.map((d) => ({
      handoverDate: d.handoverDate,
      allocationType: d.allocationType,
      stationCount: d.stationCount,
      setCount: d.setCount,
      serverSetCount: d.serverSetCount,
      componentsCount: d.components.length,
      totalAmount: d.totalAmount,
      cancelledAt: d.cancelledAt,
    })),
  );

  const funderImpact = funders.map((f) => {
    const fDeps = deployments.filter((d) => d.funderId === f.id);
    const activeOut = fDeps.reduce(
      (sum, d) =>
        sum +
        d.components.filter(
          (c) => c.status === "DEPLOYED" || c.status === "IN_TRANSIT_OUT",
        ).length,
      0,
    );
    const totalValue = fDeps.reduce(
      (sum, d) => sum + (d.totalAmount ? Number(d.totalAmount) : 0),
      0,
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
    skuMatrix: stockData.items.map((i) => {
      const hasDeployed = i.schoolQuantity > 0;
      const buyPrice = i.unitPrice ? Number(i.unitPrice) : 0;
      let saleCost: number | null = i.saleCost ? Number(i.saleCost) : null;
      let profitLoss: number | null = null;

      if (hasDeployed) {
        if (i.trackingMode === "SERIALIZED") {
          let sumPl = 0;
          let countPl = 0;
          for (const c of i.components) {
            if (!c.isDeployed || c.saleCost === null) continue;
            const unitBuy = c.unitPrice ? Number(c.unitPrice) : buyPrice;
            const unitSale = Number(c.saleCost);
            if (saleCost === null) saleCost = unitSale;
            sumPl += unitSale - unitBuy;
            countPl += 1;
          }
          profitLoss = countPl > 0 ? sumPl : null;
        } else if (saleCost !== null && i.unitPrice !== null) {
          profitLoss = (saleCost - buyPrice) * i.schoolQuantity;
        }
      }

      return {
        id: i.id,
        name: i.name,
        category: i.category,
        trackingMode: i.trackingMode,
        hqQuantity: i.hqQuantity,
        schoolQuantity: i.schoolQuantity,
        repairQuantity: i.repairQuantity,
        scrappedQuantity: i.scrappedQuantity,
        unitPrice: buyPrice,
        saleCost,
        profitLoss,
        hqValue: i.hqQuantity * buyPrice,
      };
    }),
    funderImpact,
    yearlyDeployments,
    auditCount,
  };
}
