import { NextResponse, type NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireAuthUser } from "@/lib/session";
import { uploadDocumentMetadataSchema } from "@/lib/validations/document";
import { ValidationError } from "@/server/errors";
import {
  MAX_DOCUMENT_SIZE_BYTES,
  uploadAndAttachDocument,
} from "@/server/services/document.service";

export const dynamic = "force-dynamic";

function readOptionalFormString(value: FormDataEntryValue | null): string | undefined {
  if (value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ValidationError("Invalid form field value.");
  }
  return value;
}

/**
 * POST /api/documents/upload
 * Validates multipart PDF upload (MIME, %PDF- magic bytes, 5MB limit) and stores via StorageProvider.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuthUser();

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new ValidationError("Request body must be valid multipart/form-data.");
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ValidationError("A PDF file is required.");
    }

    if (fileEntry.size <= 0) {
      throw new ValidationError("Uploaded file cannot be empty.");
    }

    if (fileEntry.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new ValidationError("File size exceeds the 5MB maximum limit.");
    }

    const label = readOptionalFormString(formData.get("label")) ?? "";
    const docType = readOptionalFormString(formData.get("docType")) ?? "";
    const rawLanguage = readOptionalFormString(formData.get("language"));
    const language =
      rawLanguage !== undefined && rawLanguage.trim().length > 0
        ? rawLanguage
        : undefined;
    const rawApplicationId = readOptionalFormString(formData.get("applicationId"));
    const applicationId =
      rawApplicationId !== undefined && rawApplicationId.trim().length > 0
        ? rawApplicationId.trim()
        : undefined;

    const parsedMetadata = uploadDocumentMetadataSchema.safeParse({
      label,
      docType,
      language,
    });
    if (!parsedMetadata.success) {
      throw new ValidationError(
        parsedMetadata.error.issues[0]?.message ?? "Invalid document metadata.",
      );
    }

    const buffer = Buffer.from(await fileEntry.arrayBuffer());

    const created = await uploadAndAttachDocument(
      user.id,
      parsedMetadata.data,
      {
        originalFileName: fileEntry.name || "document.pdf",
        mimeType: fileEntry.type || "",
        buffer,
      },
      applicationId,
    );

    return NextResponse.json(
      {
        id: created.id,
        label: created.label,
        docType: created.docType,
        language: created.language,
        originalFileName: created.originalFileName,
        fileSizeBytes: created.fileSizeBytes,
        uploadedAt: created.uploadedAt.toISOString(),
        attachedApplicationId: applicationId ?? null,
      },
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    return handleApiError(error, "api/documents/upload");
  }
}
