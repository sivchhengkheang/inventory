import { cn } from "@/lib/utils";

type Tone = "green" | "amber" | "red" | "blue" | "gray";

const TONE_CLASSES: Record<Tone, string> = {
  green:
    "bg-gradient-to-br from-emerald-50 to-emerald-100/90 text-emerald-700 shadow-[0_2px_6px_-1px_rgba(16,185,129,0.16),inset_0_1.5px_2px_rgba(255,255,255,0.9),inset_0_-1.5px_3px_rgba(16,185,129,0.15)]",
  amber:
    "bg-gradient-to-br from-amber-50 to-amber-100/90 text-amber-800 shadow-[0_2px_6px_-1px_rgba(245,158,11,0.16),inset_0_1.5px_2px_rgba(255,255,255,0.9),inset_0_-1.5px_3px_rgba(245,158,11,0.16)]",
  red:
    "bg-gradient-to-br from-rose-50 to-rose-100/90 text-rose-700 shadow-[0_2px_6px_-1px_rgba(244,63,94,0.16),inset_0_1.5px_2px_rgba(255,255,255,0.9),inset_0_-1.5px_3px_rgba(244,63,94,0.15)]",
  blue:
    "bg-gradient-to-br from-sky-50 to-sky-100/90 text-sky-700 shadow-[0_2px_6px_-1px_rgba(14,165,233,0.16),inset_0_1.5px_2px_rgba(255,255,255,0.9),inset_0_-1.5px_3px_rgba(14,165,233,0.15)]",
  gray:
    "bg-gradient-to-br from-slate-100 to-slate-200/80 text-slate-700 shadow-[0_2px_6px_-1px_rgba(100,116,139,0.12),inset_0_1.5px_2px_rgba(255,255,255,0.9),inset_0_-1.5px_3px_rgba(100,116,139,0.14)]",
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
  QC_TESTING: { label: "QC Testing", tone: "blue" },
  REFURBISHED: { label: "Refurbished", tone: "green" },
  SCRAPPED_RMA: { label: "Broken", tone: "gray" },

  // StationStatus
  ACTIVE: { label: "Active", tone: "green" },
  INCOMPLETE: { label: "Incomplete", tone: "red" },
  RETIRED: { label: "Retired", tone: "gray" },

  // TicketStatus
  COLLECTED: { label: "Collected", tone: "amber" },
  SCHOOL_NOTIFIED: { label: "Notified", tone: "blue" },
  READY_TO_RETURN: { label: "Ready Return", tone: "green" },
  CLOSED: { label: "Closed", tone: "gray" },

  // ServiceDecision
  PENDING: { label: "Pending", tone: "gray" },
  FIX: { label: "Fix", tone: "blue" },
  REPLACE_NEW: { label: "Replace New", tone: "amber" },
  OUT_OF_WARRANTY: { label: "Out of Warranty", tone: "red" },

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
  HQ_STOCK: { label: "Main Stockroom", tone: "gray" },
  STAGING: { label: "Staging", tone: "blue" },
  REPAIR_BENCH: { label: "Repair Bench", tone: "amber" },
  TRANSIT: { label: "In Transit", tone: "blue" },
  SCHOOL_LAB: { label: "School Lab", tone: "blue" },
  ALLOCATED: { label: "External Out", tone: "amber" },

  // AllocationType
  SCHOOL: { label: "School", tone: "blue" },
  PARTNER: { label: "Partner", tone: "green" },
  CUSTOMER: { label: "Customer", tone: "green" },
  DONATE: { label: "Donate", tone: "amber" },
  TEAM: { label: "Team", tone: "gray" },
  TESTING: { label: "Testing", tone: "amber" },
  RETURNED: { label: "Returned", tone: "red" },

  // UserRole
  ADMIN: { label: "Admin", tone: "blue" },
  WAREHOUSE: { label: "Warehouse", tone: "gray" },
  TECHNICIAN: { label: "Technician", tone: "amber" },
};

interface StatusBadgeProps {
  value: string;
  label?: string;
  tone?: Tone;
  className?: string;
}

export function StatusBadge({
  value,
  label,
  tone,
  className,
}: StatusBadgeProps) {
  const mapped = STATUS_MAP[value];
  const resolvedTone = tone ?? mapped?.tone ?? "gray";
  const resolvedLabel = label ?? mapped?.label ?? value.replaceAll("_", " ");

  return (
    <span
      data-tone={resolvedTone}
      className={cn(
        "ui-status-badge inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-none tracking-tight whitespace-nowrap",
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {resolvedLabel}
    </span>
  );
}
