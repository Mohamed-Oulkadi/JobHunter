import {
  buildBoundaryKeywordRegex,
  extractCanonicalKeywords,
  getAliasesForCanonicalSkill,
  normalizeSkillName,
} from "@/lib/matching/keyword-extractor";
import type {
  DraftsResult,
  FitAnalysisResult,
  TailoringGenerator,
  TailoringInput,
} from "./tailoring-generator.interface";

const MAX_RECOMMENDED_BULLETS = 8;
const MAX_SUMMARY_SKILLS = 5;
const MAX_LETTER_SKILLS = 6;
const MAX_LETTER_BULLETS = 3;

interface IndexedSkillInventory {
  weights: Map<string, number>;
  customSkills: string[];
}

interface BulletSnippet {
  experienceTitle: string;
  organization: string | null;
  bullet: string;
  matchedKeywords: string[];
}

function buildSkillInventory(profile: TailoringInput["profile"]): IndexedSkillInventory {
  const weights = new Map<string, number>();
  const customSet = new Set<string>();

  const registerSkill = (raw: string, weight: number) => {
    const canonical = normalizeSkillName(raw);
    if (!canonical) return;

    const current = weights.get(canonical) ?? 0;
    if (weight > current) {
      weights.set(canonical, weight);
    }

    if (getAliasesForCanonicalSkill(canonical).length === 0) {
      customSet.add(canonical);
    }
  };

  for (const skill of profile.skills) {
    registerSkill(skill.name, skill.proficiency === "CORE" ? 1.0 : 0.75);
  }

  for (const exp of profile.experiences) {
    for (const used of exp.skillsUsed) {
      registerSkill(used, 0.75);
    }
  }

  return {
    weights,
    customSkills: Array.from(customSet),
  };
}

function extractMatchingCustomSkills(
  text: string,
  customSkills: readonly string[],
): string[] {
  if (!text || customSkills.length === 0) {
    return [];
  }

  const regex = buildBoundaryKeywordRegex(customSkills);
  if (!regex) {
    return [];
  }

  const lowerToCanonical = new Map<string, string>(
    customSkills.map((skill) => [skill.toLowerCase(), skill]),
  );
  const found = new Set<string>();
  const ordered: string[] = [];

  for (const match of text.matchAll(regex)) {
    const surface = match[1];
    if (!surface) continue;
    const canonical = lowerToCanonical.get(surface.toLowerCase());
    if (canonical && !found.has(canonical)) {
      found.add(canonical);
      ordered.push(canonical);
    }
  }

  return ordered;
}

function extractCombinedKeywords(
  text: string,
  customSkills: readonly string[],
): string[] {
  const canonical = extractCanonicalKeywords(text);
  const custom = extractMatchingCustomSkills(text, customSkills);
  return Array.from(new Set([...canonical, ...custom]));
}

function entryTypeWeight(entryType: "WORK" | "PROJECT" | "EDUCATION"): number {
  if (entryType === "WORK") return 5;
  if (entryType === "PROJECT") return 3;
  return 1;
}

function formatList(items: readonly string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function extractLeadSentence(summary: string | null): string | null {
  if (!summary) return null;
  const trimmed = summary.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  const match = /^(.+?[.!?])(?:\s|$)/.exec(trimmed);
  return match ? match[1] : trimmed;
}

function resolveBulletSnippets(
  input: TailoringInput,
  fit: FitAnalysisResult,
): BulletSnippet[] {
  const expById = new Map(input.profile.experiences.map((exp) => [exp.id, exp]));
  const resolved: BulletSnippet[] = [];

  for (const rec of fit.recommendedBullets) {
    const exp = expById.get(rec.experienceId);
    if (!exp) continue;
    const bullet = exp.bullets[rec.bulletIndex];
    if (!bullet || !bullet.trim()) continue;

    resolved.push({
      experienceTitle: exp.title,
      organization: exp.organization,
      bullet: bullet.trim(),
      matchedKeywords: rec.matchedKeywords,
    });
  }

  return resolved;
}

/**
 * Fast, offline, deterministic TailoringGenerator implementation based on
 * canonical keyword extraction, skill weighting, and grounded profile templates.
 */
export class DeterministicTailoringGenerator implements TailoringGenerator {
  readonly providerName = "deterministic-v1";

  async analyzeFit(input: TailoringInput): Promise<FitAnalysisResult> {
    const inventory = buildSkillInventory(input.profile);
    const searchableJd = [input.roleTitle, input.jobDescription]
      .filter((part) => part.trim().length > 0)
      .join("\n");

    const extractedKeywords = extractCombinedKeywords(
      searchableJd,
      inventory.customSkills,
    );
    const jdKeywordSet = new Set(extractedKeywords);

    const matchedSkills: string[] = [];
    const missingSkills: string[] = [];
    let weightedMatchSum = 0;

    for (const keyword of extractedKeywords) {
      const weight = inventory.weights.get(keyword);
      if (weight !== undefined && weight > 0) {
        matchedSkills.push(keyword);
        weightedMatchSum += weight;
      } else {
        missingSkills.push(keyword);
      }
    }

    const matchScore =
      extractedKeywords.length === 0
        ? 0
        : Math.min(
            100,
            Math.max(
              0,
              Math.round((weightedMatchSum / extractedKeywords.length) * 100),
            ),
          );

    const scoredBullets: Array<{
      experienceId: string;
      bulletIndex: number;
      score: number;
      matchedKeywords: string[];
      orderIndex: number;
    }> = [];

    let orderCounter = 0;
    for (const exp of input.profile.experiences) {
      const expOverlapCount = new Set(
        exp.skillsUsed
          .map(normalizeSkillName)
          .filter((skill) => jdKeywordSet.has(skill)),
      ).size;
      const baseBonus = entryTypeWeight(exp.entryType) + expOverlapCount * 2;

      for (let bulletIndex = 0; bulletIndex < exp.bullets.length; bulletIndex++) {
        const bulletText = exp.bullets[bulletIndex] ?? "";
        const bulletKeywords = extractCombinedKeywords(
          bulletText,
          inventory.customSkills,
        ).filter((kw) => jdKeywordSet.has(kw));

        if (bulletKeywords.length === 0) {
          orderCounter += 1;
          continue;
        }

        const score = bulletKeywords.length * 20 + baseBonus;
        scoredBullets.push({
          experienceId: exp.id,
          bulletIndex,
          score,
          matchedKeywords: bulletKeywords,
          orderIndex: orderCounter,
        });
        orderCounter += 1;
      }
    }

    scoredBullets.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.matchedKeywords.length !== a.matchedKeywords.length) {
        return b.matchedKeywords.length - a.matchedKeywords.length;
      }
      return a.orderIndex - b.orderIndex;
    });

    const recommendedBullets = scoredBullets
      .slice(0, MAX_RECOMMENDED_BULLETS)
      .map(({ experienceId, bulletIndex, score, matchedKeywords }) => ({
        experienceId,
        bulletIndex,
        score,
        matchedKeywords,
      }));

    return {
      matchScore,
      extractedKeywords,
      matchedSkills,
      missingSkills,
      recommendedBullets,
    };
  }

  async generateDrafts(
    input: TailoringInput,
    fit: FitAnalysisResult,
  ): Promise<DraftsResult> {
    const snippets = resolveBulletSnippets(input, fit);
    const headline = input.profile.headline?.trim() || "Software Engineer";
    const summarySkills = fit.matchedSkills.slice(0, MAX_SUMMARY_SKILLS);
    const letterSkills = fit.matchedSkills.slice(0, MAX_LETTER_SKILLS);
    const leadBio = extractLeadSentence(input.profile.summary);

    const summarySentences: string[] = [];
    if (summarySkills.length > 0) {
      summarySentences.push(
        `${headline} targeting the ${input.roleTitle} role at ${input.companyName}, bringing hands-on expertise in ${formatList(summarySkills)}.`,
      );
    } else {
      summarySentences.push(
        `${headline} applying for the ${input.roleTitle} position at ${input.companyName}.`,
      );
    }

    if (snippets.length > 0) {
      const top = snippets[0];
      const orgPart = top.organization ? ` at ${top.organization}` : "";
      summarySentences.push(
        `Most recently as ${top.experienceTitle}${orgPart}, directly delivered work leveraging ${formatList(top.matchedKeywords)}.`,
      );
    }

    if (leadBio) {
      summarySentences.push(leadBio);
    }

    const tailoredSummary = summarySentences.join(" ");

    const letterParagraphs: string[] = [];
    letterParagraphs.push(`Dear ${input.companyName} Hiring Team,`);

    if (letterSkills.length > 0) {
      letterParagraphs.push(
        `I am writing to express my interest in the ${input.roleTitle} role at ${input.companyName}. With a background as a ${headline} and practical depth across ${formatList(letterSkills)}, I am excited about the opportunity to contribute to your engineering team.`,
      );
    } else {
      letterParagraphs.push(
        `I am writing to express my interest in the ${input.roleTitle} role at ${input.companyName}. Based on my background as a ${headline}, I welcome the opportunity to bring thoughtful execution and engineering ownership to your team.`,
      );
    }

    const topBullets = snippets.slice(0, MAX_LETTER_BULLETS);
    if (topBullets.length > 0) {
      const bulletLines = topBullets.map((item) => {
        const context = item.organization
          ? `${item.experienceTitle}, ${item.organization}`
          : item.experienceTitle;
        return `- (${context}) ${item.bullet}`;
      });
      letterParagraphs.push(
        `Highlights from my background most relevant to this position include:\n${bulletLines.join("\n")}`,
      );
    } else if (leadBio) {
      letterParagraphs.push(leadBio);
    }

    letterParagraphs.push(
      `Thank you for considering my application for the ${input.roleTitle} opening at ${input.companyName}. I would welcome the chance to discuss how my experience aligns with your team's priorities.`,
    );
    letterParagraphs.push("Sincerely,\nCandidate");

    return {
      tailoredSummary,
      coverLetterDraft: letterParagraphs.join("\n\n"),
    };
  }
}
