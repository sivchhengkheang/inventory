import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { CollectFaultyForm } from "@/modules/service/components/collect-faulty-form";
import { getCollectFormData } from "@/modules/service/ticket.service";

export const dynamic = "force-dynamic";

export default async function NewServiceTicketPage({
  searchParams,
}: {
  searchParams: Promise<{ componentId?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [{ componentId }, { components, otherUnits, technicians, currentStaff }] =
    await Promise.all([searchParams, getCollectFormData()]);

  return (
    <CollectFaultyForm
      components={components}
      otherUnits={otherUnits}
      technicians={technicians}
      currentStaff={currentStaff}
      initialComponentId={componentId}
    />
  );
}
