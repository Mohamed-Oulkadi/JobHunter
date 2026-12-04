import { z } from "zod";
import { uuidSchema } from "./common";
import { skillCategorySchema, skillProficiencySchema } from "./profile.schema";

export const analyzeFitSchema = z.object({
  applicationId: uuidSchema,
});

export const generateDraftsSchema = z.object({
  applicationId: uuidSchema,
});

export const saveTailoringDraftsSchema = z.object({
  applicationId: uuidSchema,
  tailoredSummary: z.string().trim().max(5000).nullable().optional(),
  coverLetterDraft: z.string().trim().max(15000).nullable().optional(),
});

export const promoteMissingSkillSchema = z.object({
  applicationId: uuidSchema,
  skillName: z.string().trim().min(1, "Skill name is required").max(60),
  category: skillCategorySchema,
  proficiency: skillProficiencySchema.default("FAMILIAR"),
});

export type AnalyzeFitInput = z.infer<typeof analyzeFitSchema>;
export type GenerateDraftsInput = z.infer<typeof generateDraftsSchema>;
export type SaveTailoringDraftsInput = z.input<typeof saveTailoringDraftsSchema>;
export type PromoteMissingSkillInput = z.input<typeof promoteMissingSkillSchema>;
