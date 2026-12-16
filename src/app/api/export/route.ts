import { NextResponse, type NextRequest } from "next/server";
import { getCurrentStaff } from "@/lib/auth";
import { resolveDateRange, toPrismaDateFilter } from "@/lib/date-range";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ].join("\n");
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
        item: true,
        componentUnit: true,
        fromLocation: true,
        toLocation: true,
        performedBy: true,
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });

    const csv = toCsv(
      [
        "Time",
        "Type",
        "SKU",
        "Serial",
        "From",
        "To",
        "Qty",
        "Ref",
        "Note",
        "By",
      ],
      movements.map((m) => [
        m.createdAt.toISOString(),
        m.movementType,
        m.item.sku,
        m.componentUnit?.serialNumber ?? "",
        m.fromLocation?.name ?? "Office",
        m.toLocation?.name ?? "Consumed",
        m.quantity,
        m.referenceId ?? "",
        m.note ?? "",
        m.performedBy.name,
      ]),
    );

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="koompi-stock-ledger.csv"',
      },
    });
  }

  if (type === "labs") {
    const stations = await prisma.labStation.findMany({
      include: {
        location: { include: { school: true } },
        funder: true,
        components: { include: { item: true } },
      },
      orderBy: [{ location: { name: "asc" } }, { stationCode: "asc" }],
    });

    const csv = toCsv(
      ["School", "Lab", "Station", "Status", "Funder", "Serials"],
      stations.map((s) => [
        s.location.school?.name ?? "",
        s.location.name,
        s.stationCode,
        s.status,
        s.funder?.name ?? "",
        s.components.map((c) => `${c.item.sku}:${c.serialNumber}`).join("; "),
      ]),
    );

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="koompi-school-labs.csv"',
      },
    });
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
      take: 1000,
    });

    const csv = toCsv(
      [
        "No.",
        "Batch #",
        "Date",
        "Type",
        "Recipient",
        "Phone",
        "Destination",
        "Units",
        "Unit Price",
        "Total",
        "Status",
        "Remark",
      ],
      deployments.map((d, idx) => {
        const setParts: string[] = [];
        if (d.setCount && d.setCount > 0) {
          setParts.push(
            `${d.setCount} mini set(s)${d.setUnitPrice ? ` @ $${d.setUnitPrice.toString()}` : ""}`,
          );
        }
        if (d.serverSetCount && d.serverSetCount > 0) {
          setParts.push(
            `${d.serverSetCount} server set(s)${d.serverSetUnitPrice ? ` @ $${d.serverSetUnitPrice.toString()}` : ""}`,
          );
        }
        for (const cs of d.customSegments) {
          setParts.push(
            `${cs.setCount} ${cs.title}${cs.unitPrice ? ` @ $${cs.unitPrice.toString()}` : ""}`,
          );
        }
        if (d.discountAmount && Number(d.discountAmount) > 0) {
          setParts.push(`discount -$${d.discountAmount.toString()}`);
        }
        const baseRemark =
          d.cancelledAt && d.cancelReason ? d.cancelReason : (d.notes ?? "");
        const remark = [setParts.join(", "), baseRemark]
          .filter(Boolean)
          .join(" | ");

        return [
          idx + 1,
          d.deploymentNo,
          d.handoverDate.toISOString().slice(0, 10),
          d.allocationType,
          d.recipientName ?? d.funder?.name ?? "",
          d.recipientPhone ?? d.funder?.phone ?? "",
          d.school
            ? `${d.school.name}${d.labLocation ? ` · ${d.labLocation.name}` : ""}`
            : "External",
          d._count.components || d.stationCount,
          d.unitPrice ? d.unitPrice.toString() : "0.00",
          d.totalAmount ? d.totalAmount.toString() : "0.00",
          d.cancelledAt ? "Cancelled" : d.returnedAt ? "Returned" : "Active",
          remark,
        ];
      }),
    );

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="koompi-allocations.csv"',
      },
    });
  }

  const balances = await prisma.stockBalance.findMany({
    where: { quantity: { gt: 0 } },
    include: { item: true, location: { include: { school: true } } },
    orderBy: [{ item: { sku: "asc" } }, { location: { name: "asc" } }],
  });

  const csv = toCsv(
    [
      "No.",
      "SKU",
      "Name",
      "Model",
      "Category",
      "Mode",
      "UOM",
      "Unit Price",
      "Total Value",
      "Location",
      "School",
      "Quantity",
    ],
    balances.map((b, idx) => {
      const price = b.item.unitPrice ? Number(b.item.unitPrice) : 0;
      return [
        idx + 1,
        b.item.sku,
        b.item.name,
        b.item.model ?? "",
        b.item.category,
        b.item.trackingMode,
        b.item.uom,
        price.toFixed(2),
        (price * b.quantity).toFixed(2),
        b.location.name,
        b.location.school?.name ?? "",
        b.quantity,
      ];
    }),
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="koompi-stock-balances.csv"',
    },
  });
}
