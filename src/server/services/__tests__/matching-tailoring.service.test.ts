import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  addSkills,
  analyzeApplicationFit,
  createApplication,
  createExperience,
  generateApplicationDrafts,
  getApplicationById,
  getFullProfile,
  getTailoringForApplication,
  listApplications,
  promoteMissingSkillToProfile,
  saveTailoringDrafts,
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

  it("persists fit analysis and drafts in DB, preserves edits on re-analysis, and enforces empty-JD validation", async () => {
    const owner = await createTestUser("tailor-persist");
    const otherUser = await createTestUser("tailor-stranger");

    await addSkills(owner, {
      names: ["PostgreSQL"],
      category: "DATABASE",
      proficiency: "CORE",
    });

    const emptyJdApp = await createApplication(owner, {
      companyName: "Blank JD Co",
      roleTitle: "Backend Engineer",
      status: "SAVED",
      workMode: "REMOTE",
      jobDescriptionSnapshot: "   ",
    });

    expect(await getTailoringForApplication(owner, emptyJdApp.id)).toBeNull();
    await expect(analyzeApplicationFit(owner, emptyJdApp.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      generateApplicationDrafts(owner, emptyJdApp.id),
    ).rejects.toBeInstanceOf(ValidationError);

    const app = await createApplication(owner, {
      companyName: "Atlas Systems",
      roleTitle: "Platform Engineer",
      status: "SAVED",
      workMode: "HYBRID",
      jobDescriptionSnapshot: "Requires PostgreSQL and Kubernetes.",
    });

    expect(await getTailoringForApplication(owner, app.id)).toBeNull();

    const initialAnalysis = await analyzeApplicationFit(owner, app.id);
    expect(initialAnalysis.fit.matchScore).toBe(50);
    expect(initialAnalysis.analyzedAt).toBeInstanceOf(Date);
    expect(initialAnalysis.drafts).toBeNull();

    const edited = await saveTailoringDrafts(owner, {
      applicationId: app.id,
      tailoredSummary: "Custom hand-edited summary for Atlas Systems.",
      coverLetterDraft: "Custom cover letter paragraph for Atlas Systems.",
    });
    expect(edited.drafts).toEqual({
      tailoredSummary: "Custom hand-edited summary for Atlas Systems.",
      coverLetterDraft: "Custom cover letter paragraph for Atlas Systems.",
    });

    // Promoting a missing skill re-computes match score while keeping custom saved drafts intact.
    const promoted = await promoteMissingSkillToProfile(owner, {
      applicationId: app.id,
      skillName: "k8s",
      category: "DEVOPS_CLOUD",
      proficiency: "CORE",
    });
    expect(promoted.fit.matchScore).toBe(100);
    expect(promoted.fit.matchedSkills).toEqual(["PostgreSQL", "Kubernetes"]);
    expect(promoted.fit.missingSkills).toEqual([]);
    expect(promoted.drafts).toEqual({
      tailoredSummary: "Custom hand-edited summary for Atlas Systems.",
      coverLetterDraft: "Custom cover letter paragraph for Atlas Systems.",
    });

    const profile = await getFullProfile(owner);
    expect(profile.skills.map((s) => s.name)).toContain("Kubernetes");

    const reloaded = await getTailoringForApplication(owner, app.id);
    expect(reloaded?.fit.matchScore).toBe(100);
    expect(reloaded?.drafts?.tailoredSummary).toBe(
      "Custom hand-edited summary for Atlas Systems.",
    );

    const detail = await getApplicationById(owner, app.id);
    expect(detail?.matchScore).toBe(100);

    await expect(
      saveTailoringDrafts(otherUser, {
        applicationId: app.id,
        tailoredSummary: "Tampered",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      promoteMissingSkillToProfile(otherUser, {
        applicationId: app.id,
        skillName: "Docker",
        category: "DEVOPS_CLOUD",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("projects matchScore via listApplications left join and sorts nulls last", async () => {
    const userId = await createTestUser("tailor-sort");

    await addSkills(userId, {
      names: ["PostgreSQL", "React"],
      category: "OTHER",
      proficiency: "CORE",
    });

    const highMatch = await createApplication(userId, {
      companyName: "High Match",
      roleTitle: "Engineer",
      status: "SAVED",
      workMode: "REMOTE",
      jobDescriptionSnapshot: "PostgreSQL and React required.",
    });
    const lowMatch = await createApplication(userId, {
      companyName: "Low Match",
      roleTitle: "Engineer",
      status: "SAVED",
      workMode: "REMOTE",
      jobDescriptionSnapshot: "PostgreSQL, Python, Rust, and Terraform.",
    });
    const unanalyzed = await createApplication(userId, {
      companyName: "Unanalyzed Co",
      roleTitle: "Engineer",
      status: "SAVED",
      workMode: "REMOTE",
    });

    await analyzeApplicationFit(userId, highMatch.id);
    await analyzeApplicationFit(userId, lowMatch.id);

    const descRows = await listApplications(userId, {
      sortBy: "matchScore",
      sortOrder: "desc",
    });
    expect(descRows.map((r) => [r.id, r.matchScore])).toEqual([
      [highMatch.id, 100],
      [lowMatch.id, 25],
      [unanalyzed.id, null],
    ]);

    const ascRows = await listApplications(userId, {
      sortBy: "matchScore",
      sortOrder: "asc",
    });
    expect(ascRows.map((r) => [r.id, r.matchScore])).toEqual([
      [lowMatch.id, 25],
      [highMatch.id, 100],
      [unanalyzed.id, null],
    ]);
  });
});
