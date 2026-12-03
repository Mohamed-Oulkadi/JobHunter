import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

export const APPLICATION_STATUSES = [
  "SAVED",
  "APPLIED",
  "SCREENING",
  "TECHNICAL_INTERVIEW",
  "FINAL_ROUND",
  "OFFER",
  "REJECTED",
  "GHOSTED",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const WORK_MODES = ["REMOTE", "HYBRID", "ONSITE"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const APPLICATION_EVENT_TYPES = [
  "APPLIED",
  "RECRUITER_SCREEN",
  "TECHNICAL_TEST",
  "INTERVIEW",
  "FOLLOW_UP",
  "OFFER",
  "REJECTION",
  "NOTE",
] as const;

export type ApplicationEventType = (typeof APPLICATION_EVENT_TYPES)[number];

export const DOCUMENT_TYPES = ["RESUME", "COVER_LETTER", "OTHER"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const applicationStatusEnum = pgEnum("application_status", APPLICATION_STATUSES);
export const workModeEnum = pgEnum("work_mode", WORK_MODES);
export const applicationEventTypeEnum = pgEnum(
  "application_event_type",
  APPLICATION_EVENT_TYPES,
);
export const documentTypeEnum = pgEnum("document_type", DOCUMENT_TYPES);

export const jobApplications = pgTable(
  "job_applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    companyName: text("company_name").notNull(),
    roleTitle: text("role_title").notNull(),
    status: applicationStatusEnum("status").notNull().default("SAVED"),
    workMode: workModeEnum("work_mode").notNull().default("HYBRID"),
    location: text("location"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    currency: text("currency").notNull().default("USD"),
    jobUrl: text("job_url"),
    jobDescriptionSnapshot: text("job_description_snapshot"),
    priorityRating: integer("priority_rating").notNull().default(3),
    appliedDate: date("applied_date", { mode: "string" }),
    nextFollowUpDate: date("next_follow_up_date", { mode: "string" }),
    notes: text("notes"),
    boardOrder: integer("board_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("job_applications_user_id_idx").on(table.userId),
    index("job_applications_status_idx").on(table.status),
    index("job_applications_user_status_order_idx").on(
      table.userId,
      table.status,
      table.boardOrder,
    ),
  ],
);

export const applicationEvents = pgTable(
  "application_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    eventType: applicationEventTypeEnum("event_type").notNull(),
    title: text("title").notNull(),
    details: text("details"),
    eventDate: timestamp("event_date", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("application_events_application_id_idx").on(table.applicationId)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    docType: documentTypeEnum("doc_type").notNull(),
    language: text("language").notNull().default("EN"),
    originalFileName: text("original_file_name").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("documents_user_id_idx").on(table.userId)],
);

export const applicationDocuments = pgTable(
  "application_documents",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.applicationId, table.documentId] }),
    index("application_documents_document_id_idx").on(table.documentId),
  ],
);

export type JobApplication = typeof jobApplications.$inferSelect;
export type NewJobApplication = typeof jobApplications.$inferInsert;
export type ApplicationEvent = typeof applicationEvents.$inferSelect;
export type NewApplicationEvent = typeof applicationEvents.$inferInsert;
export type DocumentRecord = typeof documents.$inferSelect;
export type NewDocumentRecord = typeof documents.$inferInsert;
