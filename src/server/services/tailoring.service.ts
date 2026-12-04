import { and, eq } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import { applicationTailoring } from "@/db/schema";
import { parseWithSchema } from "@/lib/validations/common";
import {
  saveTailoringDraftsSchema,
  type SaveTailoringDraftsInput,
} from "@/lib/validations/tailoring.schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  getDefaultTailoringGenerator,
  type DraftsResult,
  type TailoringGenerator,
} from "@/server/tailoring";
import { assertApplicationOwned, type ServiceDeps } from "./helpers";
import {
  analyzeApplicationFit,
  buildApplicationFitReport,
  getTailoringForApplication,
  loadTailoringContext,
  type ApplicationTailoringState,
} from "./matching.service";

export interface TailoringServiceDeps extends ServiceDeps {
  generator?: TailoringGenerator;
}

export interface TailoringDraftPackage extends ApplicationTailoringState {
  drafts: DraftsResult;
}

function normalizeOptionalDraftText(
  value: string | null | undefined,
): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Generates and persists tailored summary and cover letter drafts for an owned
 * job application backed by the injected TailoringGenerator strategy.
 */
export async function generateApplicationDrafts(
  userId: string,
  applicationId: string,
  deps: TailoringServiceDeps = {},
): Promise<TailoringDraftPackage> {
  const db = deps.db ?? defaultDb;
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const context = await loadTailoringContext(userId, applicationId, { db });

  if (!context.hasJobDescription) {
    throw new ValidationError(
      "Save a job description snapshot before generating tailored drafts.",
    );
  }

  const fit = await generator.analyzeFit(context.input);
  const drafts = await generator.generateDrafts(context.input, fit);
  const now = new Date();

  const [saved] = await db
    .insert(applicationTailoring)
    .values({
      applicationId: context.applicationId,
      userId,
      matchScore: fit.matchScore,
      extractedKeywords: fit.extractedKeywords,
      matchedSkills: fit.matchedSkills,
      missingSkills: fit.missingSkills,
      recommendedBulletIds: fit.recommendedBullets,
      tailoredSummary: drafts.tailoredSummary,
      coverLetterDraft: drafts.coverLetterDraft,
      analyzedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: applicationTailoring.applicationId,
      set: {
        matchScore: fit.matchScore,
        extractedKeywords: fit.extractedKeywords,
        matchedSkills: fit.matchedSkills,
        missingSkills: fit.missingSkills,
        recommendedBulletIds: fit.recommendedBullets,
        tailoredSummary: drafts.tailoredSummary,
        coverLetterDraft: drafts.coverLetterDraft,
        analyzedAt: now,
        updatedAt: now,
      },
      setWhere: eq(applicationTailoring.userId, userId),
    })
    .returning();

  const report = buildApplicationFitReport(context, generator.providerName, fit, {
    analyzedAt: saved.analyzedAt,
    updatedAt: saved.updatedAt,
  });

  return {
    ...report,
    drafts,
  };
}

/**
 * Persists user-edited tailored summary and/or cover letter draft text for an
 * owned application. Initializes fit analysis first if no record exists yet.
 */
export async function saveTailoringDrafts(
  userId: string,
  rawInput: SaveTailoringDraftsInput,
  deps: TailoringServiceDeps = {},
): Promise<ApplicationTailoringState> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(saveTailoringDraftsSchema, rawInput);

  await assertApplicationOwned(db, userId, input.applicationId);

  const [existing] = await db
    .select({ id: applicationTailoring.id })
    .from(applicationTailoring)
    .where(
      and(
        eq(applicationTailoring.applicationId, input.applicationId),
        eq(applicationTailoring.userId, userId),
      ),
    )
    .limit(1);

  if (!existing) {
    await analyzeApplicationFit(userId, input.applicationId, deps);
  }

  const updateValues: Partial<typeof applicationTailoring.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.tailoredSummary !== undefined) {
    updateValues.tailoredSummary = normalizeOptionalDraftText(
      input.tailoredSummary,
    );
  }

  if (input.coverLetterDraft !== undefined) {
    updateValues.coverLetterDraft = normalizeOptionalDraftText(
      input.coverLetterDraft,
    );
  }

  const [updated] = await db
    .update(applicationTailoring)
    .set(updateValues)
    .where(
      and(
        eq(applicationTailoring.applicationId, input.applicationId),
        eq(applicationTailoring.userId, userId),
      ),
    )
    .returning();

  if (!updated) {
    throw new NotFoundError("Tailoring record not found.");
  }

  const state = await getTailoringForApplication(userId, input.applicationId, deps);
  if (!state) {
    throw new NotFoundError("Tailoring record not found.");
  }
  return state;
}
