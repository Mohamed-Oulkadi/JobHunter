import { z } from "zod";
import { ValidationError } from "@/server/errors";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const uuidSchema = z.string().regex(UUID_REGEX, "Must be a valid UUID");

export const isoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, "Date must be in YYYY-MM-DD format")
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
  }, "Must be a valid calendar date");

export const httpUrlSchema = z.string().trim().refine((val) => {
  try {
    const url = new URL(val);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}, "Must be a valid http or https URL");

export const optionalHttpUrlSchema = z
  .union([httpUrlSchema, z.literal(""), z.null()])
  .optional()
  .transform((val) => (val === "" ? null : val));

export const optionalIsoDateSchema = z
  .union([isoDateSchema, z.literal(""), z.null()])
  .optional()
  .transform((val) => (val === "" ? null : val));

export function optionalTrimmedTextSchema(maxLength: number) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    })
    .refine(
      (val) => val === undefined || val === null || val.length <= maxLength,
      `Must be at most ${maxLength} characters`,
    );
}

/**
 * Parses unknown input with a Zod schema and throws ValidationError on failure.
 */
export function parseWithSchema<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) =>
        issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
      )
      .join("; ");
    throw new ValidationError(message || "Invalid input provided.");
  }
  return result.data;
}
