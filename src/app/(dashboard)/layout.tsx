import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TicketStatus } from "@/generated/prisma/client";
import { requireStaffPage } from "@/lib/auth";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const staff = await requireStaffPage();

  let openTicketsCount = 0;
  if (isDatabaseConfigured()) {
    try {
      openTicketsCount = await prisma.serviceTicket.count({
        where: { status: { not: TicketStatus.CLOSED } },
      });
    } catch {
      openTicketsCount = 0;
    }
  }

  return (
    <AppShell staff={staff} openTicketsCount={openTicketsCount}>
      {children}
    </AppShell>
  );
}
