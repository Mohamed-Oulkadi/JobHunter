import { z } from "zod";
import { WORK_MODES } from "@/db/schema";
import { httpUrlSchema } from "./common";

const optionalTrimmedString = (maxLength: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) {
        return undefined;
      }
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed.slice(0, maxLength) : undefined;
    });

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Key name is required")
    .max(60, "Key name must be at most 60 characters"),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

export const parseUrlSchema = z.object({
  url: httpUrlSchema,
});

export type ParseUrlInput = z.infer<typeof parseUrlSchema>;

export const clipJobSchema = z.object({
  url: httpUrlSchema,
  title: optionalTrimmedString(255),
  companyName: optionalTrimmedString(255),
  location: optionalTrimmedString(255),
  workMode: z
    .union([z.enum(WORK_MODES), z.literal(""), z.null()])
    .optional()
    .transform((val) => (val === "" || val === null ? undefined : val)),
  salaryMin: z
    .union([z.number().finite().nonnegative(), z.null()])
    .optional()
    .transform((val) => (typeof val === "number" ? Math.round(val) : undefined)),
  salaryMax: z
    .union([z.number().finite().nonnegative(), z.null()])
    .optional()
    .transform((val) => (typeof val === "number" ? Math.round(val) : undefined)),
  currency: optionalTrimmedString(10).transform((val) =>
    val ? val.toUpperCase() : undefined,
  ),
  description: z
    .union([z.string().max(200_000, "Description payload is too large"), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) {
        return undefined;
      }
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }),
  jsonLdRaw: z
    .union([z.string().max(500_000, "JSON-LD payload is too large"), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null) {
        return undefined;
      }
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }),
  forceCreate: z.boolean().optional().default(false),
});

export type ClipJobInput = z.input<typeof clipJobSchema>;
export type ParsedClipJobInput = z.infer<typeof clipJobSchema>;
