import { and, eq } from "drizzle-orm";
import type { DbClient } from "@/db";
import {
  contacts,
  documents,
  jobApplications,
  outreachTemplates,
  type ContactRecord,
  type DocumentRecord,
  type JobApplication,
  type OutreachTemplateRecord,
} from "@/db/schema";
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

export function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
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

/**
 * Verifies a contact exists and belongs to the authenticated user.
 */
export async function assertContactOwned(
  dbClient: DbClient,
  userId: string,
  contactId: string,
): Promise<ContactRecord> {
  const [contact] = await dbClient
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, contactId), eq(contacts.userId, userId)))
    .limit(1);

  if (!contact) {
    throw new NotFoundError("Contact not found.");
  }

  return contact;
}

/**
 * Verifies an outreach template exists and belongs to the authenticated user.
 */
export async function assertTemplateOwned(
  dbClient: DbClient,
  userId: string,
  templateId: string,
): Promise<OutreachTemplateRecord> {
  const [template] = await dbClient
    .select()
    .from(outreachTemplates)
    .where(
      and(
        eq(outreachTemplates.id, templateId),
        eq(outreachTemplates.userId, userId),
      ),
    )
    .limit(1);

  if (!template) {
    throw new NotFoundError("Outreach template not found.");
  }

  return template;
}
