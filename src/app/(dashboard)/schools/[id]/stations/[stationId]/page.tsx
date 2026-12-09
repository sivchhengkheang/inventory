import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { StationDetailView } from "@/modules/parties/components/station-detail-view";
import { getStationDetail } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function SchoolStationDetailPage({
  params,
}: {
  params: Promise<{ id: string; stationId: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id, stationId } = await params;
  const data = await getStationDetail(id, stationId);
  if (!data) notFound();

  return (
    <StationDetailView
      station={data.station}
      availableSpares={data.availableSpares}
    />
  );
}
