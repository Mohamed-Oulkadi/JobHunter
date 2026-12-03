import { and, eq } from "drizzle-orm";
import type { DbClient } from "@/db";
import { documents, jobApplications, type DocumentRecord, type JobApplication } from "@/db/schema";
import { NotFoundError } from "@/server/errors";

export interface ServiceDeps {
  db?: DbClient;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentTimestampMs(): number {
  return Date.now();
}

/**
 * Verifies a job application exists and belongs to the authenticated user.
 */
export async function assertApplicationOwned(
  dbClient: DbClient,
  userId: string,
  applicationId: string,
): Promise<JobApplication> {
  const [application] = await dbClient
    .select()
    .from(jobApplications)
    .where(and(eq(jobApplications.id, applicationId), eq(jobApplications.userId, userId)))
    .limit(1);

  if (!application) {
    throw new NotFoundError("Application not found.");
  }

  return application;
}

/**
 * Verifies a document exists and belongs to the authenticated user.
 */
export async function assertDocumentOwned(
  dbClient: DbClient,
  userId: string,
  documentId: string,
): Promise<DocumentRecord> {
  const [document] = await dbClient
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
    .limit(1);

  if (!document) {
    throw new NotFoundError("Document not found.");
  }

  return document;
}
