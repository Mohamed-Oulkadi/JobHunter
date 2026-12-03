import { relations } from "drizzle-orm";
import { account, session, user, verification } from "./auth";
import {
  applicationDocuments,
  applicationEvents,
  documents,
  jobApplications,
} from "./applications";

export * from "./auth";
export * from "./applications";

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  jobApplications: many(jobApplications),
  documents: many(documents),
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

export { verification };
