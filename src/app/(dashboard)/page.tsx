import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured } from "@/lib/prisma";
import { OverviewView } from "@/modules/overview/components/overview-view";
import { getOverviewData } from "@/modules/overview/overview.service";

export const dynamic = "force-dynamic";

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const params = await searchParams;
  const resolved = resolveDateRange(params);
  const dateFilter = toPrismaDateFilter(resolved);
  const data = await getOverviewData(dateFilter, resolved);

  return (
    <OverviewView
      rangeLabel={resolved.label}
      serverNow={data.serverNow}
      stats={data.stats}
      pendingInspection={data.pendingInspection}
      needSchoolNotice={data.needSchoolNotice}
      lowStockSkus={data.lowStockSkus}
      recentMovements={data.recentMovements}
      schoolHealth={data.schoolHealth}
      categoryBreakdown={data.categoryBreakdown}
      movementTrend={data.movementTrend}
      yearlyDeployments={data.yearlyDeployments}
    />
  );
}
