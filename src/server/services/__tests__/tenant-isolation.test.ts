import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError } from "@/server/errors";
import {
  attachDocumentToApplication,
  createApplication,
  createEvent,
  deleteApplication,
  deleteDocument,
  deleteEvent,
  detachDocumentFromApplication,
  getApplicationById,
  getDocumentDownload,
  listApplications,
  listDocuments,
  listEvents,
  moveApplication,
  updateApplication,
  updateEvent,
  uploadDocument,
} from "@/server/services";
import {
  cleanupTestStorage,
  cleanupTestUsers,
  createTestStorage,
  createTestUser,
  createValidPdfBuffer,
} from "./test-helpers";

describe("Tenant Isolation (Security)", () => {
  afterEach(async () => {
    await cleanupTestUsers();
    await cleanupTestStorage();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("prevents User A from reading, updating, moving, or deleting User B applications and events", async () => {
    const userA = await createTestUser("user-a");
    const userB = await createTestUser("user-b");

    const userBApp = await createApplication(userB, {
      companyName: "Secret Corp",
      roleTitle: "Staff Engineer",
      status: "SAVED",
    });

    const userBEvent = await createEvent(userB, {
      applicationId: userBApp.id,
      eventType: "NOTE",
      title: "Private recruiter feedback",
      eventDate: new Date("2026-12-01T10:00:00Z"),
    });

    const userAList = await listApplications(userA);
    expect(userAList).toEqual([]);

    const readResult = await getApplicationById(userA, userBApp.id);
    expect(readResult).toBeNull();

    await expect(
      updateApplication(userA, userBApp.id, { roleTitle: "Hacked Title" }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      moveApplication(userA, {
        applicationId: userBApp.id,
        targetStatus: "APPLIED",
        targetOrder: 0,
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(deleteApplication(userA, userBApp.id)).rejects.toThrow(NotFoundError);

    await expect(listEvents(userA, userBApp.id)).rejects.toThrow(NotFoundError);
    await expect(
      createEvent(userA, {
        applicationId: userBApp.id,
        eventType: "FOLLOW_UP",
        title: "Cross-tenant event",
        eventDate: new Date(),
      }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateEvent(userA, userBEvent.id, { title: "Tampered" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteEvent(userA, userBEvent.id)).rejects.toThrow(NotFoundError);

    const stillOwned = await getApplicationById(userB, userBApp.id);
    expect(stillOwned).not.toBeNull();
    expect(stillOwned?.roleTitle).toBe("Staff Engineer");
    expect(stillOwned?.events).toHaveLength(1);
  });

  it("prevents User A from listing, downloading, deleting, or attaching User B documents", async () => {
    const userA = await createTestUser("doc-user-a");
    const userB = await createTestUser("doc-user-b");
    const storage = createTestStorage();

    const userAApp = await createApplication(userA, {
      companyName: "Alpha Inc",
      roleTitle: "Backend Engineer",
    });
    const userBApp = await createApplication(userB, {
      companyName: "Beta Inc",
      roleTitle: "Frontend Engineer",
    });

    const userADoc = await uploadDocument(
      userA,
      { label: "User A Resume", docType: "RESUME", language: "EN" },
      {
        originalFileName: "a-resume.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer("User A PDF"),
      },
      { storage },
    );

    const userBDoc = await uploadDocument(
      userB,
      { label: "User B Confidential Resume", docType: "RESUME", language: "EN" },
      {
        originalFileName: "b-resume.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer("User B PDF"),
      },
      { storage },
    );

    const userADocs = await listDocuments(userA, { storage });
    expect(userADocs.map((d) => d.id)).toEqual([userADoc.id]);

    await expect(
      getDocumentDownload(userA, userBDoc.id, { storage }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      deleteDocument(userA, userBDoc.id, { storage }),
    ).rejects.toThrow(NotFoundError);

    // User A cannot attach User B's document to User A's application
    await expect(
      attachDocumentToApplication(userA, {
        applicationId: userAApp.id,
        documentId: userBDoc.id,
      }),
    ).rejects.toThrow(NotFoundError);

    // User A cannot attach User A's document to User B's application
    await expect(
      attachDocumentToApplication(userA, {
        applicationId: userBApp.id,
        documentId: userADoc.id,
      }),
    ).rejects.toThrow(NotFoundError);

    // User B attaches their own doc; User A cannot detach it
    await attachDocumentToApplication(userB, {
      applicationId: userBApp.id,
      documentId: userBDoc.id,
    });
    await expect(
      detachDocumentFromApplication(userA, {
        applicationId: userBApp.id,
        documentId: userBDoc.id,
      }),
    ).rejects.toThrow(NotFoundError);

    const userBDetail = await getApplicationById(userB, userBApp.id);
    expect(userBDetail?.documents.map((d) => d.id)).toEqual([userBDoc.id]);
  });
});
