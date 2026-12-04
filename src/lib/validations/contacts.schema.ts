import { z } from "zod";
import {
  CONTACT_RELATIONSHIPS,
  OUTREACH_TEMPLATE_CATEGORIES,
} from "@/db/schema/contacts";
import {
  optionalHttpUrlSchema,
  optionalTrimmedTextSchema,
  uuidSchema,
} from "./common";

export const contactRelationshipSchema = z.enum(CONTACT_RELATIONSHIPS);
export const outreachTemplateCategorySchema = z.enum(
  OUTREACH_TEMPLATE_CATEGORIES,
);

const EMAIL_SCHEMA = z.string().email("Must be a valid email address").max(254);

export const optionalEmailSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  })
  .refine(
    (val) =>
      val === undefined || val === null || EMAIL_SCHEMA.safeParse(val).success,
    "Must be a valid email address",
  );

export const optionalDateTimeSchema = z
  .union([z.date(), z.string(), z.null()])
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) {
        ctx.addIssue({ code: "custom", message: "Must be a valid date" });
        return z.NEVER;
      }
      return val;
    }
    const trimmed = val.trim();
    if (trimmed === "") return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({ code: "custom", message: "Must be a valid date" });
      return z.NEVER;
    }
    return parsed;
  });

const contactBaseFields = {
  fullName: z.string().trim().min(1, "Full name is required").max(200),
  companyName: z.string().trim().min(1, "Company name is required").max(200),
  jobTitle: optionalTrimmedTextSchema(200),
  relationship: contactRelationshipSchema,
  email: optionalEmailSchema,
  linkedinUrl: optionalHttpUrlSchema,
  lastContactedAt: optionalDateTimeSchema,
  notes: optionalTrimmedTextSchema(5000),
};

export const createContactSchema = z.object({
  ...contactBaseFields,
  relationship: contactRelationshipSchema.default("RECRUITER"),
});

export const updateContactSchema = z.object(contactBaseFields).partial();

export const contactFilterSchema = z.object({
  q: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((val) => (val === "" ? undefined : val)),
  relationship: contactRelationshipSchema.optional(),
  companyName: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((val) => (val === "" ? undefined : val)),
});

export const linkContactSchema = z.object({
  applicationId: uuidSchema,
  contactId: uuidSchema,
  roleInProcess: optionalTrimmedTextSchema(200),
});

export const unlinkContactSchema = z.object({
  applicationId: uuidSchema,
  contactId: uuidSchema,
});

export const createAndLinkContactSchema = createContactSchema.extend({
  applicationId: uuidSchema,
  roleInProcess: optionalTrimmedTextSchema(200),
});

export const markContactReachedOutSchema = z.object({
  contactId: uuidSchema,
  applicationId: uuidSchema.optional(),
  note: optionalTrimmedTextSchema(2000),
});

const templateBaseFields = {
  name: z.string().trim().min(1, "Template name is required").max(150),
  category: outreachTemplateCategorySchema,
  subjectTemplate: optionalTrimmedTextSchema(300),
  bodyTemplate: z.string().trim().min(1, "Message body is required").max(10_000),
};

export const createOutreachTemplateSchema = z.object({
  ...templateBaseFields,
  category: outreachTemplateCategorySchema.default("RECRUITER_OUTREACH"),
});

export const updateOutreachTemplateSchema = z.object(templateBaseFields).partial();

export type CreateContactInput = z.input<typeof createContactSchema>;
export type UpdateContactInput = z.input<typeof updateContactSchema>;
export type ContactFilterInput = z.input<typeof contactFilterSchema>;
export type LinkContactInput = z.input<typeof linkContactSchema>;
export type UnlinkContactInput = z.input<typeof unlinkContactSchema>;
export type CreateAndLinkContactInput = z.input<
  typeof createAndLinkContactSchema
>;
export type MarkContactReachedOutInput = z.input<
  typeof markContactReachedOutSchema
>;
export type CreateOutreachTemplateInput = z.input<
  typeof createOutreachTemplateSchema
>;
export type UpdateOutreachTemplateInput = z.input<
  typeof updateOutreachTemplateSchema
>;
