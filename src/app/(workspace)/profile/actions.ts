"use server";

import { revalidatePath } from "next/cache";
import type { CareerProfile, ProfileExperience, ProfileSkill } from "@/db/schema";
import {
  type ActionResult,
  formatZodFailure,
  handleActionError,
} from "@/lib/action-result";
import { requireSession } from "@/lib/session";
import { uuidSchema } from "@/lib/validations/common";
import {
  addSkillsSchema,
  createExperienceSchema,
  reorderExperiencesSchema,
  updateExperienceSchema,
  updateSkillSchema,
  upsertProfileHeaderSchema,
  type AddSkillsInput,
  type CreateExperienceInput,
  type ReorderExperiencesInput,
  type UpdateExperienceInput,
  type UpdateSkillInput,
  type UpsertProfileHeaderInput,
} from "@/lib/validations/profile.schema";
import {
  addSkills,
  createExperience,
  deleteExperience,
  deleteSkill,
  reorderExperiences,
  updateExperience,
  updateSkill,
  upsertProfileHeader,
  type AddSkillsResult,
} from "@/server/services/profile.service";

/**
 * Creates or updates the authenticated user's master career profile header.
 */
export async function upsertProfileHeaderAction(
  input: UpsertProfileHeaderInput,
): Promise<ActionResult<CareerProfile>> {
  const session = await requireSession();
  const parsed = upsertProfileHeaderSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const profile = await upsertProfileHeader(session.user.id, parsed.data);
    revalidatePath("/profile");
    return { success: true, data: profile };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Adds a new work, project, or education entry to the user's career profile.
 */
export async function createExperienceAction(
  input: CreateExperienceInput,
): Promise<ActionResult<ProfileExperience>> {
  const session = await requireSession();
  const parsed = createExperienceSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const experience = await createExperience(session.user.id, parsed.data);
    revalidatePath("/profile");
    return { success: true, data: experience };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Updates an owned experience entry on the user's career profile.
 */
export async function updateExperienceAction(
  experienceId: string,
  input: UpdateExperienceInput,
): Promise<ActionResult<ProfileExperience>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(experienceId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid experience ID." };
  }

  const parsedInput = updateExperienceSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateExperience(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/profile");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Deletes an owned experience entry from the user's career profile.
 */
export async function deleteExperienceAction(
  experienceId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(experienceId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid experience ID." };
  }

  try {
    await deleteExperience(session.user.id, parsedId.data);
    revalidatePath("/profile");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Persists a reordered list of experience IDs for the authenticated user.
 */
export async function reorderExperiencesAction(
  input: ReorderExperiencesInput,
): Promise<ActionResult<ProfileExperience[]>> {
  const session = await requireSession();
  const parsed = reorderExperiencesSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const updated = await reorderExperiences(session.user.id, parsed.data);
    revalidatePath("/profile");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Bulk adds comma-separated skills with case-insensitive deduplication.
 */
export async function addSkillsAction(
  input: AddSkillsInput,
): Promise<ActionResult<AddSkillsResult>> {
  const session = await requireSession();
  const parsed = addSkillsSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      ...formatZodFailure(parsed.error),
    };
  }

  try {
    const result = await addSkills(session.user.id, parsed.data);
    revalidatePath("/profile");
    return { success: true, data: result };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Updates an owned skill's name, category, or proficiency.
 */
export async function updateSkillAction(
  skillId: string,
  input: UpdateSkillInput,
): Promise<ActionResult<ProfileSkill>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(skillId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid skill ID." };
  }

  const parsedInput = updateSkillSchema.safeParse(input);
  if (!parsedInput.success) {
    return {
      success: false,
      ...formatZodFailure(parsedInput.error),
    };
  }

  try {
    const updated = await updateSkill(
      session.user.id,
      parsedId.data,
      parsedInput.data,
    );
    revalidatePath("/profile");
    return { success: true, data: updated };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}

/**
 * Removes an owned skill from the user's inventory.
 */
export async function deleteSkillAction(
  skillId: string,
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const parsedId = uuidSchema.safeParse(skillId);

  if (!parsedId.success) {
    return { success: false, error: "Invalid skill ID." };
  }

  try {
    await deleteSkill(session.user.id, parsedId.data);
    revalidatePath("/profile");
    return { success: true, data: { id: parsedId.data } };
  } catch (error) {
    return handleActionError(error, "profile/actions");
  }
}
