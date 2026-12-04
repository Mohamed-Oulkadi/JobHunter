import { z } from "zod";

export const ANALYTICS_RANGES = ["30d", "90d", "365d", "all"] as const;

export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const analyticsRangeSchema = z.enum(ANALYTICS_RANGES).default("90d");

export const analyticsOptionsSchema = z.object({
  range: analyticsRangeSchema,
});

/**
 * Normalizes a URL searchParam value to a valid analytics range, defaulting to "90d".
 */
export function parseAnalyticsRangeParam(
  value: string | string[] | undefined | null,
): AnalyticsRange {
  const candidate = Array.isArray(value) ? value[0] : value;
  const parsed = analyticsRangeSchema.safeParse(candidate);
  return parsed.success ? parsed.data : "90d";
}
