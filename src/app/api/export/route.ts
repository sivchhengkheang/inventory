import { NextResponse, type NextRequest } from "next/server";
import { ComponentStatus } from "@/generated/prisma/client";
import { getCurrentStaff } from "@/lib/auth";
import {
  formatAllocationsCsv,
  formatAuditLogsCsv,
  formatComponentUnitsCsv,
  formatLabsCsv,
  formatMovementsCsv,
  formatServiceTicketsCsv,
  formatStockBalancesCsv,
  formatSuppliersCsv,
} from "@/lib/csv-export";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

function csvResponse(csv: string, filename: string) {
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(request: NextRequest) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database unconfigured" },
      { status: 503 },
    );
  }

  const sp = request.nextUrl.searchParams;
  const type = sp.get("type") ?? "stock";
  const resolved = resolveDateRange({
    range: sp.get("range") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  });
  const dateFilter = toPrismaDateFilter(resolved);

  if (type === "movements") {
    const movements = await prisma.stockMovement.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      include: {
        item: { select: { name: true } },
        componentUnit: { select: { serialNumber: true } },
        fromLocation: { select: { name: true } },
        toLocation: { select: { name: true } },
        performedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return csvResponse(
      formatMovementsCsv(movements),
      "koompi-stock-ledger.csv",
    );
  }

  if (type === "labs") {
    const stations = await prisma.labStation.findMany({
      include: {
        location: {
          select: { name: true, school: { select: { name: true } } },
        },
        funder: { select: { name: true } },
        components: {
          select: { serialNumber: true, item: { select: { name: true } } },
        },
      },
      orderBy: [{ location: { name: "asc" } }, { stationCode: "asc" }],
    });

    return csvResponse(formatLabsCsv(stations), "koompi-school-labs.csv");
  }

  if (type === "allocations") {
    const deployments = await prisma.deployment.findMany({
      where: dateFilter ? { handoverDate: dateFilter } : undefined,
      include: {
        funder: { select: { name: true, phone: true } },
        school: { select: { name: true } },
        labLocation: { select: { name: true } },
        customSegments: {
          select: { title: true, setCount: true, unitPrice: true },
        },
        _count: { select: { components: true, stations: true } },
      },
      orderBy: { handoverDate: "desc" },
    });

    return csvResponse(
      formatAllocationsCsv(deployments),
      "koompi-allocations.csv",
    );
  }

  if (type === "service") {
    const tickets = await prisma.serviceTicket.findMany({
      where: dateFilter ? { collectedAt: dateFilter } : undefined,
      include: {
        school: { select: { name: true } },
        station: { select: { stationCode: true } },
        originLocation: { select: { name: true } },
        componentUnit: {
          select: {
            serialNumber: true,
            warrantyEnd: true,
            item: { select: { name: true } },
          },
        },
        technician: { select: { name: true } },
        createdBy: { select: { name: true } },
        partUsages: { select: { quantity: true, unitCost: true } },
        replacement: {
          select: {
            newComponent: { select: { serialNumber: true } },
          },
        },
      },
      orderBy: { collectedAt: "desc" },
    });

    return csvResponse(
      formatServiceTicketsCsv(tickets),
      "koompi-service-tickets.csv",
    );
  }

  if (type === "units") {
    const statusParam = sp.get("status");
    const validStatus =
      statusParam &&
      Object.values(ComponentStatus).includes(statusParam as ComponentStatus)
        ? (statusParam as ComponentStatus)
        : undefined;

    const units = await prisma.componentUnit.findMany({
      where: {
        ...(validStatus ? { status: validStatus } : {}),
        ...(dateFilter ? { receivedAt: dateFilter } : {}),
      },
      include: {
        item: {
          select: {
            name: true,
            category: true,
            model: true,
            unitPrice: true,
            saleCost: true,
          },
        },
        location: {
          select: { name: true, school: { select: { name: true } } },
        },
        station: { select: { stationCode: true } },
        funder: { select: { name: true } },
        deployment: {
          select: {
            deploymentNo: true,
            allocationType: true,
            recipientName: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return csvResponse(
      formatComponentUnitsCsv(units),
      "koompi-serialized-units.csv",
    );
  }

  if (type === "audit") {
    const logs = await prisma.auditLog.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      include: {
        performedBy: { select: { name: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    return csvResponse(
      formatAuditLogsCsv(logs),
      "koompi-activity-audit.csv",
    );
  }

  if (type === "suppliers") {
    const suppliers = await prisma.supplier.findMany({
      select: {
        name: true,
        contactName: true,
        phone: true,
        email: true,
        rmaTerms: true,
        notes: true,
        _count: {
          select: {
            purchaseOrders: true,
            catalogItems: true,
            components: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return csvResponse(formatSuppliersCsv(suppliers), "koompi-suppliers.csv");
  }

  if (type !== "stock") {
    return NextResponse.json(
      { error: `Unknown export type: ${type}` },
      { status: 400 },
    );
  }

  const balances = await prisma.stockBalance.findMany({
    where: { quantity: { gt: 0 } },
    include: {
      item: {
        select: {
          name: true,
          model: true,
          category: true,
          trackingMode: true,
          uom: true,
          unitPrice: true,
        },
      },
      location: {
        select: { name: true, school: { select: { name: true } } },
      },
    },
    orderBy: [{ item: { name: "asc" } }, { location: { name: "asc" } }],
  });

  return csvResponse(
    formatStockBalancesCsv(balances),
    "koompi-stock-balances.csv",
  );
}
