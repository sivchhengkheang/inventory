import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { SchoolsView } from "@/modules/parties/components/schools-view";
import { listSchools } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function SchoolsPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const schools = await listSchools();
  return <SchoolsView schools={schools} />;
}
