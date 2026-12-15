import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { TicketDetailView } from "@/modules/service/components/ticket-detail-view";
import { getServiceTicketDetail } from "@/modules/service/ticket.service";

export const dynamic = "force-dynamic";

export default async function ServiceTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id } = await params;
  const data = await getServiceTicketDetail(id);
  if (!data) notFound();

  return (
    <TicketDetailView
      ticket={data.ticket}
      technicians={data.technicians}
      currentStaff={data.currentStaff}
      auditLogs={data.auditLogs}
      bulkSpareParts={data.bulkSpareParts}
      serializedSpareParts={data.serializedSpareParts}
      replacementCandidates={data.replacementCandidates}
    />
  );
}
