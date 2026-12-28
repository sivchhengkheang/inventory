import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TicketStatus } from "@/generated/prisma/client";
import { isTeamOwner, requireStaffPage } from "@/lib/auth";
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
      const [ticketCount, yearRows] = await Promise.all([
        prisma.serviceTicket.count({
          where: { status: { not: TicketStatus.CLOSED } },
        }),
        prisma.$queryRaw<Array<{ yr: number | null }>>`
          SELECT DISTINCT EXTRACT(YEAR FROM d)::int AS yr
          FROM (
            SELECT "handoverDate" AS d FROM "Deployment"
            UNION ALL
            SELECT "collectedAt" AS d FROM "ServiceTicket"
            UNION ALL
            SELECT "orderDate" AS d FROM "PurchaseOrder"
            UNION ALL
            SELECT "createdAt" AS d FROM "StockMovement"
            UNION ALL
            SELECT "createdAt" AS d FROM "ItemCatalog"
          ) t
          WHERE d IS NOT NULL
        `,
      ]);
      openTicketsCount = ticketCount;
      availableYears = collectAvailableYears(
        yearRows
          .map((r) => r.yr)
          .filter((yr): yr is number => typeof yr === "number" && Number.isFinite(yr))
          .map((yr) => new Date(Date.UTC(yr, 0, 1))),
      );
    } catch {
      openTicketsCount = 0;
      availableYears = collectAvailableYears([]);
    }
  }

  return (
    <AppShell
      staff={staff}
      canManageTeam={isTeamOwner(staff)}
      openTicketsCount={openTicketsCount}
      availableYears={availableYears}
    >
      {children}
    </AppShell>
  );
}
