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

  const [{ componentId }, components] = await Promise.all([
    searchParams,
    getCollectFormData(),
  ]);

  if (components.length === 0) {
    return (
      <div className="rounded-md border bg-white p-6 text-xs text-muted-foreground">
        No deployed components found at schools.
      </div>
    );
  }

  return (
    <CollectFaultyForm
      components={components}
      initialComponentId={componentId}
    />
  );
}
