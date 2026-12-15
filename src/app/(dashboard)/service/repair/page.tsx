import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { ServiceStepQueue } from "@/modules/service/components/service-step-queue";
import { getServiceStepWorkspace } from "@/modules/service/ticket.service";

export const dynamic = "force-dynamic";

export default async function ServiceRepairPage({
  searchParams,
}: {
  searchParams: Promise<{ ticket?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [data, params] = await Promise.all([
    getServiceStepWorkspace("REPAIR"),
    searchParams,
  ]);
  return (
    <ServiceStepQueue
      stage="REPAIR"
      tickets={data.tickets}
      initialTicketId={params.ticket}
      stepCounts={data.stepCounts}
      technicians={data.technicians}
      currentStaff={data.currentStaff}
      bulkSpareParts={data.bulkSpareParts}
      serializedSpareParts={data.serializedSpareParts}
      replacementCandidates={data.replacementCandidates}
    />
  );
}
