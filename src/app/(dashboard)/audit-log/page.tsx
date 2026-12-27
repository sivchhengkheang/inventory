import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured } from "@/lib/prisma";
import { listAuditLogs } from "@/modules/audit/audit.service";
import { UnifiedLogView } from "@/modules/audit/components/unified-log-view";
import { listStockMovements } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    q?: string;
    entity?: string;
    range?: string;
    from?: string;
    to?: string;
  }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const params = await searchParams;
  const dateFilter = toPrismaDateFilter(resolveDateRange(params));

  const [movements, logs] = await Promise.all([
    listStockMovements(dateFilter),
    listAuditLogs({ limit: 300, dateFilter }),
  ]);

  return (
    <UnifiedLogView
      movements={movements}
      logs={logs}
      initialTab={params.tab}
      initialQuery={params.q}
      initialEntity={params.entity}
    />
  );
}
