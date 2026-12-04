import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db as defaultDb } from "@/db";
import {
  applicationContacts,
  applicationEvents,
  contacts,
  jobApplications,
  outreachTemplates,
  type ApplicationContactRecord,
  type ApplicationEvent,
  type ApplicationStatus,
  type ContactRecord,
  type OutreachTemplateRecord,
} from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import {
  contactFilterSchema,
  createAndLinkContactSchema,
  createContactSchema,
  createOutreachTemplateSchema,
  linkContactSchema,
  markContactReachedOutSchema,
  unlinkContactSchema,
  updateContactSchema,
  updateOutreachTemplateSchema,
  type ContactFilterInput,
  type CreateAndLinkContactInput,
  type CreateContactInput,
  type CreateOutreachTemplateInput,
  type UpdateContactInput,
  type UpdateOutreachTemplateInput,
} from "@/lib/validations/contacts.schema";
import { NotFoundError } from "@/server/errors";
import {
  assertApplicationOwned,
  assertContactOwned,
  escapeLikePattern,
  type ServiceDeps,
} from "./helpers";

export interface LinkedApplicationSummary {
  id: string;
  companyName: string;
  roleTitle: string;
  status: ApplicationStatus;
  roleInProcess: string | null;
}

export type ContactWithApplications = ContactRecord & {
  linkedApplicationCount: number;
  linkedApplications: LinkedApplicationSummary[];
};

export interface MarkReachedOutDeps extends ServiceDeps {
  note?: string | null;
}

export interface MarkReachedOutResult {
  contact: ContactRecord;
  event: ApplicationEvent | null;
}

export interface CreateAndLinkContactResult {
  contact: ContactRecord;
  link: ApplicationContactRecord;
}

/**
 * Lists contacts owned by userId with optional search/relationship/company filters
 * and batched linked application summaries (zero N+1 queries).
 */
export async function listContacts(
  userId: string,
  rawFilters: ContactFilterInput = {},
  deps: ServiceDeps = {},
): Promise<ContactWithApplications[]> {
  const db = deps.db ?? defaultDb;
  const filters = parseWithSchema(contactFilterSchema, rawFilters);

  const conditions: SQL[] = [eq(contacts.userId, userId)];

  if (filters.relationship) {
    conditions.push(eq(contacts.relationship, filters.relationship));
  }

  if (filters.companyName) {
    conditions.push(
      ilike(contacts.companyName, `%${escapeLikePattern(filters.companyName)}%`),
    );
  }

  if (filters.q) {
    const pattern = `%${escapeLikePattern(filters.q)}%`;
    const searchCond = or(
      ilike(contacts.fullName, pattern),
      ilike(contacts.companyName, pattern),
      ilike(contacts.jobTitle, pattern),
      ilike(contacts.email, pattern),
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const contactRows = await db
    .select()
    .from(contacts)
    .where(and(...conditions))
    .orderBy(desc(contacts.updatedAt), asc(contacts.fullName));

  if (contactRows.length === 0) {
    return [];
  }

  const contactIds = contactRows.map((c) => c.id);
  const linkedRows = await db
    .select({
      contactId: applicationContacts.contactId,
      id: jobApplications.id,
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
      status: jobApplications.status,
      roleInProcess: applicationContacts.roleInProcess,
    })
    .from(applicationContacts)
    .innerJoin(
      jobApplications,
      eq(applicationContacts.applicationId, jobApplications.id),
    )
    .where(
      and(
        inArray(applicationContacts.contactId, contactIds),
        eq(jobApplications.userId, userId),
      ),
    )
    .orderBy(asc(jobApplications.companyName), asc(jobApplications.roleTitle));

  const appsByContactId = new Map<string, LinkedApplicationSummary[]>();
  for (const row of linkedRows) {
    const entry: LinkedApplicationSummary = {
      id: row.id,
      companyName: row.companyName,
      roleTitle: row.roleTitle,
      status: row.status,
      roleInProcess: row.roleInProcess,
    };
    const existing = appsByContactId.get(row.contactId);
    if (existing) {
      existing.push(entry);
    } else {
      appsByContactId.set(row.contactId, [entry]);
    }
  }

  return contactRows.map((contact) => {
    const linkedApplications = appsByContactId.get(contact.id) ?? [];
    return {
      ...contact,
      linkedApplicationCount: linkedApplications.length,
      linkedApplications,
    };
  });
}

/**
 * Creates a new contact scoped to the verified user.
 */
export async function createContact(
  userId: string,
  rawInput: CreateContactInput,
  deps: ServiceDeps = {},
): Promise<ContactRecord> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createContactSchema, rawInput);

  const [created] = await db
    .insert(contacts)
    .values({
      userId,
      fullName: input.fullName,
      companyName: input.companyName,
      jobTitle: input.jobTitle ?? null,
      relationship: input.relationship,
      email: input.email ?? null,
      linkedinUrl: input.linkedinUrl ?? null,
      lastContactedAt: input.lastContactedAt ?? null,
      notes: input.notes ?? null,
    })
    .returning();

  return created;
}

/**
 * Updates an owned contact scoped by userId.
 */
export async function updateContact(
  userId: string,
  contactId: string,
  rawInput: UpdateContactInput,
  deps: ServiceDeps = {},
): Promise<ContactRecord> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, contactId);
  const input = parseWithSchema(updateContactSchema, rawInput);

  const updateValues: Partial<typeof contacts.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.fullName !== undefined) updateValues.fullName = input.fullName;
  if (input.companyName !== undefined) updateValues.companyName = input.companyName;
  if (input.jobTitle !== undefined) updateValues.jobTitle = input.jobTitle;
  if (input.relationship !== undefined) updateValues.relationship = input.relationship;
  if (input.email !== undefined) updateValues.email = input.email;
  if (input.linkedinUrl !== undefined) updateValues.linkedinUrl = input.linkedinUrl;
  if (input.lastContactedAt !== undefined) {
    updateValues.lastContactedAt = input.lastContactedAt;
  }
  if (input.notes !== undefined) updateValues.notes = input.notes;

  const [updated] = await db
    .update(contacts)
    .set(updateValues)
    .where(and(eq(contacts.id, validId), eq(contacts.userId, userId)))
    .returning();

  if (!updated) {
    throw new NotFoundError("Contact not found.");
  }

  return updated;
}

/**
 * Deletes an owned contact and cascades to application_contacts links.
 */
export async function deleteContact(
  userId: string,
  contactId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, contactId);

  const deleted = await db
    .delete(contacts)
    .where(and(eq(contacts.id, validId), eq(contacts.userId, userId)))
    .returning({ id: contacts.id });

  if (deleted.length === 0) {
    throw new NotFoundError("Contact not found.");
  }
}

/**
 * Atomically stamps contacts.lastContactedAt = now() and, when applicationId is
 * supplied, inserts a FOLLOW_UP timeline event on the owned application.
 */
export async function markContactReachedOut(
  userId: string,
  contactId: string,
  applicationId?: string,
  deps: MarkReachedOutDeps = {},
): Promise<MarkReachedOutResult> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(markContactReachedOutSchema, {
    contactId,
    applicationId,
    note: deps.note,
  });

  return db.transaction(async (tx) => {
    const existingContact = await assertContactOwned(tx, userId, input.contactId);
    const now = new Date();

    const [updatedContact] = await tx
      .update(contacts)
      .set({
        lastContactedAt: now,
        updatedAt: now,
      })
      .where(and(eq(contacts.id, input.contactId), eq(contacts.userId, userId)))
      .returning();

    if (!updatedContact) {
      throw new NotFoundError("Contact not found.");
    }

    let createdEvent: ApplicationEvent | null = null;
    if (input.applicationId) {
      await assertApplicationOwned(tx, userId, input.applicationId);

      const defaultDetails = existingContact.jobTitle
        ? `Logged outreach to ${existingContact.fullName} (${existingContact.jobTitle}) at ${existingContact.companyName}.`
        : `Logged outreach to ${existingContact.fullName} at ${existingContact.companyName}.`;

      [createdEvent] = await tx
        .insert(applicationEvents)
        .values({
          applicationId: input.applicationId,
          eventType: "FOLLOW_UP",
          title: `Outreach to ${existingContact.fullName}`,
          details: input.note ?? defaultDetails,
          eventDate: now,
        })
        .returning();

      await tx
        .update(jobApplications)
        .set({ updatedAt: now })
        .where(
          and(
            eq(jobApplications.id, input.applicationId),
            eq(jobApplications.userId, userId),
          ),
        );
    }

    return {
      contact: updatedContact,
      event: createdEvent,
    };
  });
}

/**
 * Links an owned contact to an owned job application, verifying ownership of both
 * entities before writing to application_contacts.
 */
export async function linkContactToApplication(
  userId: string,
  applicationId: string,
  contactId: string,
  roleInProcess?: string | null,
  deps: ServiceDeps = {},
): Promise<ApplicationContactRecord> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(linkContactSchema, {
    applicationId,
    contactId,
    roleInProcess,
  });

  return db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);
    await assertContactOwned(tx, userId, input.contactId);

    const [linked] = await tx
      .insert(applicationContacts)
      .values({
        applicationId: input.applicationId,
        contactId: input.contactId,
        roleInProcess: input.roleInProcess ?? null,
      })
      .onConflictDoUpdate({
        target: [applicationContacts.applicationId, applicationContacts.contactId],
        set:
          input.roleInProcess !== undefined
            ? { roleInProcess: input.roleInProcess }
            : { linkedAt: sql`${applicationContacts.linkedAt}` },
      })
      .returning();

    return linked;
  });
}

/**
 * Atomically creates a new contact and links it to an owned job application.
 */
export async function createAndLinkContact(
  userId: string,
  rawInput: CreateAndLinkContactInput,
  deps: ServiceDeps = {},
): Promise<CreateAndLinkContactResult> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createAndLinkContactSchema, rawInput);

  return db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);

    const [createdContact] = await tx
      .insert(contacts)
      .values({
        userId,
        fullName: input.fullName,
        companyName: input.companyName,
        jobTitle: input.jobTitle ?? null,
        relationship: input.relationship,
        email: input.email ?? null,
        linkedinUrl: input.linkedinUrl ?? null,
        lastContactedAt: input.lastContactedAt ?? null,
        notes: input.notes ?? null,
      })
      .returning();

    const [link] = await tx
      .insert(applicationContacts)
      .values({
        applicationId: input.applicationId,
        contactId: createdContact.id,
        roleInProcess: input.roleInProcess ?? null,
      })
      .returning();

    return { contact: createdContact, link };
  });
}

/**
 * Unlinks an owned contact from an owned job application without deleting either record.
 */
export async function unlinkContactFromApplication(
  userId: string,
  applicationId: string,
  contactId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(unlinkContactSchema, {
    applicationId,
    contactId,
  });

  await db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);
    await assertContactOwned(tx, userId, input.contactId);

    await tx
      .delete(applicationContacts)
      .where(
        and(
          eq(applicationContacts.applicationId, input.applicationId),
          eq(applicationContacts.contactId, input.contactId),
        ),
      );
  });
}

/**
 * Lists all outreach templates owned by userId.
 */
export async function listTemplates(
  userId: string,
  deps: ServiceDeps = {},
): Promise<OutreachTemplateRecord[]> {
  const db = deps.db ?? defaultDb;

  return db
    .select()
    .from(outreachTemplates)
    .where(eq(outreachTemplates.userId, userId))
    .orderBy(asc(outreachTemplates.category), asc(outreachTemplates.name));
}

/**
 * Creates a reusable outreach message template scoped to userId.
 */
export async function createTemplate(
  userId: string,
  rawInput: CreateOutreachTemplateInput,
  deps: ServiceDeps = {},
): Promise<OutreachTemplateRecord> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createOutreachTemplateSchema, rawInput);

  const [created] = await db
    .insert(outreachTemplates)
    .values({
      userId,
      name: input.name,
      category: input.category,
      subjectTemplate: input.subjectTemplate ?? null,
      bodyTemplate: input.bodyTemplate,
    })
    .returning();

  return created;
}

/**
 * Updates an owned outreach message template.
 */
export async function updateTemplate(
  userId: string,
  templateId: string,
  rawInput: UpdateOutreachTemplateInput,
  deps: ServiceDeps = {},
): Promise<OutreachTemplateRecord> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, templateId);
  const input = parseWithSchema(updateOutreachTemplateSchema, rawInput);

  const updateValues: Partial<typeof outreachTemplates.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updateValues.name = input.name;
  if (input.category !== undefined) updateValues.category = input.category;
  if (input.subjectTemplate !== undefined) {
    updateValues.subjectTemplate = input.subjectTemplate;
  }
  if (input.bodyTemplate !== undefined) {
    updateValues.bodyTemplate = input.bodyTemplate;
  }

  const [updated] = await db
    .update(outreachTemplates)
    .set(updateValues)
    .where(
      and(
        eq(outreachTemplates.id, validId),
        eq(outreachTemplates.userId, userId),
      ),
    )
    .returning();

  if (!updated) {
    throw new NotFoundError("Outreach template not found.");
  }

  return updated;
}

/**
 * Deletes an owned outreach message template.
 */
export async function deleteTemplate(
  userId: string,
  templateId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, templateId);

  const deleted = await db
    .delete(outreachTemplates)
    .where(
      and(
        eq(outreachTemplates.id, validId),
        eq(outreachTemplates.userId, userId),
      ),
    )
    .returning({ id: outreachTemplates.id });

  if (deleted.length === 0) {
    throw new NotFoundError("Outreach template not found.");
  }
}
