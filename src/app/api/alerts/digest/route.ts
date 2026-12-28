import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { StaffRole } from "@/generated/prisma/client";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import {
  buildOperationsAlertDigest,
  digestHasAlerts,
  dispatchOperationsAlerts,
  formatAlertDigestMessage,
  getAlertConfigurationStatus,
} from "@/lib/alerts";
import { getCurrentStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(request: NextRequest): boolean {
  const configuredSecret = process.env.ALERTS_CRON_SECRET?.trim();
  if (!configuredSecret) return false;

  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;

  const expectedDigest = createHash("sha256").update(configuredSecret).digest();
  const providedDigest = createHash("sha256").update(provided).digest();
  return timingSafeEqual(expectedDigest, providedDigest);
}

async function authorizeAlertRequest(
  request: NextRequest,
): Promise<NextResponse | null> {
  if (isAuthorizedCronRequest(request)) {
    return null;
  }

  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (staff.role !== StaffRole.ADMIN && staff.role !== StaffRole.MANAGER) {
    return NextResponse.json(
      { error: "Forbidden: Manager or Admin access required" },
      { status: 403 },
    );
  }
  return null;
}

export async function GET(request: NextRequest) {
  const authError = await authorizeAlertRequest(request);
  if (authError) return authError;

  const config = getAlertConfigurationStatus();
  const digest = await buildOperationsAlertDigest();
  const message = formatAlertDigestMessage(digest, process.env.APP_URL);

  return NextResponse.json({
    ok: true,
    hasAlerts: digestHasAlerts(digest),
    message,
    digest,
    config,
  });
}

export async function POST(request: NextRequest) {
  const authError = await authorizeAlertRequest(request);
  if (authError) return authError;

  try {
    const body = (await request.json().catch(() => null)) as {
      force?: boolean;
    } | null;
    const result = await dispatchOperationsAlerts({
      forceEmpty: Boolean(body?.force),
    });
    return NextResponse.json(result);
  } catch (err) {
    console.error(
      "Failed to dispatch operations alerts:",
      err instanceof Error ? err.message : "unknown_error",
    );
    return NextResponse.json(
      {
        ok: false,
        error: toFriendlyErrorMessage(
          err,
          "Could not send alerts right now. Please try again."
        ),
      },
      { status: 502 },
    );
  }
}
