import { NextResponse, type NextRequest } from "next/server";
import { toFriendlyErrorMessage } from "@/lib/action-result";
import { getCurrentStaff } from "@/lib/auth";
import {
  getKoompiObjectAccessUrl,
  isKoompiStorageConfigured,
  isValidStorageObjectId,
} from "@/lib/koompi-storage";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ objectId: string }> },
) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isKoompiStorageConfigured()) {
    return NextResponse.json(
      { error: "Object storage is not configured" },
      { status: 503 },
    );
  }

  const { objectId } = await context.params;
  if (!isValidStorageObjectId(objectId)) {
    return NextResponse.json({ error: "Invalid object ID" }, { status: 400 });
  }

  try {
    const access = await getKoompiObjectAccessUrl(objectId, 600);
    const upstream = await fetch(access.url, { cache: "no-store" });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: "Stored file not found" },
        { status: upstream.status === 404 ? 404 : 502 },
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const filename = (access.filename || `${objectId}.jpg`).replace(
      /["\r\n]/g,
      "",
    );
    const contentType =
      access.contentType ||
      upstream.headers.get("content-type") ||
      "image/jpeg";

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown_error";
    const status = /not found|404/i.test(msg) ? 404 : 502;
    return NextResponse.json(
      {
        error: toFriendlyErrorMessage(
          err,
          status === 404
            ? "File could not be found."
            : "Could not load file right now. Please try again."
        ),
      },
      { status },
    );
  }
}
