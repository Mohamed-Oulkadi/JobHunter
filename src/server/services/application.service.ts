import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  lte,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db as defaultDb, type DbClient } from "@/db";
import {
  applicationDocuments,
  applicationEvents,
  documents,
  jobApplications,
  type ApplicationEvent,
  type ApplicationStatus,
  type DocumentRecord,
  type JobApplication,
} from "@/db/schema";
import {
  applicationFilterSchema,
  createApplicationSchema,
  moveApplicationSchema,
  updateApplicationSchema,
  type ApplicationFilterInput,
  type CreateApplicationInput,
  type MoveApplicationInput,
  type UpdateApplicationInput,
} from "@/lib/validations/application";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import { NotFoundError, ValidationError } from "@/server/errors";
import { assertApplicationOwned, todayIsoDate, type ServiceDeps } from "./helpers";

export type ApplicationDetail = JobApplication & {
  events: ApplicationEvent[];
  documents: DocumentRecord[];
};

export interface ApplicationCsvRow {
  id: string;
  companyName: string;
  roleTitle: string;
  status: ApplicationStatus;
  workMode: string;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  priorityRating: number;
  appliedDate: string | null;
  nextFollowUpDate: string | null;
  jobUrl: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

const SORT_COLUMNS = {
  boardOrder: jobApplications.boardOrder,
  updatedAt: jobApplications.updatedAt,
  createdAt: jobApplications.createdAt,
  appliedDate: jobApplications.appliedDate,
  nextFollowUpDate: jobApplications.nextFollowUpDate,
  priorityRating: jobApplications.priorityRating,
  companyName: jobApplications.companyName,
} as const;

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&");
}

async function applySavedToAppliedTransition(
  tx: DbClient,
  existing: JobApplication,
  nextStatus: ApplicationStatus | undefined,
  explicitAppliedDate: string | null | undefined,
): Promise<string | null | undefined> {
  if (existing.status !== "SAVED" || nextStatus !== "APPLIED") {
    return explicitAppliedDate;
  }

  const resolvedAppliedDate =
    explicitAppliedDate !== undefined
      ? explicitAppliedDate
      : (existing.appliedDate ?? todayIsoDate());

  await tx.insert(applicationEvents).values({
    applicationId: existing.id,
    eventType: "APPLIED",
    title: "Application submitted",
    details: `Moved ${existing.companyName} (${existing.roleTitle}) from SAVED to APPLIED.`,
    eventDate: new Date(),
  });

  return resolvedAppliedDate;
}

function buildFilterConditions(
  userId: string,
  filters: ReturnType<typeof applicationFilterSchema.parse>,
): SQL[] {
  const conditions: SQL[] = [eq(jobApplications.userId, userId)];

  if (filters.status) {
    if (Array.isArray(filters.status)) {
      if (filters.status.length > 0) {
        conditions.push(inArray(jobApplications.status, filters.status));
      }
    } else {
      conditions.push(eq(jobApplications.status, filters.status));
    }
  }

  if (filters.workMode) {
    conditions.push(eq(jobApplications.workMode, filters.workMode));
  }

  if (filters.search && filters.search.length > 0) {
    const pattern = `%${escapeLikePattern(filters.search)}%`;
    const searchCond = or(
      ilike(jobApplications.companyName, pattern),
      ilike(jobApplications.roleTitle, pattern),
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  if (filters.followUpDueOnly) {
    const today = todayIsoDate();
    conditions.push(
      isNotNull(jobApplications.nextFollowUpDate),
      lte(jobApplications.nextFollowUpDate, today),
      notInArray(jobApplications.status, ["REJECTED", "GHOSTED", "OFFER"]),
    );
  }

  return conditions;
}

/**
 * Lists job applications owned by the verified user with optional filtering and sorting.
 */
export async function listApplications(
  userId: string,
  rawFilters: ApplicationFilterInput = {},
  deps: ServiceDeps = {},
): Promise<JobApplication[]> {
  const db = deps.db ?? defaultDb;
  const filters = parseWithSchema(applicationFilterSchema, rawFilters);
  const conditions = buildFilterConditions(userId, filters);

  const sortColumn = SORT_COLUMNS[filters.sortBy];
  const primaryOrder = filters.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  return db
    .select()
    .from(jobApplications)
    .where(and(...conditions))
    .orderBy(primaryOrder, desc(jobApplications.updatedAt));
}

/**
 * Retrieves a single job application with its timeline events and linked documents.
 */
export async function getApplicationById(
  userId: string,
  applicationId: string,
  deps: ServiceDeps = {},
): Promise<ApplicationDetail | null> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, applicationId);

  const [application] = await db
    .select()
    .from(jobApplications)
    .where(and(eq(jobApplications.id, validId), eq(jobApplications.userId, userId)))
    .limit(1);

  if (!application) {
    return null;
  }

  const [events, linkedDocs] = await Promise.all([
    db
      .select()
      .from(applicationEvents)
      .where(eq(applicationEvents.applicationId, validId))
      .orderBy(desc(applicationEvents.eventDate), desc(applicationEvents.createdAt)),
    db
      .select({ document: documents })
      .from(applicationDocuments)
      .innerJoin(documents, eq(applicationDocuments.documentId, documents.id))
      .where(
        and(
          eq(applicationDocuments.applicationId, validId),
          eq(documents.userId, userId),
        ),
      )
      .orderBy(desc(documents.uploadedAt)),
  ]);

  return {
    ...application,
    events,
    documents: linkedDocs.map((row) => row.document),
  };
}

/**
 * Creates a new job application scoped to the verified user.
 */
export async function createApplication(
  userId: string,
  rawInput: CreateApplicationInput,
  deps: ServiceDeps = {},
): Promise<JobApplication> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createApplicationSchema, rawInput);

  return db.transaction(async (tx) => {
    let boardOrder = input.boardOrder;
    if (boardOrder === undefined) {
      const [maxRow] = await tx
        .select({
          maxOrder: sql<number>`coalesce(max(${jobApplications.boardOrder}), -1)::int`,
        })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.userId, userId),
            eq(jobApplications.status, input.status),
          ),
        );
      boardOrder = (maxRow?.maxOrder ?? -1) + 1;
    }

    const [created] = await tx
      .insert(jobApplications)
      .values({
        userId,
        companyName: input.companyName,
        roleTitle: input.roleTitle,
        status: input.status,
        workMode: input.workMode,
        location: input.location ?? null,
        salaryMin: input.salaryMin ?? null,
        salaryMax: input.salaryMax ?? null,
        currency: input.currency,
        jobUrl: input.jobUrl ?? null,
        jobDescriptionSnapshot: input.jobDescriptionSnapshot ?? null,
        priorityRating: input.priorityRating,
        appliedDate: input.appliedDate ?? null,
        nextFollowUpDate: input.nextFollowUpDate ?? null,
        notes: input.notes ?? null,
        boardOrder,
      })
      .returning();

    return created;
  });
}

/**
 * Updates an owned job application, enforcing salary bounds and SAVED -> APPLIED side effects.
 */
export async function updateApplication(
  userId: string,
  applicationId: string,
  rawInput: UpdateApplicationInput,
  deps: ServiceDeps = {},
): Promise<JobApplication> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, applicationId);
  const input = parseWithSchema(updateApplicationSchema, rawInput);

  return db.transaction(async (tx) => {
    const existing = await assertApplicationOwned(tx, userId, validId);

    const nextSalaryMin =
      input.salaryMin !== undefined ? input.salaryMin : existing.salaryMin;
    const nextSalaryMax =
      input.salaryMax !== undefined ? input.salaryMax : existing.salaryMax;

    if (
      nextSalaryMin != null &&
      nextSalaryMax != null &&
      nextSalaryMax < nextSalaryMin
    ) {
      throw new ValidationError(
        "Maximum salary must be greater than or equal to minimum salary.",
      );
    }

    const resolvedAppliedDate = await applySavedToAppliedTransition(
      tx,
      existing,
      input.status,
      input.appliedDate,
    );

    const updateValues: Partial<typeof jobApplications.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.companyName !== undefined) updateValues.companyName = input.companyName;
    if (input.roleTitle !== undefined) updateValues.roleTitle = input.roleTitle;
    if (input.status !== undefined) updateValues.status = input.status;
    if (input.workMode !== undefined) updateValues.workMode = input.workMode;
    if (input.location !== undefined) updateValues.location = input.location;
    if (input.salaryMin !== undefined) updateValues.salaryMin = input.salaryMin;
    if (input.salaryMax !== undefined) updateValues.salaryMax = input.salaryMax;
    if (input.currency !== undefined) updateValues.currency = input.currency;
    if (input.jobUrl !== undefined) updateValues.jobUrl = input.jobUrl;
    if (input.jobDescriptionSnapshot !== undefined) {
      updateValues.jobDescriptionSnapshot = input.jobDescriptionSnapshot;
    }
    if (input.priorityRating !== undefined) {
      updateValues.priorityRating = input.priorityRating;
    }
    if (resolvedAppliedDate !== undefined) {
      updateValues.appliedDate = resolvedAppliedDate;
    }
    if (input.nextFollowUpDate !== undefined) {
      updateValues.nextFollowUpDate = input.nextFollowUpDate;
    }
    if (input.notes !== undefined) updateValues.notes = input.notes;
    if (input.boardOrder !== undefined) updateValues.boardOrder = input.boardOrder;

    const [updated] = await tx
      .update(jobApplications)
      .set(updateValues)
      .where(and(eq(jobApplications.id, validId), eq(jobApplications.userId, userId)))
      .returning();

    if (!updated) {
      throw new NotFoundError("Application not found.");
    }

    return updated;
  });
}

/**
 * Reorders or moves a Kanban card across statuses inside a transaction.
 * Automatically populates appliedDate and inserts an APPLIED event when moving SAVED -> APPLIED.
 */
export async function moveApplication(
  userId: string,
  rawInput: MoveApplicationInput,
  deps: ServiceDeps = {},
): Promise<JobApplication> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(moveApplicationSchema, rawInput);

  return db.transaction(async (tx) => {
    const existing = await assertApplicationOwned(tx, userId, input.applicationId);
    const now = new Date();

    const resolvedAppliedDate = await applySavedToAppliedTransition(
      tx,
      existing,
      input.targetStatus,
      undefined,
    );

    if (existing.status === input.targetStatus) {
      const columnApps = await tx
        .select()
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.userId, userId),
            eq(jobApplications.status, input.targetStatus),
          ),
        )
        .orderBy(asc(jobApplications.boardOrder), desc(jobApplications.updatedAt));

      const remaining = columnApps.filter((item) => item.id !== existing.id);
      const clampedIndex = Math.max(0, Math.min(input.targetOrder, remaining.length));
      remaining.splice(clampedIndex, 0, existing);

      for (let idx = 0; idx < remaining.length; idx++) {
        const item = remaining[idx];
        if (item.id === existing.id) {
          await tx
            .update(jobApplications)
            .set({ boardOrder: idx, updatedAt: now })
            .where(and(eq(jobApplications.id, item.id), eq(jobApplications.userId, userId)));
        } else if (item.boardOrder !== idx) {
          await tx
            .update(jobApplications)
            .set({ boardOrder: idx })
            .where(and(eq(jobApplications.id, item.id), eq(jobApplications.userId, userId)));
        }
      }
    } else {
      const sourceApps = await tx
        .select()
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.userId, userId),
            eq(jobApplications.status, existing.status),
          ),
        )
        .orderBy(asc(jobApplications.boardOrder), desc(jobApplications.updatedAt));

      const remainingSource = sourceApps.filter((item) => item.id !== existing.id);
      for (let idx = 0; idx < remainingSource.length; idx++) {
        if (remainingSource[idx].boardOrder !== idx) {
          await tx
            .update(jobApplications)
            .set({ boardOrder: idx })
            .where(
              and(
                eq(jobApplications.id, remainingSource[idx].id),
                eq(jobApplications.userId, userId),
              ),
            );
        }
      }

      const destApps = await tx
        .select()
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.userId, userId),
            eq(jobApplications.status, input.targetStatus),
          ),
        )
        .orderBy(asc(jobApplications.boardOrder), desc(jobApplications.updatedAt));

      const clampedIndex = Math.max(0, Math.min(input.targetOrder, destApps.length));
      destApps.splice(clampedIndex, 0, existing);

      for (let idx = 0; idx < destApps.length; idx++) {
        const item = destApps[idx];
        if (item.id === existing.id) {
          await tx
            .update(jobApplications)
            .set({
              status: input.targetStatus,
              boardOrder: idx,
              updatedAt: now,
              ...(resolvedAppliedDate !== undefined
                ? { appliedDate: resolvedAppliedDate }
                : {}),
            })
            .where(and(eq(jobApplications.id, item.id), eq(jobApplications.userId, userId)));
        } else if (item.boardOrder !== idx) {
          await tx
            .update(jobApplications)
            .set({ boardOrder: idx })
            .where(and(eq(jobApplications.id, item.id), eq(jobApplications.userId, userId)));
        }
      }
    }

    const [updated] = await tx
      .select()
      .from(jobApplications)
      .where(and(eq(jobApplications.id, existing.id), eq(jobApplications.userId, userId)))
      .limit(1);

    if (!updated) {
      throw new NotFoundError("Application not found.");
    }

    return updated;
  });
}

/**
 * Deletes an owned job application and cascades to its events and document links.
 */
export async function deleteApplication(
  userId: string,
  applicationId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, applicationId);

  const deleted = await db
    .delete(jobApplications)
    .where(and(eq(jobApplications.id, validId), eq(jobApplications.userId, userId)))
    .returning({ id: jobApplications.id });

  if (deleted.length === 0) {
    throw new NotFoundError("Application not found.");
  }
}

/**
 * Queries filtered job applications formatted for CSV export.
 */
export async function getApplicationsForCsvExport(
  userId: string,
  rawFilters: ApplicationFilterInput = {},
  deps: ServiceDeps = {},
): Promise<ApplicationCsvRow[]> {
  const rows = await listApplications(userId, rawFilters, deps);

  return rows.map((row) => ({
    id: row.id,
    companyName: row.companyName,
    roleTitle: row.roleTitle,
    status: row.status,
    workMode: row.workMode,
    location: row.location,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    currency: row.currency,
    priorityRating: row.priorityRating,
    appliedDate: row.appliedDate,
    nextFollowUpDate: row.nextFollowUpDate,
    jobUrl: row.jobUrl,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}
