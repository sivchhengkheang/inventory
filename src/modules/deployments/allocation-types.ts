export type AllocationTypeKey =
  | "SCHOOL"
  | "PARTNER"
  | "CUSTOMER"
  | "DONATE"
  | "TEAM"
  | "TESTING";

export interface AllocationTypeMeta {
  value: AllocationTypeKey;
  label: string;
  representativeTitle: string;
  signStepTitle: string;
  receiverFieldLabel: string;
  receiverPlaceholder: string;
  confirmHint: string;
  confirmedDescription: string;
}

export const ALLOCATION_TYPE_LIST: AllocationTypeMeta[] = [
  {
    value: "SCHOOL",
    label: "School",
    representativeTitle: "School Representative",
    signStepTitle: "Teacher Sign",
    receiverFieldLabel: "Teacher / Receiver Name",
    receiverPlaceholder: "Full name of teacher / receiver",
    confirmHint:
      "Enter the teacher / receiver name confirming items arrived at school.",
    confirmedDescription: "Confirmed delivered to school",
  },
  {
    value: "PARTNER",
    label: "Partner",
    representativeTitle: "Partner Representative",
    signStepTitle: "Partner Sign",
    receiverFieldLabel: "Partner / Receiver Name",
    receiverPlaceholder: "Full name of partner representative",
    confirmHint:
      "Enter the partner representative name confirming items were received.",
    confirmedDescription: "Confirmed delivered to partner",
  },
  {
    value: "CUSTOMER",
    label: "Sale",
    representativeTitle: "Customer Representative",
    signStepTitle: "Customer Sign",
    receiverFieldLabel: "Customer / Receiver Name",
    receiverPlaceholder: "Full name of customer / receiver",
    confirmHint:
      "Enter the customer / receiver name confirming items were received.",
    confirmedDescription: "Confirmed delivered to customer",
  },
  {
    value: "DONATE",
    label: "Donate",
    representativeTitle: "Recipient Representative",
    signStepTitle: "Recipient Sign",
    receiverFieldLabel: "Recipient Name",
    receiverPlaceholder: "Full name of recipient",
    confirmHint:
      "Enter the recipient name confirming donated items were received.",
    confirmedDescription: "Confirmed delivered to recipient",
  },
  {
    value: "TEAM",
    label: "Team",
    representativeTitle: "Team Representative",
    signStepTitle: "Team Sign",
    receiverFieldLabel: "Team Member Name",
    receiverPlaceholder: "Full name of team member",
    confirmHint:
      "Enter the team member name confirming items were received.",
    confirmedDescription: "Confirmed received by team",
  },
  {
    value: "TESTING",
    label: "Demo",
    representativeTitle: "Demo Representative",
    signStepTitle: "Demo Sign",
    receiverFieldLabel: "Demo Receiver Name",
    receiverPlaceholder: "Full name of demo receiver",
    confirmHint:
      "Enter the receiver name confirming demo items were received.",
    confirmedDescription: "Confirmed delivered for demo",
  },
];

const ALLOCATION_TYPE_MAP = new Map<string, AllocationTypeMeta>(
  ALLOCATION_TYPE_LIST.map((item) => [item.value, item]),
);

export const ALLOCATION_TYPES = ALLOCATION_TYPE_LIST.map(({ value, label }) => ({
  value,
  label,
}));

/** Returns UI and delivery-note labels for a deployment allocation type. */
export function getAllocationTypeMeta(
  allocationType?: string | null,
): AllocationTypeMeta {
  if (allocationType) {
    const matched = ALLOCATION_TYPE_MAP.get(allocationType.toUpperCase());
    if (matched) return matched;
  }
  return ALLOCATION_TYPE_LIST[0];
}
