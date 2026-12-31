export type ServiceWorkflowStage =
  | "INSPECT"
  | "NOTIFY"
  | "REPAIR"
  | "RETURN"
  | "CLOSED";

export type ServiceStepRouteKey =
  | "ALL"
  | "RECEIVE"
  | "INSPECT"
  | "NOTIFY"
  | "REPAIR"
  | "RETURN";

export interface ServiceStepCounts {
  allOpen: number;
  inspect: number;
  notify: number;
  repair: number;
  returnReady: number;
}

export interface ServiceTicketDetailData {
  id: string;
  ticketNo: string;
  status: string;
  decision: string;
  reportedIssue: string;
  intakePhoto?: string | null;
  collectedAt: Date | string;
  recipientName?: string | null;
  recipientPhone?: string | null;
  warrantyEligible: boolean | null;
  inspectionNotes: string | null;
  schoolNotifiedAt: Date | string | null;
  schoolNotificationNote: string | null;
  repairFee?: string | null;
  qcPassedAt: Date | string | null;
  qcNotes: string | null;
  cancelledAt?: Date | string | null;
  cancelReason?: string | null;
  closedAt: Date | string | null;
  returnSignedBy?: string | null;
  returnContactPhone?: string | null;
  returnProofImage?: string | null;
  technicianId?: string | null;
  school: {
    id: string;
    name: string;
    focalPerson: string | null;
    phone: string | null;
    province?: string | null;
  } | null;
  station: { id: string; stationCode: string } | null;
  originLocation?: { id: string; name: string } | null;
  componentUnit: {
    id: string;
    itemId: string;
    serialNumber: string;
    status: string;
    warrantyStart: Date | string | null;
    warrantyEnd: Date | string | null;
    item: {
      name: string;
      supplier?: {
        id: string;
        name: string;
        contactName?: string | null;
        phone?: string | null;
        email?: string | null;
        rmaTerms?: string | null;
      } | null;
    };
    funder: { name: string; phone?: string | null } | null;
    supplier?: {
      id: string;
      name: string;
      contactName?: string | null;
      phone?: string | null;
      email?: string | null;
      rmaTerms?: string | null;
    } | null;
    deployment?: {
      id: string;
      deploymentNo: string;
      allocationType: string;
      recipientName: string | null;
      recipientPhone: string | null;
    } | null;
  };
  technician?: { id: string; name: string } | null;
  createdBy?: { id: string; name: string } | null;
  partUsages: Array<{
    id: string;
    quantity: number;
    unitCost: string | null;
    createdAt?: Date | string;
    item: { name: string };
    componentUnit?: { id: string; serialNumber: string } | null;
  }>;
  replacement: {
    replacementType: string;
    notes?: string | null;
    oldComponent?: {
      id: string;
      serialNumber: string;
    } | null;
    newComponent: {
      id: string;
      serialNumber: string;
      item: { name: string };
    };
  } | null;
}

export interface ServiceAuditEntry {
  id: string;
  action: string;
  summary: string;
  reason: string | null;
  createdAt: Date | string;
  performedBy: {
    id: string;
    name: string;
    role: string;
  };
}

export interface TechnicianOption {
  id: string;
  name: string;
  role: string;
}

export interface BulkSparePartOption {
  id: string;
  name: string;
  category: string;
  hqQuantity: number;
}

export interface SerializedSparePartOption {
  id: string;
  itemId: string;
  serialNumber: string;
  item: {
    name: string;
    category: string;
  };
  location: { name: string };
}

export interface ReplacementCandidateOption {
  id: string;
  itemId: string;
  serialNumber: string;
  location: { name: string };
}

export interface ServiceStepAdvanceInfo {
  ticketId: string;
  ticketNo: string;
  serialNumber: string;
  holder: string;
  statusText: string;
  nextHref: string;
  nextLabel: string;
  slipData: ServiceTicketDetailData;
}

export function resolveTicketStage(ticket: {
  status: string;
  decision: string;
  schoolNotifiedAt: Date | string | null;
  cancelledAt?: Date | string | null;
}): ServiceWorkflowStage {
  if (ticket.status === "CLOSED" || ticket.cancelledAt) return "CLOSED";
  if (ticket.status === "READY_TO_RETURN") return "RETURN";
  if (
    ticket.status === "SCHOOL_NOTIFIED" ||
    ticket.status === "IN_REPAIR" ||
    ticket.status === "QC_TESTING"
  ) {
    return "REPAIR";
  }
  if (ticket.decision !== "PENDING" && !ticket.schoolNotifiedAt) {
    return "NOTIFY";
  }
  return "INSPECT";
}

export function computeStepCounts(
  tickets: Array<{
    status: string;
    decision: string;
    schoolNotifiedAt: Date | string | null;
    cancelledAt?: Date | string | null;
  }>,
): ServiceStepCounts {
  const counts: ServiceStepCounts = {
    allOpen: 0,
    inspect: 0,
    notify: 0,
    repair: 0,
    returnReady: 0,
  };
  for (const t of tickets) {
    const stage = resolveTicketStage(t);
    if (stage === "CLOSED") continue;
    counts.allOpen += 1;
    if (stage === "INSPECT") counts.inspect += 1;
    else if (stage === "NOTIFY") counts.notify += 1;
    else if (stage === "REPAIR") counts.repair += 1;
    else if (stage === "RETURN") counts.returnReady += 1;
  }
  return counts;
}

export function getTicketHolderLabel(ticket: {
  school: { name: string } | null;
  recipientName?: string | null;
  originLocation?: { name: string } | null;
}): string {
  return (
    ticket.school?.name ??
    ticket.recipientName ??
    ticket.originLocation?.name ??
    "External Recipient"
  );
}

export function getTicketContactSummary(ticket: {
  school: { focalPerson: string | null; phone: string | null } | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  componentUnit: {
    funder?: { name: string; phone?: string | null } | null;
  };
}): { name: string | null; phone: string | null } {
  const name =
    ticket.school?.focalPerson ??
    ticket.recipientName ??
    ticket.componentUnit.funder?.name ??
    null;
  const phone =
    ticket.recipientPhone ??
    ticket.school?.phone ??
    ticket.componentUnit.funder?.phone ??
    null;
  return { name, phone };
}

export const ISSUE_CATEGORIES = [
  "Power / No Boot",
  "Display / Screen",
  "Keyboard / Port",
  "Storage / OS",
  "Physical Damage",
  "Other",
] as const;

export const DECISION_OPTIONS = [
  { value: "FIX", label: "Repair It (Warranty)" },
  { value: "REPLACE_NEW", label: "Give New Unit (Warranty)" },
  { value: "OUT_OF_WARRANTY", label: "Warranty Expired (Paid / Other)" },
];

export const WARRANTY_OPTIONS = [
  { value: "YES", label: "Covered (1-Yr)" },
  { value: "NO", label: "No Warranty" },
];

export const OUT_OF_WARRANTY_ACTIONS = [
  { value: "PROCEED_REPAIR", label: "Paid Repair" },
  { value: "PROCEED_REPLACE", label: "Paid Replacement" },
  { value: "RETURN_UNREPAIRED", label: "Send Back Without Repair" },
  { value: "SCRAP", label: "Mark as Broken (Scrap)" },
];

export const REPLACEMENT_TYPE_OPTIONS = [
  { value: "FIRST_YEAR_WARRANTY", label: "1-Yr Warranty" },
  { value: "PAID", label: "Paid Replacement" },
];

export type ServiceAuditTone = "green" | "amber" | "red" | "blue" | "gray";

const SERVICE_AUDIT_ACTION_META: Record<
  string,
  { label: string; tone: ServiceAuditTone }
> = {
  SERVICE_COLLECTED: { label: "Received", tone: "amber" },
  SERVICE_ASSIGNED: { label: "Assigned", tone: "gray" },
  SERVICE_INSPECTED: { label: "Inspected", tone: "blue" },
  SERVICE_SCHOOL_NOTIFIED: { label: "Notified", tone: "blue" },
  SERVICE_REPAIR_APPROVED: { label: "Repair Approved", tone: "blue" },
  SERVICE_PART_CONSUMED: { label: "Part Used", tone: "amber" },
  SERVICE_PART_REMOVED: { label: "Part Removed", tone: "gray" },
  SERVICE_PART_RESTORED: { label: "Part Restored", tone: "green" },
  SERVICE_QC_FAILED: { label: "QC Failed", tone: "red" },
  SERVICE_QC_PASSED: { label: "QC Passed", tone: "green" },
  SERVICE_REPLACED: { label: "Unit Replaced", tone: "amber" },
  SERVICE_SCRAPPED: { label: "Scrapped", tone: "red" },
  SERVICE_CLOSED: { label: "Closed", tone: "green" },
  SERVICE_CANCELLED: { label: "Cancelled", tone: "red" },
};

export function getServiceAuditActionMeta(action: string): {
  label: string;
  tone: ServiceAuditTone;
} {
  const mapped = SERVICE_AUDIT_ACTION_META[action];
  if (mapped) return mapped;
  return {
    label: action
      .replace(/^SERVICE_/, "")
      .toLowerCase()
      .split("_")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" "),
    tone: "gray",
  };
}

export function formatPartUsageLabel(usage: {
  quantity: number;
  item: { name: string };
  componentUnit?: { serialNumber: string } | null;
}): string {
  if (usage.componentUnit?.serialNumber) {
    return `${usage.item.name} (S/N ${usage.componentUnit.serialNumber})`;
  }
  return `${usage.quantity}x ${usage.item.name}`;
}
