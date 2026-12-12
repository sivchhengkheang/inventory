import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { FoundersView } from "@/modules/parties/components/founders-view";
import { listFounders } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function FoundersPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const founders = await listFounders();
  return <FoundersView founders={founders} />;
}
