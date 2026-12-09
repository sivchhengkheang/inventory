import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured } from "@/lib/prisma";
import { LedgerView } from "@/modules/inventory/components/ledger-view";
import { listStockMovements } from "@/modules/inventory/ledger.service";

export const dynamic = "force-dynamic";

export default async function InventoryLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const params = await searchParams;
  const dateFilter = toPrismaDateFilter(resolveDateRange(params));
  const movements = await listStockMovements(dateFilter);
  return <LedgerView movements={movements} />;
}
