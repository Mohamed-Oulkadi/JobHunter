"use server";

import { revalidatePath } from "next/cache";
import type { ApplicationEvent, JobApplication } from "@/db/schema";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import {
  createApplicationSchema,
  moveApplicationSchema,
  reorderApplicationsSchema,
  logFollowUpSchema,
  updateApplicationSchema,
  type CreateApplicationInput,
  type MoveApplicationInput,
  type ReorderApplicationsInput,
  type UpdateApplicationInput,
} from "@/lib/validations/application";
import { uuidSchema } from "@/lib/validations/common";
import {
  createEventSchema,
  updateEventSchema,
  type CreateEventBodyInput,
  type UpdateEventInput,
} from "@/lib/validations/event";
import {
  createApplication,
  deleteApplication,
  logFollowUpAndSnooze,
  markApplicationGhosted,
  moveApplication,
  reorderApplications,
  updateApplication,
  type FollowUpMutationResult,
} from "@/server/services/application.service";
import {
  createEvent,
  deleteEvent,
  updateEvent,
} from "@/server/services/event.service";
import {
  analyzeApplicationFit,
  promoteMissingSkillToProfile,
  type ApplicationTailoringState,
} from "@/server/services/matching.service";
import {
  generateApplicationDrafts,
  saveTailoringDrafts,
  type TailoringDraftPackage,
} from "@/server/services/tailoring.service";
import {
  promoteMissingSkillSchema,
  saveTailoringDraftsSchema,
  type PromoteMissingSkillInput,
  type SaveTailoringDraftsInput,
} from "@/lib/validations/tailoring.schema";

export type { ActionResult };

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
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Updates metadata fields, job description snapshot, or notes for an owned job application.
 */
export async function updateApplicationAction(
  applicationId: string,
  input: UpdateApplicationInput,
): Promise<ActionResult<JobApplication>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(applicationId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid application ID." };
  }

  const parsedInput = updateApplicationSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateApplication(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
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
    return handleActionError(error, "workspace/actions");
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
    return handleActionError(error, "workspace/actions");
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
    revalidatePath("/documents");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Logs a new timeline event on an owned job application.
 */
export async function createEventAction(
  applicationId: string,
  input: CreateEventBodyInput,
): Promise<ActionResult<ApplicationEvent>> {
  const session = await requireSession();
  const parsed = createEventSchema.safeParse({
    ...input,
    applicationId,
  });

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const created = await createEvent(session.user.id, parsed.data);
    revalidatePath("/");
    return { success: true, data: created };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Updates an existing timeline event after verifying session and application ownership.
 */
export async function updateEventAction(
  eventId: string,
  input: UpdateEventInput,
): Promise<ActionResult<ApplicationEvent>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(eventId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid event ID." };
  }

  const parsedInput = updateEventSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateEvent(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Deletes an existing timeline event after verifying session and ownership.
 */
export async function deleteEventAction(
  eventId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(eventId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid event ID." };
  }

  try {
    await deleteEvent(session.user.id, parsedId.data);
    revalidatePath("/");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Logs a FOLLOW_UP timeline event and snoozes nextFollowUpDate by +7 days atomically.
 */
export async function logFollowUpAction(
  applicationId: string,
  note?: string | null,
): Promise<ActionResult<FollowUpMutationResult>> {
  const session = await requireSession();
  const parsed = logFollowUpSchema.safeParse({
    applicationId,
    note,
    snoozeDays: 7,
  });

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const result = await logFollowUpAndSnooze(
      session.user.id,
      parsed.data.applicationId,
      parsed.data.note,
      parsed.data.snoozeDays,
    );
    revalidatePath("/");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Marks an application as GHOSTED, clears nextFollowUpDate, and logs an automated note.
 */
export async function markGhostedAction(
  applicationId: string,
): Promise<ActionResult<FollowUpMutationResult>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(applicationId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid application ID." };
  }

  try {
    const result = await markApplicationGhosted(session.user.id, parsedId.data);
    revalidatePath("/");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Analyzes skill match, keyword gaps, and top experience bullets for an owned application,
 * persisting the analysis into application_tailoring.
 */
export async function analyzeApplicationFitAction(
  applicationId: string,
): Promise<ActionResult<ApplicationTailoringState>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(applicationId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid application ID." };
  }

  try {
    const report = await analyzeApplicationFit(session.user.id, parsedId.data);
    revalidatePath("/");
    return { success: true, data: report };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Synthesizes and persists tailored summary and cover letter drafts using the configured TailoringGenerator.
 */
export async function generateTailoringDraftsAction(
  applicationId: string,
): Promise<ActionResult<TailoringDraftPackage>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(applicationId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid application ID." };
  }

  try {
    const result = await generateApplicationDrafts(
      session.user.id,
      parsedId.data,
    );
    revalidatePath("/");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Saves manual user edits to an application's tailored summary and cover letter draft.
 */
export async function saveTailoringDraftsAction(
  input: SaveTailoringDraftsInput,
): Promise<ActionResult<ApplicationTailoringState>> {
  const session = await requireSession();
  const parsed = saveTailoringDraftsSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const saved = await saveTailoringDrafts(session.user.id, parsed.data);
    revalidatePath("/");
    return { success: true, data: saved };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}

/**
 * Promotes a missing job keyword directly into the user's Master Career Profile
 * and refreshes the application's persisted fit score.
 */
export async function promoteMissingSkillAction(
  input: PromoteMissingSkillInput,
): Promise<ActionResult<ApplicationTailoringState>> {
  const session = await requireSession();
  const parsed = promoteMissingSkillSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const updated = await promoteMissingSkillToProfile(
      session.user.id,
      parsed.data,
    );
    revalidatePath("/");
    revalidatePath("/profile");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "workspace/actions");
  }
}
