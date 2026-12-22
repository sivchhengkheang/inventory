import { cn } from "@/lib/utils";

type Tone = "green" | "amber" | "red" | "blue" | "gray";

const TONE_CLASSES: Record<Tone, string> = {
  green:
    "bg-emerald-50/95 text-emerald-700 ring-1 ring-inset ring-emerald-200/75",
  amber:
    "bg-amber-50/95 text-amber-800 ring-1 ring-inset ring-amber-200/80",
  red:
    "bg-rose-50/95 text-rose-700 ring-1 ring-inset ring-rose-200/80",
  blue:
    "bg-sky-50/95 text-sky-700 ring-1 ring-inset ring-sky-200/75",
  gray:
    "bg-slate-100/95 text-slate-700 ring-1 ring-inset ring-slate-200/85",
};

const DOT_CLASSES: Record<Tone, string> = {
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-rose-500",
  blue: "bg-sky-500",
  gray: "bg-slate-400",
};

const STATUS_MAP: Record<string, { label: string; tone: Tone }> = {
  // ComponentStatus
  IN_STOCK: { label: "In Stock", tone: "green" },
  STAGED: { label: "Staged", tone: "blue" },
  IN_TRANSIT_OUT: { label: "Transit Out", tone: "amber" },
  DEPLOYED: { label: "Deployed", tone: "green" },
  IN_TRANSIT_IN: { label: "Transit In", tone: "amber" },
  INSPECTING: { label: "Inspecting", tone: "amber" },
  IN_REPAIR: { label: "In Repair", tone: "amber" },
  QC_TESTING: { label: "Testing", tone: "blue" },
  REFURBISHED: { label: "Refurbished", tone: "green" },
  SCRAPPED_RMA: { label: "Broken", tone: "gray" },

  // StationStatus
  ACTIVE: { label: "Active", tone: "green" },
  INCOMPLETE: { label: "Incomplete", tone: "red" },
  RETIRED: { label: "Retired", tone: "gray" },

  // TicketStatus
  COLLECTED: { label: "Received", tone: "amber" },
  SCHOOL_NOTIFIED: { label: "Called", tone: "blue" },
  READY_TO_RETURN: { label: "Ready to Return", tone: "green" },
  CLOSED: { label: "Closed", tone: "gray" },

  // ServiceDecision
  PENDING: { label: "Pending", tone: "gray" },
  FIX: { label: "Repair", tone: "blue" },
  REPLACE_NEW: { label: "Replace", tone: "amber" },
  OUT_OF_WARRANTY: { label: "No Warranty", tone: "red" },

  // MovementType
  IN: { label: "Stock In", tone: "green" },
  DEPLOY_OUT: { label: "Deploy Out", tone: "blue" },
  COLLECT_IN: { label: "Collect In", tone: "amber" },
  REPAIR_CONSUME: { label: "Repair Part", tone: "amber" },
  WARRANTY_REPLACE_OUT: { label: "Warranty Swap", tone: "amber" },
  RETURN_TO_SCHOOL: { label: "Return School", tone: "green" },
  SALVAGE_IN: { label: "Salvage In", tone: "green" },
  TRANSFER: { label: "Transfer", tone: "blue" },
  ADJUSTMENT: { label: "Adjustment", tone: "gray" },
  SCRAP: { label: "Scrap", tone: "red" },

  // TrackingMode
  SERIALIZED: { label: "Serialized", tone: "blue" },
  BULK: { label: "Bulk", tone: "gray" },

  // LocationType
  HQ_STOCK: { label: "Main Stock", tone: "gray" },
  STAGING: { label: "Staging", tone: "blue" },
  REPAIR_BENCH: { label: "Repair Bench", tone: "amber" },
  TRANSIT: { label: "In Transit", tone: "blue" },
  SCHOOL_LAB: { label: "School Lab", tone: "blue" },
  ALLOCATED: { label: "External Out", tone: "amber" },

  // PurchaseOrderStatus
  ORDERED: { label: "Ordered", tone: "blue" },
  PARTIAL: { label: "Partial", tone: "amber" },
  RECEIVED: { label: "Received", tone: "green" },

  // AllocationType
  SCHOOL: { label: "School", tone: "blue" },
  PARTNER: { label: "Partner", tone: "green" },
  CUSTOMER: { label: "Customer", tone: "green" },
  DONATE: { label: "Donate", tone: "amber" },
  TEAM: { label: "Team", tone: "gray" },
  TESTING: { label: "Testing", tone: "amber" },
  RETURNED: { label: "Returned", tone: "red" },
  CANCELLED: { label: "Cancelled", tone: "red" },

  // UserRole
  ADMIN: { label: "Admin", tone: "blue" },
  WAREHOUSE: { label: "Warehouse", tone: "gray" },
  COORDINATOR: { label: "Coordinator", tone: "blue" },
  TECHNICIAN: { label: "Technician", tone: "amber" },
  USER: { label: "User (Pending)", tone: "amber" },
};

interface StatusBadgeProps {
  value: string;
  label?: string;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}

export function StatusBadge({
  value,
  label,
  tone,
  dot = true,
  className,
}: StatusBadgeProps) {
  const mapped = STATUS_MAP[value];
  const resolvedTone = tone ?? mapped?.tone ?? "gray";
  const resolvedLabel = label ?? mapped?.label ?? value.replaceAll("_", " ");

  return (
    <span
      data-tone={resolvedTone}
      className={cn(
        "ui-status-badge inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight tracking-tight whitespace-nowrap",
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASSES[resolvedTone])}
        />
      ) : null}
      <span className="truncate">{resolvedLabel}</span>
    </span>
  );
}
