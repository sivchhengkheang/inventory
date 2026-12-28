import { StaffRole } from "@/generated/prisma/client";
import {
  buildOperationsAlertDigest,
  digestHasAlerts,
  formatAlertDigestMessage,
  getAlertConfigurationStatus,
} from "@/lib/alerts";
import { getCurrentStaff } from "@/lib/auth";
import { AlertsPanel } from "@/modules/settings/components/alerts-panel";
import { AppearanceView } from "@/modules/settings/components/appearance-view";

export const dynamic = "force-dynamic";

export default async function SettingsAppearancePage() {
  const staff = await getCurrentStaff();
  const canManageAlerts =
    staff?.role === StaffRole.ADMIN || staff?.role === StaffRole.MANAGER;

  if (!canManageAlerts) {
    return <AppearanceView />;
  }

  const config = getAlertConfigurationStatus();
  const digest = await buildOperationsAlertDigest();
  const message = formatAlertDigestMessage(digest, process.env.APP_URL);

  return (
    <div className="space-y-4">
      <AppearanceView />
      <AlertsPanel
        initialConfig={config}
        initialMessage={message}
        initialHasAlerts={digestHasAlerts(digest)}
      />
    </div>
  );
}
