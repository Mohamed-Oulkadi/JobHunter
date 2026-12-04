import {
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { jobApplications } from "./applications";
import { user } from "./auth";

export const CONTACT_RELATIONSHIPS = [
  "RECRUITER",
  "HIRING_MANAGER",
  "REFERRAL",
  "PEER",
  "OTHER",
] as const;

export type ContactRelationship = (typeof CONTACT_RELATIONSHIPS)[number];

export const OUTREACH_TEMPLATE_CATEGORIES = [
  "REFERRAL_REQUEST",
  "RECRUITER_OUTREACH",
  "FOLLOW_UP",
  "THANK_YOU",
] as const;

export type OutreachTemplateCategory =
  (typeof OUTREACH_TEMPLATE_CATEGORIES)[number];

export const contactRelationshipEnum = pgEnum(
  "contact_relationship",
  CONTACT_RELATIONSHIPS,
);

export const outreachTemplateCategoryEnum = pgEnum(
  "outreach_template_category",
  OUTREACH_TEMPLATE_CATEGORIES,
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    companyName: text("company_name").notNull(),
    jobTitle: text("job_title"),
    relationship: contactRelationshipEnum("relationship")
      .notNull()
      .default("RECRUITER"),
    email: text("email"),
    linkedinUrl: text("linkedin_url"),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("contacts_user_id_idx").on(table.userId),
    index("contacts_company_name_idx").on(table.companyName),
  ],
);

export const applicationContacts = pgTable(
  "application_contacts",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => jobApplications.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    roleInProcess: text("role_in_process"),
    linkedAt: timestamp("linked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.applicationId, table.contactId] }),
    index("application_contacts_contact_id_idx").on(table.contactId),
  ],
);

export const outreachTemplates = pgTable(
  "outreach_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: outreachTemplateCategoryEnum("category")
      .notNull()
      .default("RECRUITER_OUTREACH"),
    subjectTemplate: text("subject_template"),
    bodyTemplate: text("body_template").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("outreach_templates_user_id_idx").on(table.userId)],
);

export type ContactRecord = typeof contacts.$inferSelect;
export type NewContactRecord = typeof contacts.$inferInsert;
export type ApplicationContactRecord = typeof applicationContacts.$inferSelect;
export type NewApplicationContactRecord = typeof applicationContacts.$inferInsert;
export type OutreachTemplateRecord = typeof outreachTemplates.$inferSelect;
export type NewOutreachTemplateRecord = typeof outreachTemplates.$inferInsert;
