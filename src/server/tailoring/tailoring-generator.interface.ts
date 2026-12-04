export interface TailoringInput {
  companyName: string;
  roleTitle: string;
  jobDescription: string;
  profile: {
    headline: string | null;
    summary: string | null;
    skills: Array<{ name: string; proficiency: "CORE" | "FAMILIAR" }>;
    experiences: Array<{
      id: string;
      entryType: "WORK" | "PROJECT" | "EDUCATION";
      title: string;
      organization: string | null;
      bullets: string[];
      skillsUsed: string[];
    }>;
  };
}

export interface FitAnalysisResult {
  matchScore: number; // 0-100 integer
  extractedKeywords: string[];
  matchedSkills: string[];
  missingSkills: string[];
  recommendedBullets: Array<{
    experienceId: string;
    bulletIndex: number;
    score: number;
    matchedKeywords: string[];
  }>;
}

export interface DraftsResult {
  tailoredSummary: string;
  coverLetterDraft: string;
}

export interface TailoringGenerator {
  readonly providerName: string;
  analyzeFit(input: TailoringInput): Promise<FitAnalysisResult>;
  generateDrafts(input: TailoringInput, fit: FitAnalysisResult): Promise<DraftsResult>;
}
