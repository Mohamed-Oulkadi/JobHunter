import { describe, expect, it } from "vitest";
import {
  TECH_DICTIONARY,
  extractCanonicalKeywords,
  normalizeSkillName,
} from "@/lib/matching/keyword-extractor";

describe("Canonical Keyword Extractor", () => {
  it("normalizes known aliases and punctuation variants into canonical names", () => {
    expect(normalizeSkillName("postgres")).toBe("PostgreSQL");
    expect(normalizeSkillName("  PSQL ")).toBe("PostgreSQL");
    expect(normalizeSkillName("react.js")).toBe("React");
    expect(normalizeSkillName("nextjs")).toBe("Next.js");
    expect(normalizeSkillName("NodeJS")).toBe("Node.js");
    expect(normalizeSkillName("ts")).toBe("TypeScript");
    expect(normalizeSkillName("JS")).toBe("JavaScript");
    expect(normalizeSkillName("spring")).toBe("Spring Boot");
    expect(normalizeSkillName("k8s")).toBe("Kubernetes");
    expect(normalizeSkillName("cpp")).toBe("C++");
    expect(normalizeSkillName("csharp")).toBe("C#");
    expect(normalizeSkillName("asp.net")).toBe(".NET");
    expect(normalizeSkillName("go")).toBe("Go");
    expect(normalizeSkillName("rest")).toBe("REST API");
    expect(normalizeSkillName("scrum")).toBe("Agile");
    expect(normalizeSkillName("  SvelteKit  ")).toBe("SvelteKit");
  });

  it("extracts punctuation-heavy technologies safely across boundary forms", () => {
    const jd = [
      "C++ and C# experience required.",
      "Built APIs with .NET, ASP.NET, and Node.js.",
      "Frontend uses React/Next.js (TypeScript-first, Tailwind CSS).",
      "Data & infra: (PostgreSQL, Redis), Docker/Kubernetes, CI/CD, and Kafka!",
    ].join(" ");

    const extracted = extractCanonicalKeywords(jd);

    expect(extracted).toEqual(
      expect.arrayContaining([
        "C++",
        "C#",
        ".NET",
        "Node.js",
        "React",
        "Next.js",
        "TypeScript",
        "Tailwind CSS",
        "PostgreSQL",
        "Redis",
        "Docker",
        "Kubernetes",
        "CI/CD",
        "Kafka",
      ]),
    );
  });

  it("handles start/end-of-string punctuation tokens and deduplicates canonical matches", () => {
    expect(extractCanonicalKeywords("C++")).toEqual(["C++"]);
    expect(extractCanonicalKeywords(".NET")).toEqual([".NET"]);
    expect(extractCanonicalKeywords("PostgreSQL, Postgres, and psql.")).toEqual([
      "PostgreSQL",
    ]);
    expect(extractCanonicalKeywords("Experience with Spring Boot and Spring.")).toEqual([
      "Spring Boot",
    ]);
  });

  it("avoids substring and common-prose false positives", () => {
    const noisyText = [
      "JavaScript developers build scalable MongoDB apps.",
      "Visit example.net or edit node.config before you go check the rest of the docs.",
      "Systems using Go, Rust, and REST APIs are welcome.",
    ].join(" ");

    const extracted = extractCanonicalKeywords(noisyText);

    expect(extracted).toEqual(["JavaScript", "MongoDB", "Go", "Rust", "REST API"]);
    expect(extracted).not.toContain("Java");
    expect(extracted).not.toContain(".NET");
    expect(extracted).not.toContain("Node.js");

    const proseOnly = "We go quickly with the rest of the team at example.net.";
    expect(extractCanonicalKeywords(proseOnly)).toEqual([]);
  });

  it("contains all baseline dictionary technologies", () => {
    for (const required of [
      "PostgreSQL",
      "React",
      "Next.js",
      "Node.js",
      "TypeScript",
      "JavaScript",
      "Spring Boot",
      "Kubernetes",
      "C++",
      "C#",
      ".NET",
      "Drizzle ORM",
      "Prisma",
      "Agile",
    ]) {
      expect(TECH_DICTIONARY[required]).toBeDefined();
    }
  });
});
