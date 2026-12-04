import {
  buildBoundaryKeywordRegex,
  getAliasesForCanonicalSkill,
  normalizeSkillName,
  shouldAcceptMatchedAlias,
} from "./keyword-extractor";

export interface HighlightSegment {
  text: string;
  matched: boolean;
  canonicalTerm?: string;
}

/**
 * Splits untrusted text into plain text segments and boundary-safe matched segments
 * for XSS-safe React rendering without HTML interpolation or dangerouslySetInnerHTML.
 */
export function tokenizeWithHighlights(
  text: string,
  terms: readonly string[],
): HighlightSegment[] {
  if (!text) {
    return [];
  }

  if (terms.length === 0) {
    return [{ text, matched: false }];
  }

  const patternToCanonical = new Map<string, string>();
  for (const rawTerm of terms) {
    const trimmed = rawTerm.trim();
    if (!trimmed) continue;

    const canonical = normalizeSkillName(trimmed);
    const aliases = getAliasesForCanonicalSkill(canonical);

    if (aliases.length > 0) {
      for (const alias of aliases) {
        const lower = alias.toLowerCase();
        if (!patternToCanonical.has(lower)) {
          patternToCanonical.set(lower, canonical);
        }
      }
    } else {
      const lower = trimmed.toLowerCase();
      if (!patternToCanonical.has(lower)) {
        patternToCanonical.set(lower, canonical);
      }
    }
  }

  const regex = buildBoundaryKeywordRegex(Array.from(patternToCanonical.keys()));
  if (!regex) {
    return [{ text, matched: false }];
  }

  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const match of text.matchAll(regex)) {
    const surface = match[1];
    const matchIndex = match.index;
    if (!surface || matchIndex === undefined) continue;

    const canonicalTerm = patternToCanonical.get(surface.toLowerCase());
    if (!canonicalTerm || !shouldAcceptMatchedAlias(surface, canonicalTerm)) {
      continue;
    }

    if (matchIndex > cursor) {
      appendPlainSegment(segments, text.slice(cursor, matchIndex));
    }

    segments.push({
      text: surface,
      matched: true,
      canonicalTerm,
    });
    cursor = matchIndex + surface.length;
  }

  if (cursor < text.length) {
    appendPlainSegment(segments, text.slice(cursor));
  }

  return segments.length > 0 ? segments : [{ text, matched: false }];
}

function appendPlainSegment(segments: HighlightSegment[], slice: string): void {
  if (!slice) return;
  const previous = segments[segments.length - 1];
  if (previous && !previous.matched) {
    previous.text += slice;
    return;
  }
  segments.push({ text: slice, matched: false });
}
