import { z } from "zod";
import { uuidSchema } from "./common";

export const analyzeFitSchema = z.object({
  applicationId: uuidSchema,
});

export const generateDraftsSchema = z.object({
  applicationId: uuidSchema,
});

export type AnalyzeFitInput = z.infer<typeof analyzeFitSchema>;
export type GenerateDraftsInput = z.infer<typeof generateDraftsSchema>;
