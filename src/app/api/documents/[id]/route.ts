import { Readable } from "node:stream";
import { NextResponse, type NextRequest } from "next/server";
import { buildPdfContentDisposition, handleApiError } from "@/lib/api-response";
import { requireAuthUser } from "@/lib/session";
import { getDocumentDownload } from "@/server/services/document.service";

export const dynamic = "force-dynamic";

/**
 * GET /api/documents/[id]
 * Verifies session + document ownership and streams the PDF from StorageProvider.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuthUser();
    const { id } = await context.params;
    const isDownload = request.nextUrl.searchParams.get("download") === "1";

    const { document, stream } = await getDocumentDownload(user.id, id);
    const webStream = Readable.toWeb(stream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(document.fileSizeBytes),
        "Cache-Control": "private, no-store",
        "Content-Disposition": buildPdfContentDisposition(
          document.originalFileName,
          isDownload ? "attachment" : "inline",
        ),
      },
    });
  } catch (error) {
    return handleApiError(error, "api/documents/[id]");
  }
}
