import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { FundersView } from "@/modules/parties/components/funders-view";
import { listFunders } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function FundersPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const funders = await listFunders();
  return <FundersView funders={funders} />;
}
