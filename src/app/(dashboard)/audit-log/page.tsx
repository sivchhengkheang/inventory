import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";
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

  const [movements, logs, locations, schools, items, funders] =
    await Promise.all([
      listStockMovements(dateFilter),
      listAuditLogs({ limit: 300, dateFilter }),
      prisma.location.findMany({ select: { id: true, name: true } }),
      prisma.school.findMany({ select: { id: true, name: true } }),
      prisma.itemCatalog.findMany({ select: { id: true, name: true } }),
      prisma.funder.findMany({ select: { id: true, name: true } }),
    ]);

  const entityNames: Record<string, string> = {};
  for (const row of [...locations, ...schools, ...items, ...funders]) {
    entityNames[row.id] = row.name;
  }

  return (
    <UnifiedLogView
      movements={movements}
      logs={logs}
      entityNames={entityNames}
      initialTab={params.tab}
      initialQuery={params.q}
      initialEntity={params.entity}
    />
  );
}
