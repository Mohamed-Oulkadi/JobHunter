import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireAuthUser } from "@/lib/session";
import { parseWithSchema } from "@/lib/validations/common";
import { parseUrlSchema } from "@/lib/validations/ingest.schema";
import { ValidationError } from "@/server/errors";
import { parseJobUrlForUser } from "@/server/services/job-parser.service";

export const dynamic = "force-dynamic";

/**
 * POST /api/ingest/parse-url
 * Authenticated server-side SSRF-safe URL fetcher and job posting metadata extractor.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const input = parseWithSchema(parseUrlSchema, body);
    const result = await parseJobUrlForUser(user.id, input.url);

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "api/ingest/parse-url");
  }
}
