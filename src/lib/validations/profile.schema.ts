import { z } from "zod";
import {
  PROFILE_ENTRY_TYPES,
  SKILL_CATEGORIES,
  SKILL_PROFICIENCIES,
} from "@/db/schema/profile";
import {
  optionalHttpUrlSchema,
  optionalIsoDateSchema,
  optionalTrimmedTextSchema,
  uuidSchema,
} from "./common";

export const profileEntryTypeSchema = z.enum(PROFILE_ENTRY_TYPES);
export const skillCategorySchema = z.enum(SKILL_CATEGORIES);
export const skillProficiencySchema = z.enum(SKILL_PROFICIENCIES);

/**
 * Deduplicates an array of strings case-insensitively while preserving order.
 */
export function deduplicateStringsCaseInsensitive(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of values) {
    const normalized = raw.replace(/\s+/g, " ").trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

/**
 * Parses comma- or newline-delimited skill tokens and normalizes spacing.
 */
export function parseRawSkillTokens(input: {
  skillsText?: string;
  names?: string[];
}): string[] {
  const rawTokens: string[] = [];
  if (typeof input.skillsText === "string") {
    for (const part of input.skillsText.split(/[,\n]/)) {
      const normalized = part.replace(/\s+/g, " ").trim();
      if (normalized) rawTokens.push(normalized);
    }
  }
  if (Array.isArray(input.names)) {
    for (const part of input.names) {
      const normalized = part.replace(/\s+/g, " ").trim();
      if (normalized) rawTokens.push(normalized);
    }
  }
  return deduplicateStringsCaseInsensitive(rawTokens);
}

export const upsertProfileHeaderSchema = z.object({
  headline: optionalTrimmedTextSchema(200),
  summary: optionalTrimmedTextSchema(5000),
  targetRoles: z
    .array(z.string().trim().min(1).max(100))
    .max(25)
    .optional()
    .transform((roles) =>
      roles === undefined ? undefined : deduplicateStringsCaseInsensitive(roles),
    ),
  location: optionalTrimmedTextSchema(200),
  linkedinUrl: optionalHttpUrlSchema,
  githubUrl: optionalHttpUrlSchema,
  portfolioUrl: optionalHttpUrlSchema,
});

function validateExperienceDates(
  data: {
    startDate?: string | null;
    endDate?: string | null;
    isCurrent?: boolean;
  },
  ctx: z.RefinementCtx,
) {
  if (
    !data.isCurrent &&
    data.startDate != null &&
    data.endDate != null &&
    data.endDate < data.startDate
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "End date must be on or after start date",
    });
  }
}

const experienceBaseFields = {
  entryType: profileEntryTypeSchema,
  title: z.string().trim().min(1, "Title is required").max(200),
  organization: optionalTrimmedTextSchema(200),
  location: optionalTrimmedTextSchema(200),
  startDate: optionalIsoDateSchema,
  endDate: optionalIsoDateSchema,
  isCurrent: z.boolean(),
  bullets: z
    .array(z.string().trim().min(1, "Bullet point cannot be empty").max(1000))
    .max(30),
  skillsUsed: z
    .array(z.string().trim().min(1).max(80))
    .max(50)
    .transform((items) => deduplicateStringsCaseInsensitive(items)),
  sortOrder: z.number().int().min(0).optional(),
};

export const createExperienceSchema = z
  .object({
    ...experienceBaseFields,
    entryType: profileEntryTypeSchema.default("WORK"),
    isCurrent: z.boolean().default(false),
    bullets: experienceBaseFields.bullets.default([]),
    skillsUsed: z
      .array(z.string().trim().min(1).max(80))
      .max(50)
      .default([])
      .transform((items) => deduplicateStringsCaseInsensitive(items)),
  })
  .superRefine(validateExperienceDates)
  .transform((data) => ({
    ...data,
    endDate: data.isCurrent ? null : (data.endDate ?? null),
  }));

export const updateExperienceSchema = z
  .object(experienceBaseFields)
  .partial()
  .superRefine(validateExperienceDates)
  .transform((data) => ({
    ...data,
    endDate: data.isCurrent === true ? null : data.endDate,
  }));

export const reorderExperiencesSchema = z.object({
  orderedIds: z
    .array(uuidSchema)
    .min(1, "Provide at least one experience ID")
    .max(200)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Experience IDs must be unique",
    ),
});

export const addSkillsSchema = z
  .object({
    skillsText: z.string().max(4000).optional(),
    names: z.array(z.string().max(120)).max(100).optional(),
    category: skillCategorySchema.default("OTHER"),
    proficiency: skillProficiencySchema.default("CORE"),
  })
  .superRefine((data, ctx) => {
    const tokens = parseRawSkillTokens(data);
    if (tokens.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["skillsText"],
        message: "Enter at least one skill name",
      });
      return;
    }
    const tooLong = tokens.find((token) => token.length > 80);
    if (tooLong) {
      ctx.addIssue({
        code: "custom",
        path: ["skillsText"],
        message: `Skill "${tooLong.slice(0, 24)}..." exceeds 80 characters`,
      });
    }
  });

export const updateSkillSchema = z.object({
  name: z
    .string()
    .transform((val) => val.replace(/\s+/g, " ").trim())
    .refine((val) => val.length >= 1, "Skill name is required")
    .refine((val) => val.length <= 80, "Skill name must be at most 80 characters")
    .optional(),
  category: skillCategorySchema.optional(),
  proficiency: skillProficiencySchema.optional(),
});

export type UpsertProfileHeaderInput = z.input<typeof upsertProfileHeaderSchema>;
export type CreateExperienceInput = z.input<typeof createExperienceSchema>;
export type UpdateExperienceInput = z.input<typeof updateExperienceSchema>;
export type ReorderExperiencesInput = z.input<typeof reorderExperiencesSchema>;
export type AddSkillsInput = z.input<typeof addSkillsSchema>;
export type UpdateSkillInput = z.input<typeof updateSkillSchema>;
