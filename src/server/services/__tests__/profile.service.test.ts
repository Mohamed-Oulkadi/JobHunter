import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  addSkills,
  createExperience,
  deleteExperience,
  deleteSkill,
  getFullProfile,
  reorderExperiences,
  updateExperience,
  updateSkill,
  upsertProfileHeader,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("Master Career Profile Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("upserts profile header per user and preserves omitted fields on partial updates", async () => {
    const userId = await createTestUser("profile-header");

    const initial = await upsertProfileHeader(userId, {
      headline: "Senior Full-Stack Engineer",
      summary: "Builds reliable PostgreSQL and TypeScript web applications.",
      targetRoles: ["Senior Software Engineer", "senior software engineer", "Backend Engineer"],
      location: "Remote",
      githubUrl: "https://github.com/demo-candidate",
    });

    expect(initial.headline).toBe("Senior Full-Stack Engineer");
    expect(initial.targetRoles).toEqual([
      "Senior Software Engineer",
      "Backend Engineer",
    ]);

    const updated = await upsertProfileHeader(userId, {
      location: "San Francisco, CA",
    });

    expect(updated.id).toBe(initial.id);
    expect(updated.headline).toBe("Senior Full-Stack Engineer");
    expect(updated.location).toBe("San Francisco, CA");
    expect(updated.githubUrl).toBe("https://github.com/demo-candidate");
  });

  it("enforces strict tenant isolation across profile reads and mutations", async () => {
    const userA = await createTestUser("profile-owner-a");
    const userB = await createTestUser("profile-owner-b");

    await upsertProfileHeader(userA, { headline: "User A Engineer" });
    const expA = await createExperience(userA, {
      entryType: "WORK",
      title: "Staff Engineer",
      organization: "Acme",
      bullets: ["Scaled API throughput 3x"],
    });
    const { added } = await addSkills(userA, {
      skillsText: "PostgreSQL",
      category: "DATABASE",
      proficiency: "CORE",
    });

    const userBProfile = await getFullProfile(userB);
    expect(userBProfile.profile).toBeNull();
    expect(userBProfile.experiences).toEqual([]);
    expect(userBProfile.skills).toEqual([]);

    await expect(
      updateExperience(userB, expA.id, { title: "Hijacked" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteExperience(userB, expA.id)).rejects.toThrow(NotFoundError);
    await expect(
      reorderExperiences(userB, { orderedIds: [expA.id] }),
    ).rejects.toThrow(NotFoundError);
    await expect(
      updateSkill(userB, added[0].id, { proficiency: "FAMILIAR" }),
    ).rejects.toThrow(NotFoundError);
    await expect(deleteSkill(userB, added[0].id)).rejects.toThrow(NotFoundError);
  });

  it("deduplicates skills case-insensitively on bulk add and rejects duplicate renames", async () => {
    const userId = await createTestUser("profile-skills");

    const first = await addSkills(userId, {
      skillsText: "React, react, TypeScript\n  typeScript  , PostgreSQL",
      category: "FRONTEND",
      proficiency: "CORE",
    });

    expect(first.added.map((s) => s.name)).toEqual([
      "React",
      "TypeScript",
      "PostgreSQL",
    ]);
    expect(first.skipped).toEqual(["react", "typeScript"]);

    const second = await addSkills(userId, {
      skillsText: "REACT, Go, postgresql, Docker",
      category: "BACKEND",
      proficiency: "FAMILIAR",
    });

    expect(second.added.map((s) => s.name)).toEqual(["Go", "Docker"]);
    expect(second.skipped).toEqual(["REACT", "postgresql"]);

    const goSkill = second.added[0];
    await expect(
      updateSkill(userId, goSkill.id, { name: "typescript" }),
    ).rejects.toThrow(ValidationError);

    const renamed = await updateSkill(userId, goSkill.id, {
      name: "Golang",
      proficiency: "CORE",
    });
    expect(renamed.name).toBe("Golang");
    expect(renamed.proficiency).toBe("CORE");
  });

  it("maintains contiguous sortOrder on experience reorder and delete, and enforces date validity", async () => {
    const userId = await createTestUser("profile-exp");

    const first = await createExperience(userId, {
      entryType: "WORK",
      title: "Backend Engineer",
      organization: "One",
      startDate: "2022-01-01",
      endDate: "2024-01-01",
      isCurrent: false,
      bullets: ["Built event consumers"],
      skillsUsed: ["Go", "Kafka", "go"],
    });
    expect(first.skillsUsed).toEqual(["Go", "Kafka"]);

    const second = await createExperience(userId, {
      entryType: "PROJECT",
      title: "JobHunter AI",
      startDate: "2024-02-01",
      endDate: "2025-01-01",
      isCurrent: true,
    });
    expect(second.endDate).toBeNull();

    const third = await createExperience(userId, {
      entryType: "EDUCATION",
      title: "B.S. Computer Science",
    });

    await expect(
      createExperience(userId, {
        entryType: "WORK",
        title: "Invalid Dates",
        startDate: "2024-06-01",
        endDate: "2023-06-01",
        isCurrent: false,
      }),
    ).rejects.toThrow(ValidationError);

    const reordered = await reorderExperiences(userId, {
      orderedIds: [third.id, first.id, second.id],
    });
    expect(reordered.map((item) => item.id)).toEqual([
      third.id,
      first.id,
      second.id,
    ]);
    expect(reordered.map((item) => item.sortOrder)).toEqual([0, 1, 2]);

    await deleteExperience(userId, first.id);
    const full = await getFullProfile(userId);
    expect(full.experiences.map((item) => item.id)).toEqual([
      third.id,
      second.id,
    ]);
    expect(full.experiences.map((item) => item.sortOrder)).toEqual([0, 1]);
  });
});
