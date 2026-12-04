import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getCronSecret } from "@/lib/env";
import { pollDueWatchers } from "@/server/services/watcher.service";

export const dynamic = "force-dynamic";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

/**
 * POST /api/cron/poll-watchers
 * Scheduled worker endpoint gated by CRON_SECRET (>= 16 chars) using SHA-256 + timingSafeEqual.
 */
export async function POST(request: NextRequest) {
  const configuredSecret = getCronSecret();
  if (!configuredSecret) {
    return NextResponse.json(
      { error: "Cron worker not configured" },
      { status: 503 },
    );
  }

  const presentedToken = extractBearerToken(request.headers.get("authorization"));
  if (!presentedToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const presentedHash = sha256Digest(presentedToken);
  const expectedHash = sha256Digest(configuredSecret);

  if (!timingSafeEqual(presentedHash, expectedHash)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await pollDueWatchers();
    return NextResponse.json(summary, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/cron/poll-watchers] Scheduled poll failed:", error);
    return NextResponse.json(
      { error: "Failed to poll due watchers" },
      { status: 500 },
    );
  }
}
