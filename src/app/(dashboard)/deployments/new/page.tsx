import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { NewDeploymentForm } from "@/modules/deployments/components/new-deployment-form";
import { getNewDeploymentFormData } from "@/modules/deployments/deploy.service";

export const dynamic = "force-dynamic";

export default async function NewDeploymentPage({
  searchParams,
}: {
  searchParams: Promise<{ schoolId?: string; labId?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const [{ schoolId, labId }, data] = await Promise.all([
    searchParams,
    getNewDeploymentFormData(),
  ]);

  return (
    <NewDeploymentForm
      funders={data.funders}
      schools={data.schools}
      availableComponents={data.availableComponents}
      bulkItems={data.bulkItems}
      customSegments={data.customSegments}
      categories={data.categories}
      brands={data.brands}
      catalogItems={data.catalogItems}
      stockLocations={data.stockLocations}
      existingSerials={data.existingSerials}
      initialSchoolId={schoolId}
      initialLabId={labId}
    />
  );
}
