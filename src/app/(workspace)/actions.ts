"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import type { JobApplication } from "@/db/schema";
import { requireSession } from "@/lib/session";
import {
  createApplicationSchema,
  moveApplicationSchema,
  reorderApplicationsSchema,
  type CreateApplicationInput,
  type MoveApplicationInput,
  type ReorderApplicationsInput,
} from "@/lib/validations/application";
import { uuidSchema } from "@/lib/validations/common";
import { AppError } from "@/server/errors";
import {
  createApplication,
  deleteApplication,
  moveApplication,
  reorderApplications,
} from "@/server/services/application.service";

export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };

function formatZodFailure(error: z.ZodError): {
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

function handleActionError(error: unknown): { success: false; error: string } {
  if (error instanceof AppError) {
    return { success: false, error: error.message };
  }
  console.error("[workspace/actions] Unexpected error:", error);
  return {
    success: false,
    error: "Something went wrong while saving your changes. Please try again.",
  };
}

/**
 * Validates input and creates a new job application owned by the authenticated user.
 */
export async function createApplicationAction(
  input: CreateApplicationInput,
): Promise<ActionResult<JobApplication>> {
  const session = await requireSession();
  const parsed = createApplicationSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const created = await createApplication(session.user.id, parsed.data);
    revalidatePath("/");
    return { success: true, data: created };
  } catch (error) {
    return handleActionError(error);
  }
}

/**
 * Moves a Kanban card to a target status/order inside a single transaction
 * (firing the SAVED -> APPLIED appliedDate + timeline event rule automatically).
 */
export async function updateApplicationStatusAction(
  input: MoveApplicationInput,
): Promise<ActionResult<JobApplication>> {
  const session = await requireSession();
  const parsed = moveApplicationSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const updated = await moveApplication(session.user.id, parsed.data);
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error);
  }
}

/**
 * Persists updated boardOrder (and optional status changes) across one or more columns
 * inside a single database transaction.
 */
export async function reorderApplicationsAction(
  input: ReorderApplicationsInput,
): Promise<ActionResult<JobApplication[]>> {
  const session = await requireSession();
  const parsed = reorderApplicationsSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const updated = await reorderApplications(session.user.id, parsed.data);
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error);
  }
}

/**
 * Deletes an owned job application after verifying session and ownership.
 */
export async function deleteApplicationAction(
  applicationId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(applicationId);

  if (!parsedId.success) {
    return {
      success: false,
      error: "Invalid application ID.",
    };
  }

  try {
    await deleteApplication(session.user.id, parsedId.data);
    revalidatePath("/");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error);
  }
}
