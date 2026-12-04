"use server";

import { revalidatePath } from "next/cache";
import type { DiscoveredJobRecord, JobWatcherRecord } from "@/db/schema/watchers";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import {
  createWatcherSchema,
  updateWatcherSchema,
  type CreateWatcherInput,
  type UpdateWatcherInput,
} from "@/lib/validations/watchers.schema";
import {
  createWatcher,
  deleteWatcher,
  dismissDiscoveredJob,
  pollSingleWatcher,
  promoteDiscoveredJob,
  updateWatcher,
  type PollWatcherResult,
  type PromoteDiscoveredJobResult,
} from "@/server/services/watcher.service";

function revalidateWatcherPaths() {
  revalidatePath("/watchers");
  revalidatePath("/");
  revalidatePath("/", "layout");
}

/**
 * Creates a new job feed or career page watcher owned by the authenticated user.
 */
export async function createWatcherAction(
  input: CreateWatcherInput,
): Promise<ActionResult<JobWatcherRecord>> {
  const session = await requireSession();
  const parsed = createWatcherSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const created = await createWatcher(session.user.id, parsed.data);
    revalidateWatcherPaths();
    return { success: true, data: created };
  } catch (error) {
    return handleActionError(error, "watchers/actions#create");
  }
}

/**
 * Updates an owned job watcher (pause/resume, keywords, URL, poll cadence).
 */
export async function updateWatcherAction(
  watcherId: string,
  input: UpdateWatcherInput,
): Promise<ActionResult<JobWatcherRecord>> {
  const session = await requireSession();
  const idResult = uuidSchema.safeParse(watcherId);
  if (!idResult.success) {
    return { success: false, error: "Invalid watcher ID." };
  }

  const parsed = updateWatcherSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const updated = await updateWatcher(session.user.id, idResult.data, parsed.data);
    revalidateWatcherPaths();
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "watchers/actions#update");
  }
}

/**
 * Deletes an owned job watcher and its staged discovered jobs.
 */
export async function deleteWatcherAction(
  watcherId: string,
): Promise<ActionResult<{ deleted: true }>> {
  const session = await requireSession();
  const idResult = uuidSchema.safeParse(watcherId);
  if (!idResult.success) {
    return { success: false, error: "Invalid watcher ID." };
  }

  try {
    await deleteWatcher(session.user.id, idResult.data);
    revalidateWatcherPaths();
    return { success: true, data: { deleted: true } };
  } catch (error) {
    return handleActionError(error, "watchers/actions#delete");
  }
}

/**
 * Triggers an immediate manual poll for a single owned watcher.
 */
export async function pollWatcherNowAction(
  watcherId: string,
): Promise<ActionResult<PollWatcherResult>> {
  const session = await requireSession();
  const idResult = uuidSchema.safeParse(watcherId);
  if (!idResult.success) {
    return { success: false, error: "Invalid watcher ID." };
  }

  try {
    const result = await pollSingleWatcher(session.user.id, idResult.data);
    revalidateWatcherPaths();
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "watchers/actions#pollNow");
  }
}

/**
 * Atomically promotes a discovered job listing into the SAVED pipeline column.
 */
export async function promoteDiscoveredJobAction(
  discoveredJobId: string,
): Promise<ActionResult<PromoteDiscoveredJobResult>> {
  const session = await requireSession();
  const idResult = uuidSchema.safeParse(discoveredJobId);
  if (!idResult.success) {
    return { success: false, error: "Invalid discovered job ID." };
  }

  try {
    const result = await promoteDiscoveredJob(session.user.id, idResult.data);
    revalidateWatcherPaths();
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "watchers/actions#promote");
  }
}

/**
 * Marks a discovered job listing as dismissed so it leaves the NEW inbox.
 */
export async function dismissDiscoveredJobAction(
  discoveredJobId: string,
): Promise<ActionResult<DiscoveredJobRecord>> {
  const session = await requireSession();
  const idResult = uuidSchema.safeParse(discoveredJobId);
  if (!idResult.success) {
    return { success: false, error: "Invalid discovered job ID." };
  }

  try {
    const updated = await dismissDiscoveredJob(session.user.id, idResult.data);
    revalidateWatcherPaths();
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "watchers/actions#dismiss");
  }
}
