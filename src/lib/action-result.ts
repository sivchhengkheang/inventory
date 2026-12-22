export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const DEFAULT_FRIENDLY_ERROR =
  "Something went wrong while saving your changes. Please try again.";

const TECHNICAL_ERROR_PATTERNS: RegExp[] = [
  /\bprisma\./i,
  /\bInvalid\s+[`'"\w.]+\(\)\s+invocation\b/i,
  /\bdoes not exist in the current database\b/i,
  /\bUnique constraint failed\b/i,
  /\bForeign key constraint\b/i,
  /\bArgument\s+[`'"]?\w+[`'"]?\s+is missing\b/i,
  /\bUnknown argument\b/i,
  /\bCannot read propert(?:y|ies)\b/i,
  /\bis not a function\b/i,
  /\bis not defined\b/i,
  /\bMaximum call stack\b/i,
  /\b(?:TypeError|ReferenceError|SyntaxError|RangeError|EvalError)\b/,
  /\bJSON\.parse\b|\bUnexpected token\b/i,
  /\b(?:SQL|relation\s+"|column\s+"|pg_catalog)\b/i,
  /\bnode_modules\b/i,
  /\benvironment variable\b/i,
];

const CONNECTION_ERROR_PATTERN =
  /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE|EAI_AGAIN|socket hang up|fetch failed|network error|connection terminated)\b/i;

const PRISMA_ERROR_MESSAGES: Record<string, string> = {
  P2003: "This record is linked to other items and cannot be modified right now.",
  P2021:
    "The app needs a quick refresh to sync with recent updates. Please reload the page.",
  P2022:
    "The app needs a quick refresh to sync with recent updates. Please reload the page.",
  P2025: "This record could not be found. Please refresh the page and try again.",
  P1001:
    "Cannot reach the database right now. Please wait a moment and try again.",
  P1002:
    "The database connection timed out. Please try again in a moment.",
  P1008: "The request took too long to complete. Please try again.",
  P1017: "The database connection was interrupted. Please try again.",
  P2024: "The server is busy right now. Please try again in a moment.",
  P2028: "The operation took too long. Please try again.",
};

function getPrismaUniqueMessage(meta: unknown): string {
  const target =
    meta && typeof meta === "object" && "target" in meta
      ? String((meta as { target?: unknown }).target ?? "").toLowerCase()
      : "";
  if (target.includes("serial")) {
    return "This serial number already exists.";
  }
  if (target.includes("ponumber")) {
    return "This order number already exists.";
  }
  if (target.includes("email")) {
    return "This email address is already in use.";
  }
  return "A record with this value already exists. Please use a different one.";
}

/**
 * Convert raw backend, Prisma, network, or runtime errors into concise,
 * user-friendly messages without exposing internal implementation details.
 */
export function toFriendlyErrorMessage(
  error: unknown,
  fallback = DEFAULT_FRIENDLY_ERROR
): string {
  const maybeObj =
    error && typeof error === "object"
      ? (error as { name?: unknown; code?: unknown; meta?: unknown; message?: unknown })
      : null;

  const errCode = typeof maybeObj?.code === "string" ? maybeObj.code : "";
  if (errCode === "P2002") {
    return getPrismaUniqueMessage(maybeObj?.meta);
  }
  if (errCode && PRISMA_ERROR_MESSAGES[errCode]) {
    return PRISMA_ERROR_MESSAGES[errCode];
  }

  const errName = typeof maybeObj?.name === "string" ? maybeObj.name : "";
  const rawMessage =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : typeof maybeObj?.message === "string"
          ? maybeObj.message
          : "";

  const msg = rawMessage.trim();
  if (!msg) return fallback;

  if (msg === "ACCOUNT_INACTIVE") {
    return "Your account is currently inactive. Please contact an administrator.";
  }

  if (/\bnot configured\b|\bRun db:seed\b/i.test(msg)) {
    return "This feature is not set up yet. Please contact your administrator.";
  }

  if (CONNECTION_ERROR_PATTERN.test(msg)) {
    return "Unable to connect right now. Please check your connection and try again.";
  }

  if (errName.startsWith("PrismaClient")) {
    if (/does not exist in the current database/i.test(msg)) {
      return PRISMA_ERROR_MESSAGES.P2022;
    }
    return fallback;
  }

  if (TECHNICAL_ERROR_PATTERNS.some((re) => re.test(msg))) {
    return fallback;
  }

  if (msg.includes("\n") || msg.length > 220) {
    return fallback;
  }

  return msg;
}

export function actionOk<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function actionErr<T = never>(
  error: unknown,
  fallback = DEFAULT_FRIENDLY_ERROR
): ActionResult<T> {
  const friendly = toFriendlyErrorMessage(error, fallback);
  if (friendly !== (error instanceof Error ? error.message.trim() : error)) {
    console.error("[actionErr sanitized]", error);
  }
  return { ok: false, error: friendly };
}
