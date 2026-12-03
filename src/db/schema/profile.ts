import { sql } from "drizzle-orm";
import {
  boolean,
  date,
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
import { user } from "./auth";

export const PROFILE_ENTRY_TYPES = ["WORK", "PROJECT", "EDUCATION"] as const;

export const SKILL_CATEGORIES = [
  "BACKEND",
  "FRONTEND",
  "DATABASE",
  "DEVOPS_CLOUD",
  "AI_DATA",
  "OTHER",
] as const;

export const SKILL_PROFICIENCIES = ["CORE", "FAMILIAR"] as const;

export type ProfileEntryType = (typeof PROFILE_ENTRY_TYPES)[number];
export type SkillCategory = (typeof SKILL_CATEGORIES)[number];
export type SkillProficiency = (typeof SKILL_PROFICIENCIES)[number];

export const profileEntryTypeEnum = pgEnum(
  "profile_entry_type",
  PROFILE_ENTRY_TYPES,
);
export const skillCategoryEnum = pgEnum("skill_category", SKILL_CATEGORIES);
export const skillProficiencyEnum = pgEnum(
  "skill_proficiency",
  SKILL_PROFICIENCIES,
);

export const careerProfiles = pgTable("career_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  summary: text("summary"),
  targetRoles: jsonb("target_roles").$type<string[]>().notNull().default([]),
  location: text("location"),
  linkedinUrl: text("linkedin_url"),
  githubUrl: text("github_url"),
  portfolioUrl: text("portfolio_url"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const profileExperiences = pgTable(
  "profile_experiences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    entryType: profileEntryTypeEnum("entry_type").notNull().default("WORK"),
    title: text("title").notNull(),
    organization: text("organization"),
    location: text("location"),
    startDate: date("start_date", { mode: "string" }),
    endDate: date("end_date", { mode: "string" }),
    isCurrent: boolean("is_current").notNull().default(false),
    bullets: jsonb("bullets").$type<string[]>().notNull().default([]),
    skillsUsed: jsonb("skills_used").$type<string[]>().notNull().default([]),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("profile_experiences_user_id_idx").on(table.userId),
    index("profile_experiences_user_sort_idx").on(table.userId, table.sortOrder),
  ],
);

export const profileSkills = pgTable(
  "profile_skills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: skillCategoryEnum("category").notNull().default("OTHER"),
    proficiency: skillProficiencyEnum("proficiency").notNull().default("CORE"),
  },
  (table) => [
    index("profile_skills_user_id_idx").on(table.userId),
    uniqueIndex("profile_skills_user_lower_name_uidx").on(
      table.userId,
      sql`lower(${table.name})`,
    ),
  ],
);

export type CareerProfile = typeof careerProfiles.$inferSelect;
export type NewCareerProfile = typeof careerProfiles.$inferInsert;
export type ProfileExperience = typeof profileExperiences.$inferSelect;
export type NewProfileExperience = typeof profileExperiences.$inferInsert;
export type ProfileSkill = typeof profileSkills.$inferSelect;
export type NewProfileSkill = typeof profileSkills.$inferInsert;
