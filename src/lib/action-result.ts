import type { z } from "zod";
import { AppError } from "@/server/errors";

export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Formats Zod validation issues into a top-level message plus per-field error lists.
 */
export function formatZodFailure(error: z.ZodError): {
  error: string;
  fieldErrors: Record<string, string[]>;
} {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }

  const firstIssue = error.issues[0];
  const message = firstIssue
    ? firstIssue.message
    : "Please review the highlighted fields and try again.";

  return { error: message, fieldErrors };
}

/**
 * Converts known AppError instances into clean failure results without leaking unexpected stack details.
 */
export function handleActionError(
  error: unknown,
  context: string,
): { success: false; error: string } {
  if (error instanceof AppError) {
    return { success: false, error: error.message };
  }

  console.error(`[${context}] Unexpected error:`, error);
  return {
    success: false,
    error: "Something went wrong while saving your changes. Please try again.",
  };
}
