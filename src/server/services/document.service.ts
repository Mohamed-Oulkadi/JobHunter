import path from "node:path";
import type { Readable } from "node:stream";
import { and, desc, eq, sql } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import {
  applicationDocuments,
  documents,
  type DocumentRecord,
} from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import {
  attachDocumentSchema,
  renameDocumentSchema,
  uploadDocumentMetadataSchema,
  type AttachDocumentInput,
  type RenameDocumentInput,
  type UploadDocumentMetadataInput,
} from "@/lib/validations/document";
import { NotFoundError, ValidationError } from "@/server/errors";
import { getStorageProvider, type StorageProvider } from "@/server/storage";
import {
  assertApplicationOwned,
  assertDocumentOwned,
  type ServiceDeps,
} from "./helpers";

export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set(["application/pdf"]);
export const PDF_MAGIC_BYTES = Buffer.from("%PDF-", "ascii");

export interface UploadPdfFileInput {
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
}

export type DocumentWithUsage = DocumentRecord & {
  linkedApplicationCount: number;
};

export interface DocumentServiceDeps extends ServiceDeps {
  storage?: StorageProvider;
}

/**
 * Validates file size (<= 5MB), MIME type (application/pdf), and %PDF- magic bytes.
 */
export function validatePdfFile(file: UploadPdfFileInput): void {
  if (!Buffer.isBuffer(file.buffer) || file.buffer.byteLength <= 0) {
    throw new ValidationError("Uploaded file cannot be empty.");
  }

  if (file.buffer.byteLength > MAX_DOCUMENT_SIZE_BYTES) {
    throw new ValidationError("File size exceeds the 5MB maximum limit.");
  }

  const normalizedMime = file.mimeType.trim().toLowerCase();
  if (!ALLOWED_DOCUMENT_MIME_TYPES.has(normalizedMime)) {
    throw new ValidationError("Only application/pdf uploads are permitted.");
  }

  const hasPdfMagicBytes =
    file.buffer.byteLength >= PDF_MAGIC_BYTES.byteLength &&
    file.buffer.subarray(0, PDF_MAGIC_BYTES.byteLength).equals(PDF_MAGIC_BYTES);

  if (!hasPdfMagicBytes) {
    throw new ValidationError("File failed PDF magic-byte (%PDF-) signature verification.");
  }
}

/**
 * Validates, stores a PDF via StorageProvider, inserts metadata in PostgreSQL,
 * and optionally attaches the new document to an owned job application.
 */
export async function uploadAndAttachDocument(
  userId: string,
  rawMetadata: UploadDocumentMetadataInput,
  file: UploadPdfFileInput,
  applicationId?: string,
  deps: DocumentServiceDeps = {},
): Promise<DocumentRecord> {
  const db = deps.db ?? defaultDb;
  const storage = deps.storage ?? getStorageProvider();

  const metadata = parseWithSchema(uploadDocumentMetadataSchema, rawMetadata);
  validatePdfFile(file);

  let validApplicationId: string | undefined;
  if (applicationId !== undefined && applicationId.trim().length > 0) {
    validApplicationId = parseWithSchema(uuidSchema, applicationId);
    await assertApplicationOwned(db, userId, validApplicationId);
  }

  const safeOriginalName = path.basename(file.originalFileName.trim()) || "document.pdf";
  const stored = await storage.upload({
    buffer: file.buffer,
    extension: ".pdf",
  });

  try {
    return await db.transaction(async (tx) => {
      if (validApplicationId) {
        await assertApplicationOwned(tx, userId, validApplicationId);
      }

      const [created] = await tx
        .insert(documents)
        .values({
          userId,
          label: metadata.label,
          docType: metadata.docType,
          language: metadata.language,
          originalFileName: safeOriginalName,
          storageKey: stored.storageKey,
          fileSizeBytes: stored.fileSizeBytes,
        })
        .returning();

      if (validApplicationId) {
        await tx
          .insert(applicationDocuments)
          .values({
            applicationId: validApplicationId,
            documentId: created.id,
          })
          .onConflictDoNothing();
      }

      return created;
    });
  } catch (error) {
    await storage.delete(stored.storageKey).catch(() => undefined);
    throw error;
  }
}

/**
 * Validates and stores a PDF document via StorageProvider, then persists metadata in PostgreSQL.
 */
export async function uploadDocument(
  userId: string,
  rawMetadata: UploadDocumentMetadataInput,
  file: UploadPdfFileInput,
  deps: DocumentServiceDeps = {},
): Promise<DocumentRecord> {
  return uploadAndAttachDocument(userId, rawMetadata, file, undefined, deps);
}

/**
 * Lists documents owned by userId along with the count of linked applications.
 */
export async function listDocuments(
  userId: string,
  deps: DocumentServiceDeps = {},
): Promise<DocumentWithUsage[]> {
  const db = deps.db ?? defaultDb;

  const rows = await db
    .select({
      id: documents.id,
      userId: documents.userId,
      label: documents.label,
      docType: documents.docType,
      language: documents.language,
      originalFileName: documents.originalFileName,
      storageKey: documents.storageKey,
      fileSizeBytes: documents.fileSizeBytes,
      uploadedAt: documents.uploadedAt,
      linkedApplicationCount: sql<number>`count(${applicationDocuments.applicationId})::int`,
    })
    .from(documents)
    .leftJoin(
      applicationDocuments,
      eq(documents.id, applicationDocuments.documentId),
    )
    .where(eq(documents.userId, userId))
    .groupBy(documents.id)
    .orderBy(desc(documents.uploadedAt));

  return rows;
}

/**
 * Links an owned document to an owned job application.
 */
export async function attachDocumentToApplication(
  userId: string,
  rawInput: AttachDocumentInput,
  deps: DocumentServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(attachDocumentSchema, rawInput);

  await db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);
    await assertDocumentOwned(tx, userId, input.documentId);

    await tx
      .insert(applicationDocuments)
      .values({
        applicationId: input.applicationId,
        documentId: input.documentId,
      })
      .onConflictDoNothing();
  });
}

/**
 * Unlinks an owned document from an owned job application.
 */
export async function detachDocumentFromApplication(
  userId: string,
  rawInput: AttachDocumentInput,
  deps: DocumentServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(attachDocumentSchema, rawInput);

  await db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);
    await assertDocumentOwned(tx, userId, input.documentId);

    await tx
      .delete(applicationDocuments)
      .where(
        and(
          eq(applicationDocuments.applicationId, input.applicationId),
          eq(applicationDocuments.documentId, input.documentId),
        ),
      );
  });
}

/**
 * Retrieves document metadata and a readable binary stream for an owned document.
 */
export async function getDocumentDownload(
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<{ document: DocumentRecord; stream: Readable }> {
  const db = deps.db ?? defaultDb;
  const storage = deps.storage ?? getStorageProvider();
  const validId = parseWithSchema(uuidSchema, documentId);

  const doc = await assertDocumentOwned(db, userId, validId);
  const stream = await storage.getStream(doc.storageKey);

  return { document: doc, stream };
}

/**
 * Renames an owned document's display label.
 */
export async function renameDocument(
  userId: string,
  documentId: string,
  rawInput: RenameDocumentInput,
  deps: DocumentServiceDeps = {},
): Promise<DocumentRecord> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, documentId);
  const input = parseWithSchema(renameDocumentSchema, rawInput);

  const [updated] = await db
    .update(documents)
    .set({ label: input.label })
    .where(and(eq(documents.id, validId), eq(documents.userId, userId)))
    .returning();

  if (!updated) {
    throw new NotFoundError("Document not found.");
  }

  return updated;
}

/**
 * Deletes an owned document record and removes its stored binary from StorageProvider.
 */
export async function deleteDocument(
  userId: string,
  documentId: string,
  deps: DocumentServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const storage = deps.storage ?? getStorageProvider();
  const validId = parseWithSchema(uuidSchema, documentId);

  const [deleted] = await db
    .delete(documents)
    .where(and(eq(documents.id, validId), eq(documents.userId, userId)))
    .returning();

  if (!deleted) {
    throw new NotFoundError("Document not found.");
  }

  await storage.delete(deleted.storageKey);
}
