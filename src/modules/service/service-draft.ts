export type ServiceDraftStep =
  | "inspect"
  | "notify"
  | "repair"
  | "replace"
  | "unrepairable"
  | "return";

export const SERVICE_RECEIVE_DRAFT_KEY = "koompi:service-draft:receive:v1";

export function getServiceStepDraftKey(
  step: ServiceDraftStep,
  ticketId: string,
): string {
  return `koompi:service-draft:${step}:${ticketId}:v1`;
}

const MAX_INLINE_DATA_IMAGE_CHARS = 120_000;

export function sanitizeDraftImage(
  src: string | null | undefined,
): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:") && trimmed.length > MAX_INLINE_DATA_IMAGE_CHARS) {
    return null;
  }
  return trimmed;
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNullableString(v: unknown): string | null {
  return typeof v === "string" ? sanitizeDraftImage(v) : null;
}

export interface ServiceReceiveDraft {
  componentUnitId: string;
  collectedAt: string;
  issueCategory: string;
  reportedIssue: string;
  intakePhoto: string | null;
}

export interface ServiceInspectDraft {
  decision: string;
  notes: string;
}

export interface ServiceNotifyDraft {
  nextAction:
    | "PROCEED_REPAIR"
    | "PROCEED_REPLACE"
    | "RETURN_UNREPAIRED"
    | "SCRAP";
  repairFee: string;
  note: string;
}

export interface ServiceRepairDraft {
  qcNotes: string;
  repairFee: string;
}

export interface ServiceReplaceDraft {
  newComponentId: string;
  replacementType: string;
  repairFee: string;
  notes: string;
  receiverName: string;
  contactPhone: string;
  proofImage: string | null;
}

export interface ServiceReturnDraft {
  repairFee: string;
  receiverName: string;
  contactPhone: string;
  proofImage: string | null;
}

const VALID_NOTIFY_ACTIONS = new Set([
  "PROCEED_REPAIR",
  "PROCEED_REPLACE",
  "RETURN_UNREPAIRED",
  "SCRAP",
]);

export function parseReceiveDraft(
  raw: Record<string, unknown>,
): ServiceReceiveDraft {
  return {
    componentUnitId: asString(raw.componentUnitId),
    collectedAt: asString(raw.collectedAt),
    issueCategory: asString(raw.issueCategory),
    reportedIssue: asString(raw.reportedIssue),
    intakePhoto: asNullableString(raw.intakePhoto),
  };
}

export function parseInspectDraft(
  raw: Record<string, unknown>,
): ServiceInspectDraft {
  return {
    decision: asString(raw.decision),
    notes: asString(raw.notes),
  };
}

export function parseNotifyDraft(
  raw: Record<string, unknown>,
): ServiceNotifyDraft {
  const rawAction = asString(raw.nextAction, "PROCEED_REPAIR");
  return {
    nextAction: VALID_NOTIFY_ACTIONS.has(rawAction)
      ? (rawAction as ServiceNotifyDraft["nextAction"])
      : "PROCEED_REPAIR",
    repairFee: asString(raw.repairFee),
    note: asString(raw.note),
  };
}

export function parseRepairDraft(
  raw: Record<string, unknown>,
): ServiceRepairDraft {
  return {
    qcNotes: asString(raw.qcNotes),
    repairFee: asString(raw.repairFee),
  };
}

export function parseReplaceDraft(
  raw: Record<string, unknown>,
): ServiceReplaceDraft {
  return {
    newComponentId: asString(raw.newComponentId),
    replacementType: asString(raw.replacementType),
    repairFee: asString(raw.repairFee),
    notes: asString(raw.notes),
    receiverName: asString(raw.receiverName),
    contactPhone: asString(raw.contactPhone),
    proofImage: asNullableString(raw.proofImage),
  };
}

export function parseReturnDraft(
  raw: Record<string, unknown>,
): ServiceReturnDraft {
  return {
    repairFee: asString(raw.repairFee),
    receiverName: asString(raw.receiverName),
    contactPhone: asString(raw.contactPhone),
    proofImage: asNullableString(raw.proofImage),
  };
}

export function parseServiceDraftPayload<T>(
  rawJson: string | null | undefined,
  parser: (raw: Record<string, unknown>) => T,
): (T & { updatedAt: string }) | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
      return null;
    }
    return {
      ...parser(parsed),
      updatedAt: asString(parsed.updatedAt, new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export function readServiceDraft<T>(
  key: string,
  parser: (raw: Record<string, unknown>) => T,
): (T & { updatedAt: string }) | null {
  if (typeof window === "undefined") return null;
  try {
    return parseServiceDraftPayload(window.localStorage.getItem(key), parser);
  } catch {
    return null;
  }
}

export function writeServiceDraft<T extends object>(
  key: string,
  data: T,
): string | null {
  if (typeof window === "undefined") return null;
  const updatedAt = new Date().toISOString();
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        updatedAt,
        ...data,
      }),
    );
    return updatedAt;
  } catch {
    return null;
  }
}

export function clearServiceDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}
