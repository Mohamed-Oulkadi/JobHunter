import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HighlightedText } from "@/components/matching/highlighted-text";
import { tokenizeWithHighlights } from "@/lib/matching/highlight";

describe("XSS-Safe Keyword Highlighter", () => {
  it("preserves exact string reconstruction invariants across multiline prose and punctuation", () => {
    const text =
      "Role: Backend Engineer\nStack: Node.js, Postgres, k8s, C++, and C#.\nContact us for info.";
    const segments = tokenizeWithHighlights(text, [
      "PostgreSQL",
      "Kubernetes",
      "Node.js",
      "C++",
      "C#",
    ]);

    expect(segments.map((segment) => segment.text).join("")).toBe(text);

    const matched = segments.filter((segment) => segment.matched);
    expect(matched.map((segment) => segment.text)).toEqual([
      "Node.js",
      "Postgres",
      "k8s",
      "C++",
      "C#",
    ]);
    expect(matched[1]?.canonicalTerm).toBe("PostgreSQL");
    expect(matched[2]?.canonicalTerm).toBe("Kubernetes");
  });

  it("matches longest phrase first and supports custom skill tokens", () => {
    const text = "Experience with Spring Boot, SvelteKit, and SvelteKitRouter.";
    const segments = tokenizeWithHighlights(text, ["Spring Boot", "SvelteKit"]);

    const matchedTexts = segments
      .filter((segment) => segment.matched)
      .map((segment) => segment.text);

    expect(matchedTexts).toEqual(["Spring Boot", "SvelteKit"]);
  });

  it("escapes untrusted HTML and script payloads safely without dangerouslySetInnerHTML", () => {
    const maliciousSnapshot =
      '<script>alert("xss")</script> <img src=x onerror=alert(1)> Required: TypeScript & PostgreSQL.';

    const html = renderToStaticMarkup(
      createElement(HighlightedText, {
        text: maliciousSnapshot,
        terms: ["TypeScript", "PostgreSQL"],
      }),
    );

    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
    expect(html).toContain("<mark");
    expect(html).toContain(">TypeScript</mark>");
    expect(html).toContain(">PostgreSQL</mark>");
  });
});
