import { z } from "zod";
import {
  DISCOVERED_JOB_STATUSES,
  WATCHER_RUN_STATUSES,
  WATCHER_SOURCE_TYPES,
} from "@/db/schema/watchers";
import { httpUrlSchema, uuidSchema } from "./common";

export const watcherSourceTypeSchema = z.enum(WATCHER_SOURCE_TYPES);
export const watcherRunStatusSchema = z.enum(WATCHER_RUN_STATUSES);
export const discoveredJobStatusSchema = z.enum(DISCOVERED_JOB_STATUSES);
export const discoveredJobsFilterStatusSchema = z.enum([
  "NEW",
  "PROMOTED",
  "DISMISSED",
  "ALL",
]);

/**
 * Normalizes an array of keywords: trims whitespace, drops empty strings,
 * and removes case-insensitive duplicates while preserving original order.
 */
export function normalizeKeywordArray(rawKeywords: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of rawKeywords) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }

  return cleaned;
}

/**
 * Splits a comma- or newline-delimited keyword string into normalized keywords.
 */
export function parseKeywordInput(rawInput: string): string[] {
  if (!rawInput.trim()) return [];
  return normalizeKeywordArray(rawInput.split(/[,\n]+/));
}

export const keywordListSchema = z
  .array(z.string().trim().min(1, "Keywords cannot be blank").max(60, "Keyword too long (max 60 characters)"))
  .max(50, "Maximum 50 keywords allowed")
  .transform((items) => normalizeKeywordArray(items));

const watcherEditableFields = {
  name: z
    .string()
    .trim()
    .min(1, "Watcher name is required")
    .max(120, "Watcher name cannot exceed 120 characters"),
  sourceType: watcherSourceTypeSchema,
  feedUrl: httpUrlSchema,
  includeKeywords: keywordListSchema,
  excludeKeywords: keywordListSchema,
  pollIntervalMinutes: z.coerce
    .number()
    .int("Poll interval must be a whole number of minutes")
    .min(15, "Minimum poll interval is 15 minutes")
    .max(10_080, "Maximum poll interval is 10080 minutes (7 days)"),
  isActive: z.boolean(),
};

export const createWatcherSchema = z.object({
  ...watcherEditableFields,
  sourceType: watcherSourceTypeSchema.default("RSS_ATOM"),
  includeKeywords: keywordListSchema.default([]),
  excludeKeywords: keywordListSchema.default([]),
  pollIntervalMinutes: watcherEditableFields.pollIntervalMinutes.default(360),
  isActive: z.boolean().default(true),
});

export const updateWatcherSchema = z
  .object(watcherEditableFields)
  .partial()
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be updated.",
  });

export const discoveredJobsFilterSchema = z.object({
  status: discoveredJobsFilterStatusSchema.default("NEW"),
  watcherId: uuidSchema.optional(),
  minScore: z.coerce
    .number()
    .int("Minimum score must be a whole number")
    .min(0)
    .max(100)
    .default(0),
});

export type CreateWatcherInput = z.input<typeof createWatcherSchema>;
export type ParsedCreateWatcherInput = z.output<typeof createWatcherSchema>;

export type UpdateWatcherInput = z.input<typeof updateWatcherSchema>;
export type ParsedUpdateWatcherInput = z.output<typeof updateWatcherSchema>;

export type DiscoveredJobsFilterStatus = z.infer<
  typeof discoveredJobsFilterStatusSchema
>;
export type DiscoveredJobsFilterInput = z.input<typeof discoveredJobsFilterSchema>;
