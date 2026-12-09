import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured } from "@/lib/prisma";
import { DeploymentsView } from "@/modules/deployments/components/deployments-view";
import { listDeployments } from "@/modules/deployments/deploy.service";

export const dynamic = "force-dynamic";

export default async function DeploymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const params = await searchParams;
  const dateFilter = toPrismaDateFilter(resolveDateRange(params));
  const deployments = await listDeployments(dateFilter);

  return <DeploymentsView deployments={deployments} />;
}
