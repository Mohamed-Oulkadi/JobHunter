import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { getServerEnv } from "@/lib/env";
import { parseWithSchema } from "@/lib/validations/common";
import { clipJobSchema } from "@/lib/validations/ingest.schema";
import { UnauthorizedError, ValidationError } from "@/server/errors";
import { verifyApiKey } from "@/server/services/api-key.service";
import { ingestClippedJob } from "@/server/services/job-parser.service";

export const dynamic = "force-dynamic";

const CLIP_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "private, no-store",
};

function withClipCors(response: NextResponse): NextResponse {
  for (const [header, value] of Object.entries(CLIP_CORS_HEADERS)) {
    response.headers.set(header, value);
  }
  return response;
}

/**
 * OPTIONS /api/ingest/clip
 * Scoped CORS preflight for browser bookmarklet clipping from external career sites.
 */
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CLIP_CORS_HEADERS,
  });
}

/**
 * POST /api/ingest/clip
 * Clips an open browser job tab into the user's SAVED column using Bearer API key authentication.
 */
export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization") ?? "";
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const plaintextKey = bearerMatch?.[1]?.trim() ?? "";

    const auth = plaintextKey ? await verifyApiKey(plaintextKey) : null;
    if (!auth) {
      throw new UnauthorizedError("Invalid or revoked Personal API Key.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const input = parseWithSchema(clipJobSchema, body);
    const result = await ingestClippedJob(auth.userId, input);
    const baseUrl = getServerEnv().BETTER_AUTH_URL.replace(/\/+$/, "");
    const appUrl = `${baseUrl}/?appId=${result.application.id}`;

    if (result.duplicate) {
      return withClipCors(
        NextResponse.json(
          {
            duplicate: true,
            applicationId: result.application.id,
            companyName: result.application.companyName,
            roleTitle: result.application.roleTitle,
            status: result.application.status,
            appUrl,
          },
          { status: 200 },
        ),
      );
    }

    try {
      revalidatePath("/");
    } catch {
      // Safe no-op outside Next runtime request cache
    }

    return withClipCors(
      NextResponse.json(
        {
          duplicate: false,
          applicationId: result.application.id,
          companyName: result.application.companyName,
          roleTitle: result.application.roleTitle,
          status: result.application.status,
          appUrl,
        },
        { status: 201 },
      ),
    );
  } catch (error) {
    return withClipCors(handleApiError(error, "api/ingest/clip"));
  }
}
