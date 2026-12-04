import { describe, expect, it } from "vitest";
import {
  DeterministicTailoringGenerator,
  type TailoringInput,
} from "@/server/tailoring";

function createSampleInput(
  overrides: Partial<TailoringInput> = {},
): TailoringInput {
  return {
    companyName: "Northwind Systems",
    roleTitle: "Senior Full-Stack Engineer",
    jobDescription: [
      "We are hiring an engineer fluent in TypeScript, React, Next.js, PostgreSQL, and Kubernetes.",
      "Nice to have: Redis and Docker.",
    ].join("\n"),
    profile: {
      headline: "Full-Stack TypeScript Engineer",
      summary: "Design scalable web platforms with strict type safety and clean architecture.",
      skills: [
        { name: "TypeScript", proficiency: "CORE" },
        { name: "React", proficiency: "CORE" },
        { name: "Postgres", proficiency: "CORE" },
        { name: "Docker", proficiency: "FAMILIAR" },
      ],
      experiences: [
        {
          id: "exp-work-1",
          entryType: "WORK",
          title: "Senior Software Engineer",
          organization: "Acme Cloud",
          bullets: [
            "Built multi-tenant dashboards in Next.js, React, and TypeScript serving 40k daily users.",
            "Optimized slow PostgreSQL queries by 65% with composite indexes.",
            "Mentored two junior engineers during onboarding.",
          ],
          skillsUsed: ["TypeScript", "React", "Next.js", "PostgreSQL"],
        },
        {
          id: "exp-project-1",
          entryType: "PROJECT",
          title: "JobHunter CLI",
          organization: null,
          bullets: [
            "Containerized background queue workers with Docker and Redis.",
          ],
          skillsUsed: ["Docker", "Redis"],
        },
      ],
    },
    ...overrides,
  };
}

describe("DeterministicTailoringGenerator", () => {
  const generator = new DeterministicTailoringGenerator();

  it("produces deterministic match analysis and respects CORE vs FAMILIAR weights", async () => {
    const input = createSampleInput();

    const first = await generator.analyzeFit(input);
    const second = await generator.analyzeFit(input);

    expect(first).toEqual(second);
    expect(generator.providerName).toBe("deterministic-v1");
    expect(first.extractedKeywords).toEqual([
      "TypeScript",
      "React",
      "Next.js",
      "PostgreSQL",
      "Kubernetes",
      "Redis",
      "Docker",
    ]);
    // Matched via profile.skills + experiences[].skillsUsed: TypeScript (1), React (1),
    // Next.js (0.75), PostgreSQL (1), Redis (0.75), Docker (0.75); Kubernetes missing.
    expect(first.matchedSkills).toEqual([
      "TypeScript",
      "React",
      "Next.js",
      "PostgreSQL",
      "Redis",
      "Docker",
    ]);
    expect(first.missingSkills).toEqual(["Kubernetes"]);
    expect(first.matchScore).toBe(Math.round(((1 + 1 + 0.75 + 1 + 0.75 + 0.75) / 7) * 100));
  });

  it("ranks high-overlap WORK bullets first and omits non-matching bullets", async () => {
    const fit = await generator.analyzeFit(createSampleInput());

    expect(fit.recommendedBullets.length).toBe(3);
    expect(fit.recommendedBullets[0]).toMatchObject({
      experienceId: "exp-work-1",
      bulletIndex: 0,
      matchedKeywords: ["Next.js", "React", "TypeScript"],
    });
    expect(fit.recommendedBullets[0].score).toBeGreaterThan(
      fit.recommendedBullets[1].score,
    );
    expect(
      fit.recommendedBullets.some(
        (b) => b.experienceId === "exp-work-1" && b.bulletIndex === 2,
      ),
    ).toBe(false);
  });

  it("returns baseline 0 score cleanly when job description has no extracted keywords", async () => {
    const emptyJdInput = createSampleInput({
      roleTitle: "Engineering Manager",
      jobDescription: "Lead cross-functional product teams and own roadmaps.",
    });

    const fit = await generator.analyzeFit(emptyJdInput);
    expect(fit).toEqual({
      matchScore: 0,
      extractedKeywords: [],
      matchedSkills: [],
      missingSkills: [],
      recommendedBullets: [],
    });

    const drafts = await generator.generateDrafts(emptyJdInput, fit);
    expect(drafts.tailoredSummary).toContain("Engineering Manager");
    expect(drafts.tailoredSummary).toContain("Northwind Systems");
  });

  it("synthesizes grounded summary and cover letter drafts without claiming missing skills", async () => {
    const input = createSampleInput();
    const fit = await generator.analyzeFit(input);
    const drafts = await generator.generateDrafts(input, fit);

    expect(drafts.tailoredSummary).toContain("Full-Stack TypeScript Engineer");
    expect(drafts.tailoredSummary).toContain("Northwind Systems");
    expect(drafts.tailoredSummary).toContain("TypeScript");
    expect(drafts.tailoredSummary).not.toContain("Kubernetes");

    expect(drafts.coverLetterDraft).toContain("Dear Northwind Systems Hiring Team,");
    expect(drafts.coverLetterDraft).toContain("Senior Full-Stack Engineer");
    expect(drafts.coverLetterDraft).toContain("Acme Cloud");
    expect(drafts.coverLetterDraft).not.toContain("Kubernetes");
  });
});
