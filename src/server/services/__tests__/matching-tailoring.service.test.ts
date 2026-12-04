import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  addSkills,
  analyzeApplicationFit,
  createApplication,
  createExperience,
  generateApplicationDrafts,
  upsertProfileHeader,
} from "@/server/services";
import type { TailoringGenerator } from "@/server/tailoring";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("Matching & Tailoring Services", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("computes fit analysis and grounded drafts scoped to the authenticated owner", async () => {
    const userId = await createTestUser("tailor-owner");

    await upsertProfileHeader(userId, {
      headline: "Backend Engineer",
      summary: "Builds reliable PostgreSQL and Node.js backend systems.",
    });
    await addSkills(userId, {
      names: ["PostgreSQL"],
      category: "DATABASE",
      proficiency: "CORE",
    });
    await addSkills(userId, {
      names: ["Node.js"],
      category: "BACKEND",
      proficiency: "CORE",
    });
    await createExperience(userId, {
      entryType: "WORK",
      title: "Platform Engineer",
      organization: "Vanguard Data",
      bullets: [
        "Designed high-throughput PostgreSQL and Node.js ingestion workers.",
      ],
      skillsUsed: ["PostgreSQL", "Node.js"],
    });

    const app = await createApplication(userId, {
      companyName: "Helios Labs",
      roleTitle: "Senior Backend Engineer",
      status: "SAVED",
      workMode: "REMOTE",
      jobDescriptionSnapshot:
        "Required: PostgreSQL, Node.js, and Kubernetes experience.",
    });

    const fitReport = await analyzeApplicationFit(userId, app.id);
    expect(fitReport.providerName).toBe("deterministic-v1");
    expect(fitReport.hasJobDescription).toBe(true);
    expect(fitReport.hasProfileContent).toBe(true);
    expect(fitReport.fit.matchedSkills).toEqual(["PostgreSQL", "Node.js"]);
    expect(fitReport.fit.missingSkills).toEqual(["Kubernetes"]);
    expect(fitReport.fit.matchScore).toBe(67);
    expect(fitReport.recommendedBulletDetails).toHaveLength(1);
    expect(fitReport.recommendedBulletDetails[0]).toMatchObject({
      experienceTitle: "Platform Engineer",
      organization: "Vanguard Data",
      matchedKeywords: ["PostgreSQL", "Node.js"],
    });

    const draftPkg = await generateApplicationDrafts(userId, app.id);
    expect(draftPkg.drafts.tailoredSummary).toContain("Helios Labs");
    expect(draftPkg.drafts.coverLetterDraft).toContain("Platform Engineer");
    expect(draftPkg.drafts.coverLetterDraft).not.toContain("Kubernetes");
  });

  it("enforces strict userId tenant isolation and input validation", async () => {
    const owner = await createTestUser("tailor-a");
    const attacker = await createTestUser("tailor-b");

    const ownerApp = await createApplication(owner, {
      companyName: "Private Co",
      roleTitle: "Staff Engineer",
      status: "SAVED",
      workMode: "HYBRID",
      jobDescriptionSnapshot: "TypeScript and PostgreSQL",
    });

    await expect(
      analyzeApplicationFit(attacker, ownerApp.id),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      generateApplicationDrafts(attacker, ownerApp.id),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      analyzeApplicationFit(owner, "not-a-uuid"),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("supports swapping TailoringGenerator implementations via dependency injection", async () => {
    const userId = await createTestUser("tailor-mock");
    const app = await createApplication(userId, {
      companyName: "Orbit AI",
      roleTitle: "ML Systems Engineer",
      status: "SAVED",
      workMode: "REMOTE",
      jobDescriptionSnapshot: "Python and Rust systems.",
    });

    const mockGenerator: TailoringGenerator = {
      providerName: "mock-llm-v2",
      async analyzeFit() {
        return {
          matchScore: 95,
          extractedKeywords: ["Python", "Rust"],
          matchedSkills: ["Python"],
          missingSkills: ["Rust"],
          recommendedBullets: [],
        };
      },
      async generateDrafts() {
        return {
          tailoredSummary: "Mock tailored summary for Orbit AI.",
          coverLetterDraft: "Mock cover letter draft for Orbit AI.",
        };
      },
    };

    const draftPkg = await generateApplicationDrafts(userId, app.id, {
      generator: mockGenerator,
    });

    expect(draftPkg.providerName).toBe("mock-llm-v2");
    expect(draftPkg.fit.matchScore).toBe(95);
    expect(draftPkg.drafts.tailoredSummary).toBe(
      "Mock tailored summary for Orbit AI.",
    );
  });
});
