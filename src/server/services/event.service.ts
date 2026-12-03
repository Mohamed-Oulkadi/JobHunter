import { and, desc, eq } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import {
  applicationEvents,
  jobApplications,
  type ApplicationEvent,
} from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import {
  createEventSchema,
  updateEventSchema,
  type CreateEventInput,
  type UpdateEventInput,
} from "@/lib/validations/event";
import { NotFoundError } from "@/server/errors";
import { assertApplicationOwned, type ServiceDeps } from "./helpers";

/**
 * Lists timeline events for a job application owned by the verified user.
 */
export async function listEvents(
  userId: string,
  applicationId: string,
  deps: ServiceDeps = {},
): Promise<ApplicationEvent[]> {
  const db = deps.db ?? defaultDb;
  const validAppId = parseWithSchema(uuidSchema, applicationId);

  await assertApplicationOwned(db, userId, validAppId);

  return db
    .select()
    .from(applicationEvents)
    .where(eq(applicationEvents.applicationId, validAppId))
    .orderBy(desc(applicationEvents.eventDate), desc(applicationEvents.createdAt));
}

/**
 * Creates a timeline event after verifying the parent application belongs to userId.
 */
export async function createEvent(
  userId: string,
  rawInput: CreateEventInput,
  deps: ServiceDeps = {},
): Promise<ApplicationEvent> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createEventSchema, rawInput);

  return db.transaction(async (tx) => {
    await assertApplicationOwned(tx, userId, input.applicationId);

    const [created] = await tx
      .insert(applicationEvents)
      .values({
        applicationId: input.applicationId,
        eventType: input.eventType,
        title: input.title,
        details: input.details ?? null,
        eventDate: input.eventDate,
      })
      .returning();

    await tx
      .update(jobApplications)
      .set({ updatedAt: new Date() })
      .where(
        and(
          eq(jobApplications.id, input.applicationId),
          eq(jobApplications.userId, userId),
        ),
      );

    return created;
  });
}

/**
 * Updates a timeline event if its parent application belongs to userId.
 */
export async function updateEvent(
  userId: string,
  eventId: string,
  rawInput: UpdateEventInput,
  deps: ServiceDeps = {},
): Promise<ApplicationEvent> {
  const db = deps.db ?? defaultDb;
  const validEventId = parseWithSchema(uuidSchema, eventId);
  const input = parseWithSchema(updateEventSchema, rawInput);

  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({
        eventId: applicationEvents.id,
        applicationId: applicationEvents.applicationId,
      })
      .from(applicationEvents)
      .innerJoin(
        jobApplications,
        eq(applicationEvents.applicationId, jobApplications.id),
      )
      .where(
        and(
          eq(applicationEvents.id, validEventId),
          eq(jobApplications.userId, userId),
        ),
      )
      .limit(1);

    if (!owned) {
      throw new NotFoundError("Application event not found.");
    }

    const updateValues: Partial<typeof applicationEvents.$inferInsert> = {};
    if (input.eventType !== undefined) updateValues.eventType = input.eventType;
    if (input.title !== undefined) updateValues.title = input.title;
    if (input.details !== undefined) updateValues.details = input.details;
    if (input.eventDate !== undefined) updateValues.eventDate = input.eventDate;

    let updated: ApplicationEvent | undefined;
    if (Object.keys(updateValues).length > 0) {
      [updated] = await tx
        .update(applicationEvents)
        .set(updateValues)
        .where(eq(applicationEvents.id, validEventId))
        .returning();
    } else {
      [updated] = await tx
        .select()
        .from(applicationEvents)
        .where(eq(applicationEvents.id, validEventId))
        .limit(1);
    }

    if (!updated) {
      throw new NotFoundError("Application event not found.");
    }

    await tx
      .update(jobApplications)
      .set({ updatedAt: new Date() })
      .where(
        and(
          eq(jobApplications.id, owned.applicationId),
          eq(jobApplications.userId, userId),
        ),
      );

    return updated;
  });
}

/**
 * Deletes a timeline event if its parent application belongs to userId.
 */
export async function deleteEvent(
  userId: string,
  eventId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validEventId = parseWithSchema(uuidSchema, eventId);

  await db.transaction(async (tx) => {
    const [owned] = await tx
      .select({
        eventId: applicationEvents.id,
        applicationId: applicationEvents.applicationId,
      })
      .from(applicationEvents)
      .innerJoin(
        jobApplications,
        eq(applicationEvents.applicationId, jobApplications.id),
      )
      .where(
        and(
          eq(applicationEvents.id, validEventId),
          eq(jobApplications.userId, userId),
        ),
      )
      .limit(1);

    if (!owned) {
      throw new NotFoundError("Application event not found.");
    }

    await tx.delete(applicationEvents).where(eq(applicationEvents.id, validEventId));

    await tx
      .update(jobApplications)
      .set({ updatedAt: new Date() })
      .where(
        and(
          eq(jobApplications.id, owned.applicationId),
          eq(jobApplications.userId, userId),
        ),
      );
  });
}
