import { NextResponse, type NextRequest } from "next/server";
import { getCurrentStaff } from "@/lib/auth";
import { isDatabaseConfigured, prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ results: [] });
  }

  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const [components, tickets, schools, items] = await Promise.all([
    prisma.componentUnit.findMany({
      where: {
        OR: [
          { serialNumber: { contains: q, mode: "insensitive" } },
          { barcode: { contains: q, mode: "insensitive" } },
          { assetTag: { contains: q, mode: "insensitive" } },
          { model: { contains: q, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        serialNumber: true,
        status: true,
        item: { select: { sku: true } },
      },
      take: 4,
    }),
    prisma.serviceTicket.findMany({
      where: { ticketNo: { contains: q, mode: "insensitive" } },
      select: {
        id: true,
        ticketNo: true,
        status: true,
        recipientName: true,
        school: { select: { name: true } },
      },
      take: 4,
    }),
    prisma.school.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { code: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, province: true },
      take: 4,
    }),
    prisma.itemCatalog.findMany({
      where: {
        OR: [
          { sku: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { model: { contains: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, sku: true, name: true },
      take: 4,
    }),
  ]);

  const results = [
    ...components.map((c) => ({
      type: "component" as const,
      id: c.id,
      label: c.serialNumber,
      sublabel: `${c.item.sku} · ${c.status}`,
      href: `/inventory/units/${encodeURIComponent(c.serialNumber)}`,
    })),
    ...tickets.map((t) => ({
      type: "ticket" as const,
      id: t.id,
      label: t.ticketNo,
      sublabel: `${t.school?.name ?? t.recipientName ?? "External"} · ${t.status}`,
      href: `/service/${t.id}`,
    })),
    ...schools.map((s) => ({
      type: "school" as const,
      id: s.id,
      label: s.name,
      sublabel: s.province ?? "School",
      href: `/schools/${s.id}`,
    })),
    ...items.map((i) => ({
      type: "item" as const,
      id: i.id,
      label: i.sku,
      sublabel: i.name,
      href: `/settings/stock-lists`,
    })),
  ];

  return NextResponse.json({ results });
}
