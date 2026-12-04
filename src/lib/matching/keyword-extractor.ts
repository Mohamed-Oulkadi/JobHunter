const DELIMITER_CHARS = String.raw`\s,;/()\[\]{}"'•·|:\-\u2018\u2019\u201C\u201D\u2013\u2014`;

const LEFT_BOUNDARY = `(?:^|(?<=[${DELIMITER_CHARS}]))`;
const RIGHT_BOUNDARY = `(?=$|[${DELIMITER_CHARS}!?]|\\.(?=$|[${DELIMITER_CHARS}!?]))`;

/**
 * Canonical skill dictionary mapping display names to lowercase matching aliases.
 */
export const TECH_DICTIONARY: Readonly<Record<string, readonly string[]>> = {
  PostgreSQL: ["postgresql", "postgres", "psql"],
  React: ["react", "react.js", "reactjs"],
  "Next.js": ["next.js", "nextjs"],
  "Node.js": ["node.js", "nodejs", "node"],
  TypeScript: ["typescript", "ts"],
  JavaScript: ["javascript", "js"],
  "Spring Boot": ["spring boot", "springboot", "spring"],
  Kubernetes: ["kubernetes", "k8s"],
  "C++": ["c++", "cpp"],
  "C#": ["c#", "csharp"],
  ".NET": [".net", "dotnet", "asp.net", "asp .net"],
  Python: ["python", "py"],
  Java: ["java"],
  Go: ["golang", "go"],
  Rust: ["rust"],
  SQL: ["sql"],
  Redis: ["redis"],
  MongoDB: ["mongodb", "mongo"],
  Docker: ["docker", "dockerfile"],
  AWS: ["aws", "amazon web services"],
  GCP: ["gcp", "google cloud", "google cloud platform"],
  Azure: ["azure", "microsoft azure"],
  Terraform: ["terraform"],
  Linux: ["linux"],
  GraphQL: ["graphql"],
  "REST API": ["rest api", "restful api", "rest apis", "restful", "rest"],
  "CI/CD": ["ci/cd", "ci cd", "cicd"],
  Microservices: ["microservices", "microservice"],
  Kafka: ["kafka", "apache kafka"],
  "Tailwind CSS": ["tailwind css", "tailwindcss", "tailwind"],
  "Drizzle ORM": ["drizzle orm", "drizzle"],
  Prisma: ["prisma"],
  Git: ["git"],
  Vitest: ["vitest"],
  Playwright: ["playwright"],
  Agile: ["agile", "scrum"],
};

const ALIAS_TO_CANONICAL = new Map<string, string>();
const CANONICAL_LOWER_TO_NAME = new Map<string, string>();

for (const [canonical, aliases] of Object.entries(TECH_DICTIONARY)) {
  CANONICAL_LOWER_TO_NAME.set(canonical.toLowerCase(), canonical);
  ALIAS_TO_CANONICAL.set(canonical.toLowerCase(), canonical);
  for (const alias of aliases) {
    ALIAS_TO_CANONICAL.set(alias.toLowerCase(), canonical);
  }
}

/**
 * Escapes all RegExp metacharacters in a literal token.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds a single boundary-safe longest-first regex for the given patterns.
 * Returns null if no non-empty patterns are provided.
 */
export function buildBoundaryKeywordRegex(patterns: readonly string[]): RegExp | null {
  const uniqueSorted = Array.from(
    new Set(patterns.map((p) => p.trim()).filter((p) => p.length > 0)),
  ).sort((a, b) => b.length - a.length || a.localeCompare(b));

  if (uniqueSorted.length === 0) {
    return null;
  }

  const alternation = uniqueSorted.map(escapeRegExp).join("|");
  return new RegExp(`${LEFT_BOUNDARY}(${alternation})${RIGHT_BOUNDARY}`, "gi");
}

/**
 * Guards short homograph aliases in prose so normal English words like
 * "go" or "rest" do not produce false-positive matches unless capitalized.
 */
export function shouldAcceptMatchedAlias(
  matchedSurface: string,
  canonicalTerm: string,
): boolean {
  const lower = matchedSurface.toLowerCase();
  if (canonicalTerm === "Go" && lower === "go") {
    return matchedSurface === "Go" || matchedSurface === "GO";
  }
  if (canonicalTerm === "REST API" && lower === "rest") {
    return matchedSurface === "REST";
  }
  return true;
}

const ALL_DICTIONARY_ALIASES = Array.from(ALIAS_TO_CANONICAL.keys());
const EXTRACTION_REGEX = buildBoundaryKeywordRegex(ALL_DICTIONARY_ALIASES);

/**
 * Normalizes a skill label or alias to its canonical dictionary name when known.
 */
export function normalizeSkillName(raw: string): string {
  const collapsed = raw.trim().replace(/\s+/g, " ");
  if (!collapsed) {
    return "";
  }

  const lower = collapsed.toLowerCase();
  return ALIAS_TO_CANONICAL.get(lower) ?? CANONICAL_LOWER_TO_NAME.get(lower) ?? collapsed;
}

/**
 * Returns the lowercase aliases registered for a skill if present in the canonical dictionary,
 * or empty array for custom skills.
 */
export function getAliasesForCanonicalSkill(skill: string): string[] {
  const canonical = normalizeSkillName(skill);
  const aliases = TECH_DICTIONARY[canonical];
  if (!aliases) {
    return [];
  }
  return Array.from(new Set([canonical.toLowerCase(), ...aliases]));
}

/**
 * Extracts deduplicated canonical keywords from free-form job descriptions or experience bullets
 * using custom boundary lookarounds safe for C++, C#, .NET, and Node.js.
 */
export function extractCanonicalKeywords(text: string): string[] {
  if (!text || !EXTRACTION_REGEX) {
    return [];
  }

  EXTRACTION_REGEX.lastIndex = 0;
  const seen = new Set<string>();
  const results: string[] = [];

  for (const match of text.matchAll(EXTRACTION_REGEX)) {
    const surface = match[1];
    if (!surface) continue;

    const canonical = ALIAS_TO_CANONICAL.get(surface.toLowerCase());
    if (!canonical) continue;

    if (!shouldAcceptMatchedAlias(surface, canonical)) {
      continue;
    }

    if (!seen.has(canonical)) {
      seen.add(canonical);
      results.push(canonical);
    }
  }

  return results;
}
