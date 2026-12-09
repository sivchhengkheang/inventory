import { notFound } from "next/navigation";
import { DbSetupBanner } from "@/components/shared/db-setup-banner";
import { isDatabaseConfigured } from "@/lib/prisma";
import { SchoolDetailView } from "@/modules/parties/components/school-detail-view";
import { getSchoolDetail } from "@/modules/parties/parties.service";

export const dynamic = "force-dynamic";

export default async function SchoolDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return <DbSetupBanner />;
  }

  const { id } = await params;
  const school = await getSchoolDetail(id);
  if (!school) notFound();

  return <SchoolDetailView school={school} />;
}
