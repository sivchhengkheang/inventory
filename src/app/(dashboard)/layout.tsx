import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TicketStatus } from "@/generated/prisma/client";
import { requireStaffPage } from "@/lib/auth";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";
import { collectAvailableYears } from "@/lib/year-group";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const staff = await requireStaffPage();

  let openTicketsCount = 0;
  let availableYears = collectAvailableYears([]);

  if (isDatabaseConfigured()) {
    try {
      const [
        ticketCount,
        deployments,
        tickets,
        orders,
        movements,
        catalogItems,
      ] = await Promise.all([
        prisma.serviceTicket.count({
          where: { status: { not: TicketStatus.CLOSED } },
        }),
        prisma.deployment.findMany({ select: { handoverDate: true } }),
        prisma.serviceTicket.findMany({ select: { collectedAt: true } }),
        prisma.purchaseOrder.findMany({ select: { orderDate: true } }),
        prisma.stockMovement.findMany({ select: { createdAt: true } }),
        prisma.itemCatalog.findMany({ select: { createdAt: true } }),
      ]);
      openTicketsCount = ticketCount;
      availableYears = collectAvailableYears([
        ...deployments.map((d) => d.handoverDate),
        ...tickets.map((t) => t.collectedAt),
        ...orders.map((o) => o.orderDate),
        ...movements.map((m) => m.createdAt),
        ...catalogItems.map((i) => i.createdAt),
      ]);
    } catch {
      openTicketsCount = 0;
      availableYears = collectAvailableYears([]);
    }
  }

  return (
    <AppShell
      staff={staff}
      openTicketsCount={openTicketsCount}
      availableYears={availableYears}
    >
      {children}
    </AppShell>
  );
}
