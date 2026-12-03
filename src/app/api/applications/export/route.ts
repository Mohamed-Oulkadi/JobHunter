import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { serializeApplicationsToCsv } from "@/lib/csv";
import { requireAuthUser } from "@/lib/session";
import { applicationFilterSchema } from "@/lib/validations/application";
import { ValidationError } from "@/server/errors";
import { getApplicationsForCsvExport } from "@/server/services/application.service";
import { todayIsoDate } from "@/server/services/helpers";

export const dynamic = "force-dynamic";

/**
 * GET /api/applications/export
 * Exports the authenticated user's filtered job applications as RFC 4180 CSV.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await requireAuthUser();
    const params = request.nextUrl.searchParams;

    const rawStatus = params.get("status");
    const rawWorkMode = params.get("workMode");
    const rawMinPriority = params.get("minPriority");
    const rawSearch = params.get("q");
    const rawShowClosed = params.get("showClosed");
    const rawSortBy = params.get("sortBy");
    const rawSortOrder = params.get("sortOrder");

    let parsedMinPriority: number | undefined;
    if (rawMinPriority !== null && rawMinPriority.trim() !== "") {
      const numeric = Number(rawMinPriority);
      if (!Number.isInteger(numeric)) {
        throw new ValidationError("minPriority must be an integer between 1 and 5.");
      }
      parsedMinPriority = numeric;
    }

    const filterInput = applicationFilterSchema.safeParse({
      search: rawSearch && rawSearch.trim().length > 0 ? rawSearch.trim() : undefined,
      status: rawStatus && rawStatus !== "ALL" ? rawStatus : undefined,
      workMode: rawWorkMode && rawWorkMode !== "ALL" ? rawWorkMode : undefined,
      minPriority: parsedMinPriority,
      showClosed: rawShowClosed === "true",
      sortBy: rawSortBy && rawSortBy.trim().length > 0 ? rawSortBy : undefined,
      sortOrder: rawSortOrder && rawSortOrder.trim().length > 0 ? rawSortOrder : undefined,
    });

    if (!filterInput.success) {
      throw new ValidationError(
        filterInput.error.issues[0]?.message ?? "Invalid export filter parameters.",
      );
    }

    const rows = await getApplicationsForCsvExport(user.id, filterInput.data);
    const csvContent = serializeApplicationsToCsv(rows);
    const filename = `job-applications-${todayIsoDate()}.csv`;

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error, "api/applications/export");
  }
}
