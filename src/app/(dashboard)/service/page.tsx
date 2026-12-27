import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured } from "@/lib/prisma";
import { ServiceBoard } from "@/modules/service/components/service-board";
import {
  getServiceStepCounts,
  listServiceTickets,
} from "@/modules/service/ticket.service";

export const dynamic = "force-dynamic";

export default async function ServicePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const params = await searchParams;
  const dateFilter = toPrismaDateFilter(resolveDateRange(params));
  const [tickets, stepCounts] = await Promise.all([
    listServiceTickets(dateFilter),
    getServiceStepCounts(dateFilter),
  ]);
  return <ServiceBoard tickets={tickets} stepCounts={stepCounts} />;
}
