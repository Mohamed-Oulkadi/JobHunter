export type {
  DraftsResult,
  FitAnalysisResult,
  TailoringGenerator,
  TailoringInput,
} from "./tailoring-generator.interface";
export { DeterministicTailoringGenerator } from "./deterministic-tailoring.generator";

import { DeterministicTailoringGenerator } from "./deterministic-tailoring.generator";
import type { TailoringGenerator } from "./tailoring-generator.interface";

const defaultGenerator = new DeterministicTailoringGenerator();

/**
 * Returns the active TailoringGenerator strategy provider.
 */
export function getDefaultTailoringGenerator(): TailoringGenerator {
  return defaultGenerator;
}
