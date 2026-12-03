import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";

/**
 * Maps domain and validation errors into structured JSON API error responses.
 */
export function handleApiError(error: unknown, context: string): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode },
    );
  }

  console.error(`[${context}] Unexpected API error:`, error);
  return NextResponse.json(
    { error: "An unexpected server error occurred." },
    { status: 500 },
  );
}

/**
 * Builds a header-safe Content-Disposition value for inline PDF viewing or attachment download.
 */
export function buildPdfContentDisposition(
  originalFileName: string,
  disposition: "inline" | "attachment",
): string {
  const withoutControls = originalFileName
    .replace(/[\r\n\0-\x1f\x7f]/g, "")
    .replace(/[/\\]/g, "_")
    .trim();

  const baseName = withoutControls.length > 0 ? withoutControls : "document.pdf";
  const asciiFallback = baseName
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const ensuredPdf = asciiFallback.toLowerCase().endsWith(".pdf")
    ? asciiFallback
    : `${asciiFallback}.pdf`;

  const encoded = encodeURIComponent(baseName)
    .replace(/['()]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/\*/g, "%2A");

  return `${disposition}; filename="${ensuredPdf}"; filename*=UTF-8''${encoded}`;
}
