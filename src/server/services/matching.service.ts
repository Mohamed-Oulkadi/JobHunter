import { db as defaultDb } from "@/db";
import type { ProfileEntryType } from "@/db/schema";
import { parseWithSchema } from "@/lib/validations/common";
import { analyzeFitSchema } from "@/lib/validations/tailoring.schema";
import {
  getDefaultTailoringGenerator,
  type FitAnalysisResult,
  type TailoringGenerator,
  type TailoringInput,
} from "@/server/tailoring";
import { assertApplicationOwned, type ServiceDeps } from "./helpers";
import { getFullProfile } from "./profile.service";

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
}

export interface LoadedTailoringContext {
  applicationId: string;
  hasJobDescription: boolean;
  hasProfileContent: boolean;
  input: TailoringInput;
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
  };
}

/**
 * Evaluates how well the authenticated user's master career profile fits the specified job application.
 */
export async function analyzeApplicationFit(
  userId: string,
  applicationId: string,
  deps: MatchingServiceDeps = {},
): Promise<ApplicationFitReport> {
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const context = await loadTailoringContext(userId, applicationId, deps);
  const fit = await generator.analyzeFit(context.input);

  return buildApplicationFitReport(context, generator.providerName, fit);
}
