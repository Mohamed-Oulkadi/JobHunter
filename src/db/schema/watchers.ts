import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { jobApplications, workModeEnum } from "./applications";
import { user } from "./auth";

export const WATCHER_SOURCE_TYPES = [
  "RSS_ATOM",
  "JSON_FEED",
  "CAREER_PAGE_HTML",
] as const;

export type WatcherSourceType = (typeof WATCHER_SOURCE_TYPES)[number];

export const WATCHER_RUN_STATUSES = ["NEVER_RUN", "OK", "ERROR"] as const;

export type WatcherRunStatus = (typeof WATCHER_RUN_STATUSES)[number];

export const DISCOVERED_JOB_STATUSES = [
  "NEW",
  "PROMOTED",
  "DISMISSED",
] as const;

export type DiscoveredJobStatus = (typeof DISCOVERED_JOB_STATUSES)[number];

export const watcherSourceTypeEnum = pgEnum(
  "watcher_source_type",
  WATCHER_SOURCE_TYPES,
);

export const watcherRunStatusEnum = pgEnum(
  "watcher_run_status",
  WATCHER_RUN_STATUSES,
);

export const discoveredJobStatusEnum = pgEnum(
  "discovered_job_status",
  DISCOVERED_JOB_STATUSES,
);

export const jobWatchers = pgTable(
  "job_watchers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sourceType: watcherSourceTypeEnum("source_type")
      .notNull()
      .default("RSS_ATOM"),
    feedUrl: text("feed_url").notNull(),
    includeKeywords: jsonb("include_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    excludeKeywords: jsonb("exclude_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    isActive: boolean("is_active").notNull().default(true),
    pollIntervalMinutes: integer("poll_interval_minutes").notNull().default(360),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
    lastStatus: watcherRunStatusEnum("last_status")
      .notNull()
      .default("NEVER_RUN"),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("job_watchers_user_id_idx").on(table.userId),
    index("job_watchers_is_active_idx").on(table.isActive),
    index("job_watchers_active_polled_idx").on(
      table.isActive,
      table.lastPolledAt,
    ),
  ],
);

export const discoveredJobs = pgTable(
  "discovered_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    watcherId: uuid("watcher_id")
      .notNull()
      .references(() => jobWatchers.id, { onDelete: "cascade" }),
    externalGuid: text("external_guid").notNull(),
    title: text("title").notNull(),
    companyName: text("company_name").notNull(),
    location: text("location"),
    workMode: workModeEnum("work_mode"),
    jobUrl: text("job_url").notNull(),
    rawSnippet: text("raw_snippet"),
    matchScore: integer("match_score").notNull().default(0),
    matchedSkills: jsonb("matched_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    status: discoveredJobStatusEnum("status").notNull().default("NEW"),
    promotedApplicationId: uuid("promoted_application_id").references(
      () => jobApplications.id,
      { onDelete: "set null" },
    ),
    discoveredAt: timestamp("discovered_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("discovered_jobs_user_id_idx").on(table.userId),
    index("discovered_jobs_watcher_id_idx").on(table.watcherId),
    index("discovered_jobs_status_idx").on(table.status),
    index("discovered_jobs_user_status_score_idx").on(
      table.userId,
      table.status,
      table.matchScore,
      table.discoveredAt,
    ),
    uniqueIndex("discovered_jobs_user_guid_uidx").on(
      table.userId,
      table.externalGuid,
    ),
  ],
);

export type JobWatcherRecord = typeof jobWatchers.$inferSelect;
export type NewJobWatcherRecord = typeof jobWatchers.$inferInsert;

export type DiscoveredJobRecord = typeof discoveredJobs.$inferSelect;
export type NewDiscoveredJobRecord = typeof discoveredJobs.$inferInsert;
