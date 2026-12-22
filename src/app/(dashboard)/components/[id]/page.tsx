import { redirect } from "next/navigation";

export default async function ComponentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/inventory/units/${encodeURIComponent(id)}`);
}
