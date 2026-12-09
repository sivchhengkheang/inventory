import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { TeamView } from "@/modules/settings/components/team-view";
import { listStaffUsers } from "@/modules/settings/settings.service";

export const dynamic = "force-dynamic";

export default async function SettingsTeamPage() {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const staff = await listStaffUsers();
  return <TeamView staff={staff} />;
}
