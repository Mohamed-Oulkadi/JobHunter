import {
  getDefaultTailoringGenerator,
  type DraftsResult,
  type TailoringGenerator,
} from "@/server/tailoring";
import {
  buildApplicationFitReport,
  loadTailoringContext,
  type ApplicationFitReport,
} from "./matching.service";
import type { ServiceDeps } from "./helpers";

export interface TailoringServiceDeps extends ServiceDeps {
  generator?: TailoringGenerator;
}

export interface TailoringDraftPackage extends ApplicationFitReport {
  drafts: DraftsResult;
}

/**
 * Generates tailored summary and cover letter drafts for an owned job application
 * backed by the injected TailoringGenerator strategy.
 */
export async function generateApplicationDrafts(
  userId: string,
  applicationId: string,
  deps: TailoringServiceDeps = {},
): Promise<TailoringDraftPackage> {
  const generator = deps.generator ?? getDefaultTailoringGenerator();
  const context = await loadTailoringContext(userId, applicationId, deps);
  const fit = await generator.analyzeFit(context.input);
  const drafts = await generator.generateDrafts(context.input, fit);
  const report = buildApplicationFitReport(context, generator.providerName, fit);

  return {
    ...report,
    drafts,
  };
}
