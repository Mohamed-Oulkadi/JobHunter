import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
      "DATABASE_URL must be a PostgreSQL connection string",
    ),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z
    .string()
    .min(1, "BETTER_AUTH_URL is required")
    .refine((val) => {
      try {
        new URL(val);
        return true;
      } catch {
        return false;
      }
    }, "BETTER_AUTH_URL must be a valid URL"),
  STORAGE_LOCAL_DIR: z.string().min(1).default("./uploads"),
  CRON_SECRET: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

const cronSecretSchema = z
  .string()
  .trim()
  .min(16, "CRON_SECRET must be at least 16 characters")
  .optional();

let cachedEnv: ServerEnv | null = null;

/**
 * Reads and validates CRON_SECRET from the runtime environment without throwing if unset.
 * Returns null when missing or shorter than 16 characters so callers fail closed.
 */
export function getCronSecret(): string | null {
  const parsed = cronSecretSchema.safeParse(process.env.CRON_SECRET);
  if (!parsed.success || !parsed.data) {
    return null;
  }
  return parsed.data;
}

/**
 * Validates and returns server-side environment variables via Zod.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    STORAGE_LOCAL_DIR: process.env.STORAGE_LOCAL_DIR || "./uploads",
    CRON_SECRET: process.env.CRON_SECRET,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${details}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
