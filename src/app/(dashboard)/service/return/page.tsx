import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { ServiceStepQueue } from "@/modules/service/components/service-step-queue";
import { getServiceStepWorkspace } from "@/modules/service/ticket.service";

export const dynamic = "force-dynamic";

export default async function ServiceReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ ticket?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [data, params] = await Promise.all([
    getServiceStepWorkspace("RETURN"),
    searchParams,
  ]);
  return (
    <ServiceStepQueue
      stage="RETURN"
      tickets={data.tickets}
      initialTicketId={params.ticket}
      stepCounts={data.stepCounts}
      technicians={data.technicians}
      currentStaff={data.currentStaff}
    />
  );
}
