import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db as defaultDb, type DbClient } from "@/db";
import {
  applicationTailoring,
  discoveredJobs,
  jobApplications,
  jobWatchers,
  type DiscoveredJobRecord,
  type JobWatcherRecord,
  type WatcherSourceType,
} from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
import {
  createWatcherSchema,
  discoveredJobsFilterSchema,
  updateWatcherSchema,
  type CreateWatcherInput,
  type DiscoveredJobsFilterInput,
  type DiscoveredJobsFilterStatus,
  type UpdateWatcherInput,
} from "@/lib/validations/watchers.schema";
import { NotFoundError } from "@/server/errors";
import {
  getDefaultTailoringGenerator,
  type TailoringGenerator,
} from "@/server/tailoring";
import {
  fetchAndParseFeed,
  MAX_FEED_ITEMS_PER_POLL,
  matchesWatcherFilters,
  type ParsedFeedJobItem,
} from "./feed-parser.service";
import type { ServiceDeps } from "./helpers";
import {
  assertSafePublicUrl,
  findDuplicateByUrl,
  type DnsLookupFn,
} from "./job-parser.service";
import { getFullProfile, type FullCareerProfile } from "./profile.service";

const POLL_CONCURRENCY_LIMIT = 3;
const MAX_WATCHER_ERROR_LENGTH = 500;

export interface WatcherServiceDeps extends ServiceDeps {
  fetchFn?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  generator?: TailoringGenerator;
}

export interface PollDueWatchersDeps extends WatcherServiceDeps {
  userId?: string;
}

export interface JobWatcherSummary extends JobWatcherRecord {
  newJobsCount: number;
  totalDiscoveredCount: number;
}

export interface DiscoveredJobWithWatcher extends DiscoveredJobRecord {
  watcherName: string;
  watcherSourceType: WatcherSourceType;
}

export interface DiscoveredJobsInboxResult {
  jobs: DiscoveredJobWithWatcher[];
  newCount: number;
  appliedFilter: {
    status: DiscoveredJobsFilterStatus;
    watcherId: string | null;
    minScore: number;
  };
}

export interface PollWatcherResult {
  watcher: JobWatcherRecord;
  status: "OK" | "ERROR";
  fetchedCount: number;
  matchedCount: number;
  insertedCount: number;
  error: string | null;
}

export interface PollDueWatchersSummary {
  polledCount: number;
  newJobsCount: number;
  errorCount: number;
}

export interface PromoteDiscoveredJobResult {
  applicationId: string;
  duplicate: boolean;
}

async function assertWatcherOwned(
  dbClient: DbClient,
  userId: string,
  watcherId: string,
): Promise<JobWatcherRecord> {
  const validId = parseWithSchema(uuidSchema, watcherId);
  const [row] = await dbClient
    .select()
    .from(jobWatchers)
    .where(and(eq(jobWatchers.id, validId), eq(jobWatchers.userId, userId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Job watcher not found.");
  }

  return row;
}

function sanitizeWatcherError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Unexpected error while polling watcher feed.";
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "Unable to poll feed URL.";
  }
  return cleaned.length <= MAX_WATCHER_ERROR_LENGTH
    ? cleaned
    : `${cleaned.slice(0, MAX_WATCHER_ERROR_LENGTH - 3)}...`;
}

function buildTailoringProfilePayload(fullProfile: FullCareerProfile) {
  return {
    headline: fullProfile.profile?.headline ?? null,
    summary: fullProfile.profile?.summary ?? null,
    skills: fullProfile.skills.map((skill) => ({
      name: skill.name,
      proficiency: skill.proficiency,
    })),
    experiences: fullProfile.experiences.map((exp) => ({
      id: exp.id,
      entryType: exp.entryType,
      title: exp.title,
      organization: exp.organization,
      bullets: exp.bullets,
      skillsUsed: exp.skillsUsed,
    })),
  };
}

function getScoringDescription(item: Pick<ParsedFeedJobItem, "title" | "companyName" | "rawSnippet">): string {
  if (item.rawSnippet && item.rawSnippet.trim().length > 0) {
    return item.rawSnippet;
  }
  return `${item.title} at ${item.companyName}`;
}

/**
 * Lists all configured job watchers for a user alongside inbox counts per watcher.
 */
export async function listWatchers(
  userId: string,
  deps: ServiceDeps = {},
): Promise<JobWatcherSummary[]> {
  const db = deps.db ?? defaultDb;

  const [watcherRows, countRows] = await Promise.all([
    db
      .select()
      .from(jobWatchers)
      .where(eq(jobWatchers.userId, userId))
      .orderBy(desc(jobWatchers.createdAt)),
    db
      .select({
        watcherId: discoveredJobs.watcherId,
        newJobsCount: sql<number>`count(*) filter (where ${discoveredJobs.status} = 'NEW')::int`,
        totalDiscoveredCount: sql<number>`count(*)::int`,
      })
      .from(discoveredJobs)
      .where(eq(discoveredJobs.userId, userId))
      .groupBy(discoveredJobs.watcherId),
  ]);

  const countsByWatcher = new Map(
    countRows.map((row) => [
      row.watcherId,
      {
        newJobsCount: row.newJobsCount,
        totalDiscoveredCount: row.totalDiscoveredCount,
      },
    ]),
  );

  return watcherRows.map((watcher) => {
    const counts = countsByWatcher.get(watcher.id);
    return {
      ...watcher,
      newJobsCount: counts?.newJobsCount ?? 0,
      totalDiscoveredCount: counts?.totalDiscoveredCount ?? 0,
    };
  });
}

/**
 * Creates a new job watcher after Zod validation and public-URL SSRF checks.
 */
export async function createWatcher(
  userId: string,
  rawInput: CreateWatcherInput,
  deps: WatcherServiceDeps = {},
): Promise<JobWatcherRecord> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createWatcherSchema, rawInput);

  await assertSafePublicUrl(input.feedUrl, deps.dnsLookup);

  const now = new Date();
  const [created] = await db
    .insert(jobWatchers)
    .values({
      userId,
      name: input.name,
      sourceType: input.sourceType,
      feedUrl: input.feedUrl,
      includeKeywords: input.includeKeywords,
      excludeKeywords: input.excludeKeywords,
      pollIntervalMinutes: input.pollIntervalMinutes,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return created;
}

/**
 * Updates an owned job watcher, re-validating feedUrl for SSRF whenever modified.
 */
export async function updateWatcher(
  userId: string,
  watcherId: string,
  rawInput: UpdateWatcherInput,
  deps: WatcherServiceDeps = {},
): Promise<JobWatcherRecord> {
  const db = deps.db ?? defaultDb;
  await assertWatcherOwned(db, userId, watcherId);

  const input = parseWithSchema(updateWatcherSchema, rawInput);
  if (input.feedUrl !== undefined) {
    await assertSafePublicUrl(input.feedUrl, deps.dnsLookup);
  }

  const updateSet: Partial<typeof jobWatchers.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updateSet.name = input.name;
  if (input.sourceType !== undefined) updateSet.sourceType = input.sourceType;
  if (input.feedUrl !== undefined) updateSet.feedUrl = input.feedUrl;
  if (input.includeKeywords !== undefined) {
    updateSet.includeKeywords = input.includeKeywords;
  }
  if (input.excludeKeywords !== undefined) {
    updateSet.excludeKeywords = input.excludeKeywords;
  }
  if (input.pollIntervalMinutes !== undefined) {
    updateSet.pollIntervalMinutes = input.pollIntervalMinutes;
  }
  if (input.isActive !== undefined) updateSet.isActive = input.isActive;

  const [updated] = await db
    .update(jobWatchers)
    .set(updateSet)
    .where(and(eq(jobWatchers.id, watcherId), eq(jobWatchers.userId, userId)))
    .returning();

  if (!updated) {
    throw new NotFoundError("Job watcher not found.");
  }

  return updated;
}

/**
 * Deletes an owned job watcher (cascading its discovered inbox entries).
 */
export async function deleteWatcher(
  userId: string,
  watcherId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, watcherId);

  const deleted = await db
    .delete(jobWatchers)
    .where(and(eq(jobWatchers.id, validId), eq(jobWatchers.userId, userId)))
    .returning({ id: jobWatchers.id });

  if (deleted.length === 0) {
    throw new NotFoundError("Job watcher not found.");
  }
}

/**
 * Polls a single owned watcher, filters matches, scores new listings against the
 * user's Master Career Profile, deduplicates via externalGuid, and updates poll telemetry.
 */
export async function pollSingleWatcher(
  userId: string,
  watcherId: string,
  now: Date = new Date(),
  deps: WatcherServiceDeps = {},
): Promise<PollWatcherResult> {
  const db = deps.db ?? defaultDb;
  const watcher = await assertWatcherOwned(db, userId, watcherId);

  let parsedItems: ParsedFeedJobItem[];
  try {
    parsedItems = await fetchAndParseFeed(watcher.sourceType, watcher.feedUrl, {
      fetchFn: deps.fetchFn,
      dnsLookup: deps.dnsLookup,
    });
  } catch (error) {
    const errorMessage = sanitizeWatcherError(error);
    const [erroredWatcher] = await db
      .update(jobWatchers)
      .set({
        lastPolledAt: now,
        lastStatus: "ERROR",
        lastError: errorMessage,
        updatedAt: now,
      })
      .where(and(eq(jobWatchers.id, watcher.id), eq(jobWatchers.userId, userId)))
      .returning();

    return {
      watcher: erroredWatcher ?? watcher,
      status: "ERROR",
      fetchedCount: 0,
      matchedCount: 0,
      insertedCount: 0,
      error: errorMessage,
    };
  }

  const matchedItems = parsedItems.filter((item) =>
    matchesWatcherFilters(item, watcher.includeKeywords, watcher.excludeKeywords),
  );

  let insertedCount = 0;

  if (matchedItems.length > 0) {
    const candidateGuids = matchedItems.map((item) => item.externalGuid);
    const existingRows = await db
      .select({ externalGuid: discoveredJobs.externalGuid })
      .from(discoveredJobs)
      .where(
        and(
          eq(discoveredJobs.userId, userId),
          inArray(discoveredJobs.externalGuid, candidateGuids),
        ),
      );

    const existingGuidSet = new Set(existingRows.map((row) => row.externalGuid));
    const unseenItems = matchedItems
      .filter((item) => !existingGuidSet.has(item.externalGuid))
      .slice(0, MAX_FEED_ITEMS_PER_POLL);

    if (unseenItems.length > 0) {
      const fullProfile = await getFullProfile(userId, { db });
      const profilePayload = buildTailoringProfilePayload(fullProfile);
      const generator = deps.generator ?? getDefaultTailoringGenerator();

      const rowsToInsert = await Promise.all(
        unseenItems.map(async (item) => {
          const fit = await generator.analyzeFit({
            companyName: item.companyName,
            roleTitle: item.title,
            jobDescription: getScoringDescription(item),
            profile: profilePayload,
          });

          return {
            userId,
            watcherId: watcher.id,
            externalGuid: item.externalGuid,
            title: item.title,
            companyName: item.companyName,
            location: item.location,
            workMode: item.workMode,
            jobUrl: item.jobUrl,
            rawSnippet: item.rawSnippet,
            matchScore: fit.matchScore,
            matchedSkills: fit.matchedSkills,
            status: "NEW" as const,
            discoveredAt: now,
          };
        }),
      );

      const inserted = await db
        .insert(discoveredJobs)
        .values(rowsToInsert)
        .onConflictDoNothing({
          target: [discoveredJobs.userId, discoveredJobs.externalGuid],
        })
        .returning({ id: discoveredJobs.id });

      insertedCount = inserted.length;
    }
  }

  const [updatedWatcher] = await db
    .update(jobWatchers)
    .set({
      lastPolledAt: now,
      lastStatus: "OK",
      lastError: null,
      updatedAt: now,
    })
    .where(and(eq(jobWatchers.id, watcher.id), eq(jobWatchers.userId, userId)))
    .returning();

  return {
    watcher: updatedWatcher ?? watcher,
    status: "OK",
    fetchedCount: parsedItems.length,
    matchedCount: matchedItems.length,
    insertedCount,
    error: null,
  };
}

/**
 * Polls all active watchers whose poll interval has elapsed as of `now` (concurrency max 3).
 * Called by the CRON_SECRET-authenticated worker endpoint or background tests.
 */
export async function pollDueWatchers(
  now: Date = new Date(),
  deps: PollDueWatchersDeps = {},
): Promise<PollDueWatchersSummary> {
  const db = deps.db ?? defaultDb;

  const whereClauses = [eq(jobWatchers.isActive, true)];
  if (deps.userId) {
    whereClauses.push(eq(jobWatchers.userId, deps.userId));
  }

  const activeWatchers = await db
    .select()
    .from(jobWatchers)
    .where(and(...whereClauses));

  const nowMs = now.getTime();
  const dueWatchers = activeWatchers.filter((watcher) => {
    if (!watcher.lastPolledAt) {
      return true;
    }
    const elapsedMs = nowMs - watcher.lastPolledAt.getTime();
    return elapsedMs >= watcher.pollIntervalMinutes * 60_000;
  });

  let polledCount = 0;
  let newJobsCount = 0;
  let errorCount = 0;

  for (let i = 0; i < dueWatchers.length; i += POLL_CONCURRENCY_LIMIT) {
    const batch = dueWatchers.slice(i, i + POLL_CONCURRENCY_LIMIT);
    const settled = await Promise.allSettled(
      batch.map((watcher) =>
        pollSingleWatcher(watcher.userId, watcher.id, now, deps),
      ),
    );

    for (const outcome of settled) {
      polledCount += 1;
      if (outcome.status === "fulfilled") {
        newJobsCount += outcome.value.insertedCount;
        if (outcome.value.status === "ERROR") {
          errorCount += 1;
        }
      } else {
        errorCount += 1;
      }
    }
  }

  return {
    polledCount,
    newJobsCount,
    errorCount,
  };
}

/**
 * Returns the count of unpromoted/undismissed (NEW) discovered jobs for the user.
 */
export async function countNewDiscoveredJobs(
  userId: string,
  deps: ServiceDeps = {},
): Promise<number> {
  const db = deps.db ?? defaultDb;
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
    })
    .from(discoveredJobs)
    .where(
      and(eq(discoveredJobs.userId, userId), eq(discoveredJobs.status, "NEW")),
    );

  return row?.count ?? 0;
}

/**
 * Lists discovered jobs for a user sorted by matchScore DESC, discoveredAt DESC.
 */
export async function listDiscoveredJobs(
  userId: string,
  rawFilters: DiscoveredJobsFilterInput = {},
  deps: ServiceDeps = {},
): Promise<DiscoveredJobsInboxResult> {
  const db = deps.db ?? defaultDb;
  const filter = parseWithSchema(discoveredJobsFilterSchema, rawFilters);

  const conditions = [eq(discoveredJobs.userId, userId)];
  if (filter.status !== "ALL") {
    conditions.push(eq(discoveredJobs.status, filter.status));
  }
  if (filter.watcherId) {
    conditions.push(eq(discoveredJobs.watcherId, filter.watcherId));
  }
  if (filter.minScore > 0) {
    conditions.push(gte(discoveredJobs.matchScore, filter.minScore));
  }

  const [rows, newCount] = await Promise.all([
    db
      .select({
        job: discoveredJobs,
        watcherName: jobWatchers.name,
        watcherSourceType: jobWatchers.sourceType,
      })
      .from(discoveredJobs)
      .innerJoin(
        jobWatchers,
        and(
          eq(discoveredJobs.watcherId, jobWatchers.id),
          eq(jobWatchers.userId, userId),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(discoveredJobs.matchScore), desc(discoveredJobs.discoveredAt)),
    countNewDiscoveredJobs(userId, { db }),
  ]);

  return {
    jobs: rows.map((row) => ({
      ...row.job,
      watcherName: row.watcherName,
      watcherSourceType: row.watcherSourceType,
    })),
    newCount,
    appliedFilter: {
      status: filter.status,
      watcherId: filter.watcherId ?? null,
      minScore: filter.minScore,
    },
  };
}

/**
 * Promotes a discovered job atomically into the SAVED Kanban column (or links an
 * existing duplicate application with the same normalized URL) and seeds application_tailoring.
 */
export async function promoteDiscoveredJob(
  userId: string,
  discoveredJobId: string,
  deps: Pick<WatcherServiceDeps, "db" | "generator"> = {},
): Promise<PromoteDiscoveredJobResult> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, discoveredJobId);
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const fullProfile = await getFullProfile(userId, { db });

  return db.transaction(async (tx) => {
    const [job] = await tx
      .select()
      .from(discoveredJobs)
      .where(
        and(eq(discoveredJobs.id, validId), eq(discoveredJobs.userId, userId)),
      )
      .limit(1);

    if (!job) {
      throw new NotFoundError("Discovered job listing not found.");
    }

    if (job.status === "PROMOTED" && job.promotedApplicationId) {
      const [existingPromoted] = await tx
        .select({ id: jobApplications.id })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.id, job.promotedApplicationId),
            eq(jobApplications.userId, userId),
          ),
        )
        .limit(1);

      if (existingPromoted) {
        return {
          applicationId: existingPromoted.id,
          duplicate: true,
        };
      }
    }

    const existingDuplicate = await findDuplicateByUrl(userId, job.jobUrl, {
      db: tx,
    });

    let applicationId: string;
    let isDuplicate = false;

    if (existingDuplicate) {
      applicationId = existingDuplicate.id;
      isDuplicate = true;
    } else {
      const [maxOrderRow] = await tx
        .select({
          maxOrder: sql<number>`coalesce(max(${jobApplications.boardOrder}), -1)::int`,
        })
        .from(jobApplications)
        .where(
          and(
            eq(jobApplications.userId, userId),
            eq(jobApplications.status, "SAVED"),
          ),
        );

      const boardOrder = (maxOrderRow?.maxOrder ?? -1) + 1;
      const now = new Date();

      const [created] = await tx
        .insert(jobApplications)
        .values({
          userId,
          companyName: job.companyName,
          roleTitle: job.title,
          status: "SAVED",
          workMode: job.workMode ?? "HYBRID",
          location: job.location,
          jobUrl: job.jobUrl,
          jobDescriptionSnapshot: job.rawSnippet ?? null,
          priorityRating: job.matchScore >= 75 ? 4 : 3,
          boardOrder,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: jobApplications.id });

      applicationId = created.id;
    }

    const fit = await generator.analyzeFit({
      companyName: job.companyName,
      roleTitle: job.title,
      jobDescription: getScoringDescription(job),
      profile: buildTailoringProfilePayload(fullProfile),
    });

    const now = new Date();
    await tx
      .insert(applicationTailoring)
      .values({
        applicationId,
        userId,
        matchScore: fit.matchScore > 0 ? fit.matchScore : job.matchScore,
        extractedKeywords: fit.extractedKeywords,
        matchedSkills:
          fit.matchedSkills.length > 0 ? fit.matchedSkills : job.matchedSkills,
        missingSkills: fit.missingSkills,
        recommendedBulletIds: fit.recommendedBullets,
        analyzedAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: applicationTailoring.applicationId,
      });

    await tx
      .update(discoveredJobs)
      .set({
        status: "PROMOTED",
        promotedApplicationId: applicationId,
      })
      .where(
        and(eq(discoveredJobs.id, job.id), eq(discoveredJobs.userId, userId)),
      );

    return {
      applicationId,
      duplicate: isDuplicate,
    };
  });
}

/**
 * Dismisses a discovered job listing scoped to the owning user.
 */
export async function dismissDiscoveredJob(
  userId: string,
  discoveredJobId: string,
  deps: ServiceDeps = {},
): Promise<DiscoveredJobRecord> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, discoveredJobId);

  const [updated] = await db
    .update(discoveredJobs)
    .set({ status: "DISMISSED" })
    .where(
      and(eq(discoveredJobs.id, validId), eq(discoveredJobs.userId, userId)),
    )
    .returning();

  if (!updated) {
    throw new NotFoundError("Discovered job listing not found.");
  }

  return updated;
}
