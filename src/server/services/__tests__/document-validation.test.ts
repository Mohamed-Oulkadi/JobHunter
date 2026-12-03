import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  attachDocumentToApplication,
  createApplication,
  deleteDocument,
  getApplicationById,
  getDocumentDownload,
  listDocuments,
  MAX_DOCUMENT_SIZE_BYTES,
  renameDocument,
  uploadAndAttachDocument,
  uploadDocument,
} from "@/server/services";
import {
  cleanupTestStorage,
  cleanupTestUsers,
  createTestStorage,
  createTestUser,
  createValidPdfBuffer,
} from "./test-helpers";

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

describe("Document Upload Validation & Storage Lifecycle", () => {
  afterEach(async () => {
    await cleanupTestUsers();
    await cleanupTestStorage();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("rejects files exceeding 5MB even with valid PDF header and MIME type", async () => {
    const userId = await createTestUser("doc-size");
    const storage = createTestStorage();

    const oversizedPayload = Buffer.alloc(MAX_DOCUMENT_SIZE_BYTES + 1, 0x41);
    Buffer.from("%PDF-1.4\n", "ascii").copy(oversizedPayload, 0);

    await expect(
      uploadDocument(
        userId,
        { label: "Oversized CV", docType: "RESUME", language: "EN" },
        {
          originalFileName: "huge.pdf",
          mimeType: "application/pdf",
          buffer: oversizedPayload,
        },
        { storage },
      ),
    ).rejects.toThrow(ValidationError);

    const docs = await listDocuments(userId, { storage });
    expect(docs).toEqual([]);
  });

  it("rejects files lacking %PDF- magic bytes or with invalid MIME types", async () => {
    const userId = await createTestUser("doc-magic");
    const storage = createTestStorage();

    await expect(
      uploadDocument(
        userId,
        { label: "Fake PDF", docType: "RESUME", language: "EN" },
        {
          originalFileName: "spoofed.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("<html>not a pdf</html>", "utf8"),
        },
        { storage },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      uploadDocument(
        userId,
        { label: "Wrong MIME", docType: "COVER_LETTER", language: "EN" },
        {
          originalFileName: "cover.txt",
          mimeType: "text/plain",
          buffer: createValidPdfBuffer("Actually PDF bytes but wrong MIME"),
        },
        { storage },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      uploadDocument(
        userId,
        { label: "Empty File", docType: "OTHER", language: "EN" },
        {
          originalFileName: "empty.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.alloc(0),
        },
        { storage },
      ),
    ).rejects.toThrow(ValidationError);
  });

  it("stores valid PDFs with UUID storage keys, tracks usage count, streams download, and cleans up on delete", async () => {
    const userId = await createTestUser("doc-valid");
    const storage = createTestStorage();

    const exactBoundary = Buffer.alloc(MAX_DOCUMENT_SIZE_BYTES, 0x20);
    Buffer.from("%PDF-1.7\nBoundary Test", "ascii").copy(exactBoundary, 0);

    const doc = await uploadDocument(
      userId,
      { label: "Staff Engineer Resume", docType: "RESUME", language: "EN" },
      {
        originalFileName: "../../etc/passwd-resume.pdf",
        mimeType: "application/pdf",
        buffer: exactBoundary,
      },
      { storage },
    );

    expect(doc.originalFileName).toBe("passwd-resume.pdf");
    expect(doc.storageKey).toMatch(/^[0-9a-f-]+\.pdf$/i);
    expect(doc.fileSizeBytes).toBe(MAX_DOCUMENT_SIZE_BYTES);

    const app = await createApplication(userId, {
      companyName: "CloudScale",
      roleTitle: "Staff Engineer",
    });

    await attachDocumentToApplication(userId, {
      applicationId: app.id,
      documentId: doc.id,
    });

    const docs = await listDocuments(userId, { storage });
    expect(docs).toHaveLength(1);
    expect(docs[0].linkedApplicationCount).toBe(1);

    const downloaded = await getDocumentDownload(userId, doc.id, { storage });
    const downloadedBuffer = await streamToBuffer(downloaded.stream);
    expect(downloadedBuffer.equals(exactBoundary)).toBe(true);

    await deleteDocument(userId, doc.id, { storage });
    await expect(getDocumentDownload(userId, doc.id, { storage })).rejects.toThrow(
      NotFoundError,
    );
    await expect(storage.getStream(doc.storageKey)).rejects.toThrow(NotFoundError);
  });

  it("renames owned documents, atomically uploads and attaches, and blocks cross-tenant attachment", async () => {
    const userA = await createTestUser("doc-attach-a");
    const userB = await createTestUser("doc-attach-b");
    const storage = createTestStorage();

    const appA = await createApplication(userA, {
      companyName: "Stripe",
      roleTitle: "Backend Engineer",
    });

    const attachedDoc = await uploadAndAttachDocument(
      userA,
      { label: "Initial Label", docType: "COVER_LETTER", language: "EN" },
      {
        originalFileName: "cover-letter.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer("Cover letter content"),
      },
      appA.id,
      { storage },
    );

    const detail = await getApplicationById(userA, appA.id);
    expect(detail?.documents.map((d) => d.id)).toEqual([attachedDoc.id]);

    const renamed = await renameDocument(
      userA,
      attachedDoc.id,
      { label: "Updated Cover Letter" },
      { storage },
    );
    expect(renamed.label).toBe("Updated Cover Letter");

    await expect(
      renameDocument(userB, attachedDoc.id, { label: "Hijacked" }, { storage }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      uploadAndAttachDocument(
        userB,
        { label: "Cross Tenant", docType: "RESUME", language: "EN" },
        {
          originalFileName: "resume.pdf",
          mimeType: "application/pdf",
          buffer: createValidPdfBuffer("Unauthorized attach"),
        },
        appA.id,
        { storage },
      ),
    ).rejects.toThrow(NotFoundError);

    const userBDocs = await listDocuments(userB, { storage });
    expect(userBDocs).toEqual([]);
  });
});
