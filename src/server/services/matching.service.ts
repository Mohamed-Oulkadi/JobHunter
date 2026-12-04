import { and, eq } from "drizzle-orm";
import { db as defaultDb, type DbClient } from "@/db";
import {
  applicationTailoring,
  type ApplicationTailoringRecord,
  type ProfileEntryType,
} from "@/db/schema";
import { normalizeSkillName } from "@/lib/matching/keyword-extractor";
import { parseWithSchema } from "@/lib/validations/common";
import {
  analyzeFitSchema,
  promoteMissingSkillSchema,
  type PromoteMissingSkillInput,
} from "@/lib/validations/tailoring.schema";
import { ValidationError } from "@/server/errors";
import {
  getDefaultTailoringGenerator,
  type DraftsResult,
  type FitAnalysisResult,
  type TailoringGenerator,
  type TailoringInput,
} from "@/server/tailoring";
import { assertApplicationOwned, type ServiceDeps } from "./helpers";
import { addSkills, getFullProfile } from "./profile.service";

export interface MatchingServiceDeps extends ServiceDeps {
  generator?: TailoringGenerator;
}

export interface RecommendedBulletDetail {
  experienceId: string;
  bulletIndex: number;
  score: number;
  matchedKeywords: string[];
  entryType: ProfileEntryType;
  experienceTitle: string;
  organization: string | null;
  bulletText: string;
}

export interface ApplicationFitReport {
  applicationId: string;
  companyName: string;
  roleTitle: string;
  providerName: string;
  hasJobDescription: boolean;
  hasProfileContent: boolean;
  fit: FitAnalysisResult;
  recommendedBulletDetails: RecommendedBulletDetail[];
  analyzedAt: Date | null;
  updatedAt: Date | null;
}

export interface ApplicationTailoringState extends ApplicationFitReport {
  drafts: DraftsResult | null;
}

export interface LoadedTailoringContext {
  applicationId: string;
  hasJobDescription: boolean;
  hasProfileContent: boolean;
  input: TailoringInput;
}

export function extractPersistedDrafts(
  record: Pick<ApplicationTailoringRecord, "tailoredSummary" | "coverLetterDraft">,
): DraftsResult | null {
  if (record.tailoredSummary === null && record.coverLetterDraft === null) {
    return null;
  }
  return {
    tailoredSummary: record.tailoredSummary ?? "",
    coverLetterDraft: record.coverLetterDraft ?? "",
  };
}

/**
 * Loads an owned job application and the user's master career profile,
 * adapting them into the vendor-neutral TailoringInput contract.
 */
export async function loadTailoringContext(
  userId: string,
  applicationId: string,
  deps: ServiceDeps = {},
): Promise<LoadedTailoringContext> {
  const db = deps.db ?? defaultDb;
  const { applicationId: validAppId } = parseWithSchema(analyzeFitSchema, {
    applicationId,
  });

  const [application, fullProfile] = await Promise.all([
    assertApplicationOwned(db, userId, validAppId),
    getFullProfile(userId, { db }),
  ]);

  const jobDescription = application.jobDescriptionSnapshot ?? "";
  const hasJobDescription = jobDescription.trim().length > 0;
  const hasProfileContent =
    fullProfile.skills.length > 0 ||
    fullProfile.experiences.length > 0 ||
    Boolean(fullProfile.profile?.summary?.trim()) ||
    Boolean(fullProfile.profile?.headline?.trim());

  return {
    applicationId: application.id,
    hasJobDescription,
    hasProfileContent,
    input: {
      companyName: application.companyName,
      roleTitle: application.roleTitle,
      jobDescription,
      profile: {
        headline: fullProfile.profile?.headline ?? null,
        summary: fullProfile.profile?.summary ?? null,
        skills: fullProfile.skills.map((skill) => ({
          name: skill.name,
          proficiency: skill.proficiency,
        })),
        experiences: fullProfile.experiences.map((exp) => ({
          id: exp.id,
          entryType: exp.entryType,
          title: exp.title,
          organization: exp.organization,
          bullets: exp.bullets,
          skillsUsed: exp.skillsUsed,
        })),
      },
    },
  };
}

/**
 * Formats raw FitAnalysisResult alongside hydrated experience bullet text for UI presentation.
 */
export function buildApplicationFitReport(
  context: LoadedTailoringContext,
  providerName: string,
  fit: FitAnalysisResult,
  timestamps: { analyzedAt: Date | null; updatedAt: Date | null } = {
    analyzedAt: null,
    updatedAt: null,
  },
): ApplicationFitReport {
  const expById = new Map(
    context.input.profile.experiences.map((exp) => [exp.id, exp]),
  );

  const recommendedBulletDetails: RecommendedBulletDetail[] = [];
  for (const rec of fit.recommendedBullets) {
    const exp = expById.get(rec.experienceId);
    if (!exp) continue;
    const bulletText = exp.bullets[rec.bulletIndex];
    if (!bulletText) continue;

    recommendedBulletDetails.push({
      experienceId: rec.experienceId,
      bulletIndex: rec.bulletIndex,
      score: rec.score,
      matchedKeywords: rec.matchedKeywords,
      entryType: exp.entryType,
      experienceTitle: exp.title,
      organization: exp.organization,
      bulletText,
    });
  }

  return {
    applicationId: context.applicationId,
    companyName: context.input.companyName,
    roleTitle: context.input.roleTitle,
    providerName,
    hasJobDescription: context.hasJobDescription,
    hasProfileContent: context.hasProfileContent,
    fit,
    recommendedBulletDetails,
    analyzedAt: timestamps.analyzedAt,
    updatedAt: timestamps.updatedAt,
  };
}

async function upsertPersistedFit(
  db: DbClient,
  userId: string,
  applicationId: string,
  fit: FitAnalysisResult,
  now: Date,
): Promise<ApplicationTailoringRecord> {
  const [saved] = await db
    .insert(applicationTailoring)
    .values({
      applicationId,
      userId,
      matchScore: fit.matchScore,
      extractedKeywords: fit.extractedKeywords,
      matchedSkills: fit.matchedSkills,
      missingSkills: fit.missingSkills,
      recommendedBulletIds: fit.recommendedBullets,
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
        analyzedAt: now,
        updatedAt: now,
      },
      setWhere: eq(applicationTailoring.userId, userId),
    })
    .returning();

  return saved;
}

/**
 * Evaluates and persists how well the authenticated user's master career profile fits
 * the specified job application. Preserves existing manual draft edits on re-analysis.
 */
export async function analyzeApplicationFit(
  userId: string,
  applicationId: string,
  deps: MatchingServiceDeps = {},
): Promise<ApplicationTailoringState> {
  const db = deps.db ?? defaultDb;
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const context = await loadTailoringContext(userId, applicationId, { db });

  if (!context.hasJobDescription) {
    throw new ValidationError(
      "Save a job description snapshot before analyzing job fit.",
    );
  }

  const fit = await generator.analyzeFit(context.input);
  const saved = await upsertPersistedFit(
    db,
    userId,
    context.applicationId,
    fit,
    new Date(),
  );

  const report = buildApplicationFitReport(context, generator.providerName, fit, {
    analyzedAt: saved.analyzedAt,
    updatedAt: saved.updatedAt,
  });

  return {
    ...report,
    drafts: extractPersistedDrafts(saved),
  };
}

/**
 * Loads persisted tailoring analysis and drafts for an owned job application.
 * Returns null if the application has not been analyzed yet.
 */
export async function getTailoringForApplication(
  userId: string,
  applicationId: string,
  deps: MatchingServiceDeps = {},
): Promise<ApplicationTailoringState | null> {
  const db = deps.db ?? defaultDb;
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const context = await loadTailoringContext(userId, applicationId, { db });

  const [record] = await db
    .select()
    .from(applicationTailoring)
    .where(
      and(
        eq(applicationTailoring.applicationId, context.applicationId),
        eq(applicationTailoring.userId, userId),
      ),
    )
    .limit(1);

  if (!record) {
    return null;
  }

  const fit: FitAnalysisResult = {
    matchScore: record.matchScore,
    extractedKeywords: record.extractedKeywords,
    matchedSkills: record.matchedSkills,
    missingSkills: record.missingSkills,
    recommendedBullets: record.recommendedBulletIds,
  };

  const report = buildApplicationFitReport(context, generator.providerName, fit, {
    analyzedAt: record.analyzedAt,
    updatedAt: record.updatedAt,
  });

  return {
    ...report,
    drafts: extractPersistedDrafts(record),
  };
}

/**
 * Adds a missing keyword skill to the user's Master Career Profile and immediately
 * re-computes and persists the updated application fit analysis.
 */
export async function promoteMissingSkillToProfile(
  userId: string,
  rawInput: PromoteMissingSkillInput,
  deps: MatchingServiceDeps = {},
): Promise<ApplicationTailoringState> {
  const db = deps.db ?? defaultDb;
  const input = parseWithSchema(promoteMissingSkillSchema, rawInput);

  await assertApplicationOwned(db, userId, input.applicationId);

  const canonicalName = normalizeSkillName(input.skillName);
  await addSkills(
    userId,
    {
      names: [canonicalName],
      category: input.category,
      proficiency: input.proficiency,
    },
    { db },
  );

  return analyzeApplicationFit(userId, input.applicationId, deps);
}
