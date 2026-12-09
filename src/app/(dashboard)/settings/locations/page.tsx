import { redirect } from "next/navigation";

export default function SettingsLocationsPage() {
  redirect("/settings/stock-lists?tab=locations");
}
