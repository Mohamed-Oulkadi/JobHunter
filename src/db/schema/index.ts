import { relations } from "drizzle-orm";
import { account, session, user, verification } from "./auth";
import {
  applicationDocuments,
  applicationEvents,
  documents,
  jobApplications,
} from "./applications";
import {
  careerProfiles,
  profileExperiences,
  profileSkills,
} from "./profile";
import { apiKeys } from "./api-keys";

export * from "./auth";
export * from "./applications";
export * from "./profile";
export * from "./api-keys";

export const userRelations = relations(user, ({ one, many }) => ({
  sessions: many(session),
  accounts: many(account),
  jobApplications: many(jobApplications),
  documents: many(documents),
  apiKeys: many(apiKeys),
  careerProfile: one(careerProfiles, {
    fields: [user.id],
    references: [careerProfiles.userId],
  }),
  experiences: many(profileExperiences),
  skills: many(profileSkills),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const jobApplicationsRelations = relations(jobApplications, ({ one, many }) => ({
  user: one(user, {
    fields: [jobApplications.userId],
    references: [user.id],
  }),
  events: many(applicationEvents),
  applicationDocuments: many(applicationDocuments),
}));

export const applicationEventsRelations = relations(applicationEvents, ({ one }) => ({
  application: one(jobApplications, {
    fields: [applicationEvents.applicationId],
    references: [jobApplications.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one, many }) => ({
  user: one(user, {
    fields: [documents.userId],
    references: [user.id],
  }),
  applicationDocuments: many(applicationDocuments),
}));

export const applicationDocumentsRelations = relations(applicationDocuments, ({ one }) => ({
  application: one(jobApplications, {
    fields: [applicationDocuments.applicationId],
    references: [jobApplications.id],
  }),
  document: one(documents, {
    fields: [applicationDocuments.documentId],
    references: [documents.id],
  }),
}));

export const careerProfilesRelations = relations(careerProfiles, ({ one }) => ({
  user: one(user, {
    fields: [careerProfiles.userId],
    references: [user.id],
  }),
}));

export const profileExperiencesRelations = relations(profileExperiences, ({ one }) => ({
  user: one(user, {
    fields: [profileExperiences.userId],
    references: [user.id],
  }),
}));

export const profileSkillsRelations = relations(profileSkills, ({ one }) => ({
  user: one(user, {
    fields: [profileSkills.userId],
    references: [user.id],
  }),
}));

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  user: one(user, {
    fields: [apiKeys.userId],
    references: [user.id],
  }),
}));

export { verification };
