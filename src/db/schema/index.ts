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
import { applicationTailoring } from "./tailoring";
import {
  applicationContacts,
  contacts,
  outreachTemplates,
} from "./contacts";
import { discoveredJobs, jobWatchers } from "./watchers";

export * from "./auth";
export * from "./applications";
export * from "./profile";
export * from "./api-keys";
export * from "./tailoring";
export * from "./contacts";
export * from "./watchers";

export const userRelations = relations(user, ({ one, many }) => ({
  sessions: many(session),
  accounts: many(account),
  jobApplications: many(jobApplications),
  documents: many(documents),
  apiKeys: many(apiKeys),
  applicationTailorings: many(applicationTailoring),
  contacts: many(contacts),
  outreachTemplates: many(outreachTemplates),
  jobWatchers: many(jobWatchers),
  discoveredJobs: many(discoveredJobs),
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
  applicationContacts: many(applicationContacts),
  discoveredJobs: many(discoveredJobs),
  tailoring: one(applicationTailoring, {
    fields: [jobApplications.id],
    references: [applicationTailoring.applicationId],
  }),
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

export const applicationTailoringRelations = relations(
  applicationTailoring,
  ({ one }) => ({
    application: one(jobApplications, {
      fields: [applicationTailoring.applicationId],
      references: [jobApplications.id],
    }),
    user: one(user, {
      fields: [applicationTailoring.userId],
      references: [user.id],
    }),
  }),
);

export const contactsRelations = relations(contacts, ({ one, many }) => ({
  user: one(user, {
    fields: [contacts.userId],
    references: [user.id],
  }),
  applicationContacts: many(applicationContacts),
}));

export const applicationContactsRelations = relations(
  applicationContacts,
  ({ one }) => ({
    application: one(jobApplications, {
      fields: [applicationContacts.applicationId],
      references: [jobApplications.id],
    }),
    contact: one(contacts, {
      fields: [applicationContacts.contactId],
      references: [contacts.id],
    }),
  }),
);

export const outreachTemplatesRelations = relations(
  outreachTemplates,
  ({ one }) => ({
    user: one(user, {
      fields: [outreachTemplates.userId],
      references: [user.id],
    }),
  }),
);

export const jobWatchersRelations = relations(
  jobWatchers,
  ({ one, many }) => ({
    user: one(user, {
      fields: [jobWatchers.userId],
      references: [user.id],
    }),
    discoveredJobs: many(discoveredJobs),
  }),
);

export const discoveredJobsRelations = relations(
  discoveredJobs,
  ({ one }) => ({
    user: one(user, {
      fields: [discoveredJobs.userId],
      references: [user.id],
    }),
    watcher: one(jobWatchers, {
      fields: [discoveredJobs.watcherId],
      references: [jobWatchers.id],
    }),
    promotedApplication: one(jobApplications, {
      fields: [discoveredJobs.promotedApplicationId],
      references: [jobApplications.id],
    }),
  }),
);

export { verification };
