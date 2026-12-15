import Link from "next/link";
import { ArrowRight, Wrench } from "lucide-react";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-palette";
import { buttonVariants } from "@/components/ui/button";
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

  if (components.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Receive"
          subtitle="Scan or look up a deployed serial number to open a service ticket"
        />
        <EmptyState
          icon={Wrench}
          title="No deployed units in service range"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/service"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Service Overview
              </Link>
              <Link href="/deployments" className={buttonVariants({ size: "sm" })}>
                Go to Deployments
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          }
        />
      </div>
    );
  }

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
