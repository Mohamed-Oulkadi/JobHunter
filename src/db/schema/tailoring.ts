import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { jobApplications } from "./applications";
import { user } from "./auth";

export interface RecommendedBulletRef {
  experienceId: string;
  bulletIndex: number;
  score: number;
  matchedKeywords: string[];
}

export const applicationTailoring = pgTable(
  "application_tailoring",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .unique()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    matchScore: integer("match_score").notNull(),
    extractedKeywords: jsonb("extracted_keywords")
      .$type<string[]>()
      .notNull()
      .default([]),
    matchedSkills: jsonb("matched_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    missingSkills: jsonb("missing_skills")
      .$type<string[]>()
      .notNull()
      .default([]),
    recommendedBulletIds: jsonb("recommended_bullet_ids")
      .$type<RecommendedBulletRef[]>()
      .notNull()
      .default([]),
    tailoredSummary: text("tailored_summary"),
    coverLetterDraft: text("cover_letter_draft"),
    analyzedAt: timestamp("analyzed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("application_tailoring_user_id_idx").on(table.userId)],
);

export type ApplicationTailoringRecord = typeof applicationTailoring.$inferSelect;
export type NewApplicationTailoringRecord = typeof applicationTailoring.$inferInsert;
