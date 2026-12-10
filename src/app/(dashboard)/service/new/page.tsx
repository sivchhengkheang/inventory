import Link from "next/link";
import { Wrench } from "lucide-react";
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

  const [{ componentId }, components] = await Promise.all([
    searchParams,
    getCollectFormData(),
  ]);

  if (components.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Collect Faulty Item"
          subtitle="Pick a deployed item at a school to open a service ticket"
          backHref="/service"
        />
        <EmptyState
          icon={Wrench}
          title="No deployed items at schools yet"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href="/service"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Back to Service
              </Link>
              <Link
                href="/deployments/new"
                className={buttonVariants({ size: "sm" })}
              >
                New Deployment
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
      initialComponentId={componentId}
    />
  );
}
