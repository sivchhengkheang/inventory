import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { ReportsView } from "@/modules/reports/components/reports-view";
import { getReportsData } from "@/modules/reports/reports.service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const data = await getReportsData();
  return (
    <ReportsView
      reconciled={data.reconciled}
      skuMatrix={data.skuMatrix}
      funderImpact={data.funderImpact}
      yearlyDeployments={data.yearlyDeployments}
      auditCount={data.auditCount}
    />
  );
}
