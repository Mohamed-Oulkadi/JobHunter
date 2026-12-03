import { and, asc, eq, sql } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import {
  careerProfiles,
  profileExperiences,
  profileSkills,
  type CareerProfile,
  type ProfileExperience,
  type ProfileSkill,
} from "@/db/schema";
import { parseWithSchema, uuidSchema } from "@/lib/validations/common";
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
import { NotFoundError, ValidationError } from "@/server/errors";
import type { ServiceDeps } from "./helpers";
import type { DbClient } from "@/db";

export interface FullCareerProfile {
  profile: CareerProfile | null;
  experiences: ProfileExperience[];
  skills: ProfileSkill[];
}

export interface AddSkillsResult {
  added: ProfileSkill[];
  skipped: string[];
}

async function assertExperienceOwned(
  dbClient: DbClient,
  userId: string,
  experienceId: string,
): Promise<ProfileExperience> {
  const [row] = await dbClient
    .select()
    .from(profileExperiences)
    .where(
      and(
        eq(profileExperiences.id, experienceId),
        eq(profileExperiences.userId, userId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new NotFoundError("Experience entry not found.");
  }

  return row;
}

async function assertSkillOwned(
  dbClient: DbClient,
  userId: string,
  skillId: string,
): Promise<ProfileSkill> {
  const [row] = await dbClient
    .select()
    .from(profileSkills)
    .where(and(eq(profileSkills.id, skillId), eq(profileSkills.userId, userId)))
    .limit(1);

  if (!row) {
    throw new NotFoundError("Skill not found.");
  }

  return row;
}

/**
 * Fetches the authenticated user's complete master career profile, experiences, and skill inventory.
 */
export async function getFullProfile(
  userId: string,
  deps: ServiceDeps = {},
): Promise<FullCareerProfile> {
  const db = deps.db ?? defaultDb;

  const [profileRows, experiences, skills] = await Promise.all([
    db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, userId))
      .limit(1),
    db
      .select()
      .from(profileExperiences)
      .where(eq(profileExperiences.userId, userId))
      .orderBy(asc(profileExperiences.sortOrder), asc(profileExperiences.createdAt)),
    db
      .select()
      .from(profileSkills)
      .where(eq(profileSkills.userId, userId))
      .orderBy(
        asc(profileSkills.category),
        asc(sql`lower(${profileSkills.name})`),
      ),
  ]);

  return {
    profile: profileRows[0] ?? null,
    experiences,
    skills,
  };
}

/**
 * Creates or updates the user's career profile header, links, target roles, and summary.
 */
export async function upsertProfileHeader(
  userId: string,
  rawInput: UpsertProfileHeaderInput,
  deps: ServiceDeps = {},
): Promise<CareerProfile> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(upsertProfileHeaderSchema, rawInput);
  const now = new Date();

  const updateSet: Partial<typeof careerProfiles.$inferInsert> = {
    updatedAt: now,
  };
  if (input.headline !== undefined) updateSet.headline = input.headline;
  if (input.summary !== undefined) updateSet.summary = input.summary;
  if (input.targetRoles !== undefined) updateSet.targetRoles = input.targetRoles;
  if (input.location !== undefined) updateSet.location = input.location;
  if (input.linkedinUrl !== undefined) updateSet.linkedinUrl = input.linkedinUrl;
  if (input.githubUrl !== undefined) updateSet.githubUrl = input.githubUrl;
  if (input.portfolioUrl !== undefined) updateSet.portfolioUrl = input.portfolioUrl;

  const [upserted] = await db
    .insert(careerProfiles)
    .values({
      userId,
      headline: input.headline ?? null,
      summary: input.summary ?? null,
      targetRoles: input.targetRoles ?? [],
      location: input.location ?? null,
      linkedinUrl: input.linkedinUrl ?? null,
      githubUrl: input.githubUrl ?? null,
      portfolioUrl: input.portfolioUrl ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: careerProfiles.userId,
      set: updateSet,
    })
    .returning();

  return upserted;
}

/**
 * Appends or inserts a work, project, or education entry for the user.
 */
export async function createExperience(
  userId: string,
  rawInput: CreateExperienceInput,
  deps: ServiceDeps = {},
): Promise<ProfileExperience> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(createExperienceSchema, rawInput);

  return db.transaction(async (tx) => {
    let sortOrder = input.sortOrder;
    if (sortOrder === undefined) {
      const [maxRow] = await tx
        .select({
          maxOrder: sql<number>`coalesce(max(${profileExperiences.sortOrder}), -1)::int`,
        })
        .from(profileExperiences)
        .where(eq(profileExperiences.userId, userId));
      sortOrder = (maxRow?.maxOrder ?? -1) + 1;
    }

    const [created] = await tx
      .insert(profileExperiences)
      .values({
        userId,
        entryType: input.entryType,
        title: input.title,
        organization: input.organization ?? null,
        location: input.location ?? null,
        startDate: input.startDate ?? null,
        endDate: input.isCurrent ? null : (input.endDate ?? null),
        isCurrent: input.isCurrent,
        bullets: input.bullets,
        skillsUsed: input.skillsUsed,
        sortOrder,
      })
      .returning();

    return created;
  });
}

/**
 * Updates an owned experience entry and enforces start/end date integrity.
 */
export async function updateExperience(
  userId: string,
  experienceId: string,
  rawInput: UpdateExperienceInput,
  deps: ServiceDeps = {},
): Promise<ProfileExperience> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, experienceId);
  const input = parseWithSchema(updateExperienceSchema, rawInput);

  return db.transaction(async (tx) => {
    const existing = await assertExperienceOwned(tx, userId, validId);

    const nextIsCurrent = input.isCurrent ?? existing.isCurrent;
    const nextStartDate =
      input.startDate !== undefined ? input.startDate : existing.startDate;
    const nextEndDate = nextIsCurrent
      ? null
      : input.endDate !== undefined
        ? input.endDate
        : existing.endDate;

    if (
      !nextIsCurrent &&
      nextStartDate != null &&
      nextEndDate != null &&
      nextEndDate < nextStartDate
    ) {
      throw new ValidationError("End date must be on or after start date.");
    }

    const updateValues: Partial<typeof profileExperiences.$inferInsert> = {};
    if (input.entryType !== undefined) updateValues.entryType = input.entryType;
    if (input.title !== undefined) updateValues.title = input.title;
    if (input.organization !== undefined) {
      updateValues.organization = input.organization;
    }
    if (input.location !== undefined) updateValues.location = input.location;
    if (input.startDate !== undefined) updateValues.startDate = input.startDate;
    if (input.endDate !== undefined || input.isCurrent !== undefined) {
      updateValues.endDate = nextEndDate;
    }
    if (input.isCurrent !== undefined) updateValues.isCurrent = input.isCurrent;
    if (input.bullets !== undefined) updateValues.bullets = input.bullets;
    if (input.skillsUsed !== undefined) updateValues.skillsUsed = input.skillsUsed;
    if (input.sortOrder !== undefined) updateValues.sortOrder = input.sortOrder;

    if (Object.keys(updateValues).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(profileExperiences)
      .set(updateValues)
      .where(
        and(
          eq(profileExperiences.id, validId),
          eq(profileExperiences.userId, userId),
        ),
      )
      .returning();

    if (!updated) {
      throw new NotFoundError("Experience entry not found.");
    }

    return updated;
  });
}

/**
 * Deletes an owned experience entry and re-compacts contiguous sortOrder values.
 */
export async function deleteExperience(
  userId: string,
  experienceId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, experienceId);

  await db.transaction(async (tx) => {
    await assertExperienceOwned(tx, userId, validId);

    await tx
      .delete(profileExperiences)
      .where(
        and(
          eq(profileExperiences.id, validId),
          eq(profileExperiences.userId, userId),
        ),
      );

    const remaining = await tx
      .select({
        id: profileExperiences.id,
        sortOrder: profileExperiences.sortOrder,
      })
      .from(profileExperiences)
      .where(eq(profileExperiences.userId, userId))
      .orderBy(asc(profileExperiences.sortOrder), asc(profileExperiences.createdAt));

    for (let idx = 0; idx < remaining.length; idx++) {
      if (remaining[idx].sortOrder !== idx) {
        await tx
          .update(profileExperiences)
          .set({ sortOrder: idx })
          .where(
            and(
              eq(profileExperiences.id, remaining[idx].id),
              eq(profileExperiences.userId, userId),
            ),
          );
      }
    }
  });
}

/**
 * Persists a new ordering of the user's experience entries inside a single transaction.
 */
export async function reorderExperiences(
  userId: string,
  rawInput: ReorderExperiencesInput,
  deps: ServiceDeps = {},
): Promise<ProfileExperience[]> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(reorderExperiencesSchema, rawInput);

  return db.transaction(async (tx) => {
    const ownedRows = await tx
      .select({ id: profileExperiences.id })
      .from(profileExperiences)
      .where(eq(profileExperiences.userId, userId))
      .orderBy(asc(profileExperiences.sortOrder), asc(profileExperiences.createdAt));

    const ownedIdSet = new Set(ownedRows.map((row) => row.id));
    for (const id of input.orderedIds) {
      if (!ownedIdSet.has(id)) {
        throw new NotFoundError("Experience entry not found.");
      }
    }

    const orderedSet = new Set(input.orderedIds);
    const fullOrder = [
      ...input.orderedIds,
      ...ownedRows.map((row) => row.id).filter((id) => !orderedSet.has(id)),
    ];

    for (let idx = 0; idx < fullOrder.length; idx++) {
      await tx
        .update(profileExperiences)
        .set({ sortOrder: idx })
        .where(
          and(
            eq(profileExperiences.id, fullOrder[idx]),
            eq(profileExperiences.userId, userId),
          ),
        );
    }

    return tx
      .select()
      .from(profileExperiences)
      .where(eq(profileExperiences.userId, userId))
      .orderBy(asc(profileExperiences.sortOrder), asc(profileExperiences.createdAt));
  });
}

/**
 * Adds one or more skills while deduplicating case-insensitively within the batch and DB.
 */
export async function addSkills(
  userId: string,
  rawInput: AddSkillsInput,
  deps: ServiceDeps = {},
): Promise<AddSkillsResult> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(addSkillsSchema, rawInput);

  const rawTokens: string[] = [];
  if (typeof input.skillsText === "string") {
    for (const part of input.skillsText.split(/[,\n]/)) {
      const normalized = part.replace(/\s+/g, " ").trim();
      if (normalized) rawTokens.push(normalized);
    }
  }
  if (Array.isArray(input.names)) {
    for (const part of input.names) {
      const normalized = part.replace(/\s+/g, " ").trim();
      if (normalized) rawTokens.push(normalized);
    }
  }

  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select({ name: profileSkills.name })
      .from(profileSkills)
      .where(eq(profileSkills.userId, userId));

    const seenLower = new Set(
      existingRows.map((row) => row.name.toLowerCase()),
    );

    const toInsert: Array<typeof profileSkills.$inferInsert> = [];
    const skipped: string[] = [];

    for (const token of rawTokens) {
      const key = token.toLowerCase();
      if (seenLower.has(key)) {
        skipped.push(token);
        continue;
      }
      seenLower.add(key);
      toInsert.push({
        userId,
        name: token,
        category: input.category,
        proficiency: input.proficiency,
      });
    }

    if (toInsert.length === 0) {
      return { added: [], skipped };
    }

    const added = await tx.insert(profileSkills).values(toInsert).returning();
    return { added, skipped };
  });
}

/**
 * Updates an owned skill's name, category, or proficiency while preventing case-insensitive collisions.
 */
export async function updateSkill(
  userId: string,
  skillId: string,
  rawInput: UpdateSkillInput,
  deps: ServiceDeps = {},
): Promise<ProfileSkill> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, skillId);
  const input = parseWithSchema(updateSkillSchema, rawInput);

  return db.transaction(async (tx) => {
    const existing = await assertSkillOwned(tx, userId, validId);

    if (
      input.name !== undefined &&
      input.name.toLowerCase() !== existing.name.toLowerCase()
    ) {
      const [duplicate] = await tx
        .select({ name: profileSkills.name })
        .from(profileSkills)
        .where(
          and(
            eq(profileSkills.userId, userId),
            sql`lower(${profileSkills.name}) = ${input.name.toLowerCase()}`,
          ),
        )
        .limit(1);

      if (duplicate) {
        throw new ValidationError(
          `Skill "${duplicate.name}" already exists in your inventory.`,
        );
      }
    }

    const updateValues: Partial<typeof profileSkills.$inferInsert> = {};
    if (input.name !== undefined) updateValues.name = input.name;
    if (input.category !== undefined) updateValues.category = input.category;
    if (input.proficiency !== undefined) {
      updateValues.proficiency = input.proficiency;
    }

    if (Object.keys(updateValues).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(profileSkills)
      .set(updateValues)
      .where(
        and(eq(profileSkills.id, validId), eq(profileSkills.userId, userId)),
      )
      .returning();

    if (!updated) {
      throw new NotFoundError("Skill not found.");
    }

    return updated;
  });
}

/**
 * Deletes an owned skill from the user's inventory.
 */
export async function deleteSkill(
  userId: string,
  skillId: string,
  deps: ServiceDeps = {},
): Promise<void> {
  const db = deps.db ?? defaultDb;
  const validId = parseWithSchema(uuidSchema, skillId);

  const deleted = await db
    .delete(profileSkills)
    .where(and(eq(profileSkills.id, validId), eq(profileSkills.userId, userId)))
    .returning({ id: profileSkills.id });

  if (deleted.length === 0) {
    throw new NotFoundError("Skill not found.");
  }
}
