import { computeProfitLoss } from "@/lib/utils";
import { resolveTicketStage } from "@/modules/service/service-workflow";

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const NUMERIC_VALUE_RE = /^[+-]?\d+(\.\d+)?$/;

export function csvEscape(val: unknown): string {
  const raw = String(val ?? "");
  const safe =
    FORMULA_PREFIX_RE.test(raw) && !NUMERIC_VALUE_RE.test(raw)
      ? `'${raw}`
      : raw;
  if (
    safe.includes(",") ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r")
  ) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => r.map(csvEscape).join(",")),
  ].join("\n");
}

function formatYmd(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function formatMoneyValue(
  value: { toString(): string } | number | string | null | undefined,
): string {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(typeof value === "object" ? value.toString() : value);
  if (!Number.isFinite(num)) return "";
  return num.toFixed(2);
}

export interface MovementExportRecord {
  createdAt: Date;
  movementType: string;
  quantity: number;
  referenceId: string | null;
  note: string | null;
  item: { name: string };
  componentUnit: { serialNumber: string } | null;
  fromLocation: { name: string } | null;
  toLocation: { name: string } | null;
  performedBy: { name: string };
}

export function formatMovementsCsv(movements: MovementExportRecord[]): string {
  return toCsv(
    ["Time", "Type", "Product", "Serial", "From", "To", "Qty", "Ref", "Note", "By"],
    movements.map((m) => [
      m.createdAt.toISOString(),
      m.movementType,
      m.item.name,
      m.componentUnit?.serialNumber ?? "",
      m.fromLocation?.name ?? "Office",
      m.toLocation?.name ?? "Consumed",
      m.quantity,
      m.referenceId ?? "",
      m.note ?? "",
      m.performedBy.name,
    ]),
  );
}

export interface LabExportRecord {
  stationCode: string;
  status: string;
  location: { name: string; school: { name: string } | null };
  funder: { name: string } | null;
  components: Array<{ serialNumber: string; item: { name: string } }>;
}

export function formatLabsCsv(stations: LabExportRecord[]): string {
  return toCsv(
    ["School", "Lab", "Station", "Status", "Funder", "Serials"],
    stations.map((s) => [
      s.location.school?.name ?? "",
      s.location.name,
      s.stationCode,
      s.status,
      s.funder?.name ?? "",
      s.components.map((c) => `${c.item.name}:${c.serialNumber}`).join("; "),
    ]),
  );
}

export interface AllocationExportRecord {
  deploymentNo: string;
  handoverDate: Date;
  allocationType: string;
  recipientName: string | null;
  recipientPhone: string | null;
  stationCount: number;
  setCount: number | null;
  setUnitPrice: { toString(): string } | null;
  serverSetCount: number | null;
  serverSetUnitPrice: { toString(): string } | null;
  discountAmount: { toString(): string } | null;
  unitPrice: { toString(): string } | null;
  totalAmount: { toString(): string } | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  returnedAt: Date | null;
  notes: string | null;
  funder: { name: string; phone: string | null } | null;
  school: { name: string } | null;
  labLocation: { name: string } | null;
  customSegments: Array<{
    title: string;
    setCount: number;
    unitPrice: { toString(): string } | null;
  }>;
  _count: { components: number; stations: number };
}

export function formatAllocationsCsv(
  deployments: AllocationExportRecord[],
): string {
  return toCsv(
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
        formatYmd(d.handoverDate),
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
}

export interface StockBalanceExportRecord {
  quantity: number;
  item: {
    name: string;
    model: string | null;
    category: string;
    trackingMode: string;
    uom: string;
    unitPrice: { toString(): string } | null;
  };
  location: {
    name: string;
    school: { name: string } | null;
  };
}

export function formatStockBalancesCsv(
  balances: StockBalanceExportRecord[],
): string {
  return toCsv(
    [
      "No.",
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
}

export interface ServiceTicketExportRecord {
  ticketNo: string;
  status: string;
  decision: string;
  reportedIssue: string;
  warrantyEligible: boolean | null;
  repairFee: { toString(): string } | null;
  collectedAt: Date;
  schoolNotifiedAt: Date | null;
  qcPassedAt: Date | null;
  closedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  recipientName: string | null;
  school: { name: string } | null;
  station: { stationCode: string } | null;
  originLocation: { name: string } | null;
  componentUnit: {
    serialNumber: string;
    warrantyEnd: Date | null;
    item: { name: string };
  };
  technician: { name: string } | null;
  createdBy: { name: string };
  partUsages: Array<{
    quantity: number;
    unitCost: { toString(): string } | null;
  }>;
  replacement: {
    newComponent: { serialNumber: string };
  } | null;
}

export function formatServiceTicketsCsv(
  tickets: ServiceTicketExportRecord[],
): string {
  return toCsv(
    [
      "No.",
      "Ticket #",
      "Status",
      "Stage",
      "Decision",
      "Serial",
      "Item",
      "Holder",
      "Station",
      "Reported Issue",
      "Warranty Eligible",
      "Warranty End",
      "Repair Fee ($)",
      "Parts Cost ($)",
      "Technician",
      "Created By",
      "Collected At",
      "Notified At",
      "QC Passed At",
      "Closed At",
      "Cancelled At",
      "Cancel Reason",
      "Replacement Serial",
    ],
    tickets.map((t, idx) => {
      const stage = resolveTicketStage(t);
      const holder =
        t.school?.name ??
        t.recipientName ??
        t.originLocation?.name ??
        "External";
      const partsCost = t.partUsages.reduce((sum, usage) => {
        const unit = usage.unitCost ? Number(usage.unitCost.toString()) : 0;
        return sum + (Number.isFinite(unit) ? unit * usage.quantity : 0);
      }, 0);

      return [
        idx + 1,
        t.ticketNo,
        t.cancelledAt ? "CANCELLED" : t.status,
        stage,
        t.decision,
        t.componentUnit.serialNumber,
        t.componentUnit.item.name,
        holder,
        t.station?.stationCode ?? "",
        t.reportedIssue,
        t.warrantyEligible === null
          ? ""
          : t.warrantyEligible
            ? "Yes"
            : "No",
        formatYmd(t.componentUnit.warrantyEnd),
        formatMoneyValue(t.repairFee),
        partsCost > 0 ? partsCost.toFixed(2) : "",
        t.technician?.name ?? "",
        t.createdBy.name,
        formatYmd(t.collectedAt),
        formatYmd(t.schoolNotifiedAt),
        formatYmd(t.qcPassedAt),
        formatYmd(t.closedAt),
        formatYmd(t.cancelledAt),
        t.cancelReason ?? "",
        t.replacement?.newComponent.serialNumber ?? "",
      ];
    }),
  );
}

export interface ComponentUnitExportRecord {
  serialNumber: string;
  model: string | null;
  status: string;
  unitPrice?: never;
  purchasePrice: { toString(): string } | null;
  unitCost: { toString(): string } | null;
  saleCost: { toString(): string } | null;
  warrantyEnd: Date | null;
  receivedAt: Date;
  remark: string | null;
  item: {
    name: string;
    category: string;
    model: string | null;
    unitPrice: { toString(): string } | null;
    saleCost: { toString(): string } | null;
  };
  location: {
    name: string;
    school: { name: string } | null;
  };
  station: { stationCode: string } | null;
  funder: { name: string } | null;
  deployment: {
    deploymentNo: string;
    allocationType: string;
    recipientName: string | null;
  } | null;
}

export function formatComponentUnitsCsv(
  units: ComponentUnitExportRecord[],
): string {
  return toCsv(
    [
      "No.",
      "Serial",
      "Item",
      "Category",
      "Model",
      "Status",
      "Location",
      "School",
      "Station",
      "Deployment #",
      "Allocation Type",
      "Recipient",
      "Funder",
      "Buy Cost ($)",
      "Sale Price ($)",
      "P/L ($)",
      "Warranty End",
      "Received At",
      "Remark",
    ],
    units.map((u, idx) => {
      const getIn =
        u.purchasePrice ?? u.unitCost ?? u.item.unitPrice ?? null;
      const saleCost = u.saleCost ?? u.item.saleCost ?? null;
      const pl = computeProfitLoss(
        getIn ? getIn.toString() : null,
        saleCost ? saleCost.toString() : null,
      );

      return [
        idx + 1,
        u.serialNumber,
        u.item.name,
        u.item.category,
        u.model ?? u.item.model ?? "",
        u.status,
        u.location.name,
        u.location.school?.name ?? "",
        u.station?.stationCode ?? "",
        u.deployment?.deploymentNo ?? "",
        u.deployment?.allocationType ?? "",
        u.deployment?.recipientName ?? "",
        u.funder?.name ?? "",
        formatMoneyValue(getIn),
        formatMoneyValue(saleCost),
        pl !== null ? pl.toFixed(2) : "",
        formatYmd(u.warrantyEnd),
        formatYmd(u.receivedAt),
        u.remark ?? "",
      ];
    }),
  );
}

export interface AuditLogExportRecord {
  createdAt: Date;
  entityType: string;
  entityId: string;
  action: string;
  summary: string;
  reason: string | null;
  beforeData: unknown;
  afterData: unknown;
  performedBy: { name: string; role: string };
}

export function formatAuditLogsCsv(logs: AuditLogExportRecord[]): string {
  return toCsv(
    [
      "Time",
      "User",
      "Role",
      "Entity",
      "Entity ID",
      "Action",
      "Summary",
      "Reason",
      "Before",
      "After",
    ],
    logs.map((log) => [
      log.createdAt.toISOString(),
      log.performedBy.name,
      log.performedBy.role,
      log.entityType,
      log.entityId,
      log.action,
      log.summary,
      log.reason ?? "",
      log.beforeData ? JSON.stringify(log.beforeData) : "",
      log.afterData ? JSON.stringify(log.afterData) : "",
    ]),
  );
}

export interface SupplierExportRecord {
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  rmaTerms: string | null;
  notes: string | null;
  _count: {
    purchaseOrders: number;
    catalogItems: number;
    components: number;
  };
}

export function formatSuppliersCsv(suppliers: SupplierExportRecord[]): string {
  return toCsv(
    [
      "No.",
      "Supplier",
      "Contact Person",
      "Phone",
      "Email",
      "Warranty / RMA",
      "Orders",
      "Catalog Items",
      "Units",
      "Notes",
    ],
    suppliers.map((s, idx) => [
      idx + 1,
      s.name,
      s.contactName ?? "",
      s.phone ?? "",
      s.email ?? "",
      s.rmaTerms ?? "",
      s._count.purchaseOrders,
      s._count.catalogItems,
      s._count.components,
      s.notes ?? "",
    ]),
  );
}
