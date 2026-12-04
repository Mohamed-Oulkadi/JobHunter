import type { WorkMode } from "@/db/schema";
import type { WatcherSourceType } from "@/db/schema/watchers";
import { ValidationError } from "@/server/errors";
import {
  assertSafePublicUrl,
  decodeHtmlEntities,
  deriveCompanyFromHostname,
  extractAllJobPostingsFromHtml,
  extractJobDataFromHtml,
  htmlToReadableText,
  inferWorkModeFromText,
  normalizeJobUrl,
  PARSE_FETCH_TIMEOUT_MS,
  PARSE_MAX_HTML_BYTES,
  readResponseTextWithLimit,
  splitRoleAndCompanyTitle,
  type DnsLookupFn,
} from "./job-parser.service";

export const MAX_FEED_ITEMS_PER_POLL = 100;
export const MAX_PARSED_FEED_ITEMS = 2_000;
export const FEED_SNIPPET_MAX_CHARS = 4_000;

export interface ParsedFeedJobItem {
  externalGuid: string;
  title: string;
  companyName: string;
  location: string | null;
  workMode: WorkMode | null;
  jobUrl: string;
  rawSnippet: string | null;
}

export interface FeedFetchDeps {
  fetchFn?: typeof fetch;
  dnsLookup?: DnsLookupFn;
}

const NON_COMPANY_TITLE_SUFFIXES = new Set([
  "remote",
  "hybrid",
  "onsite",
  "on-site",
  "in-office",
  "in office",
  "full time",
  "full-time",
  "part time",
  "part-time",
  "contract",
  "internship",
  "worldwide",
  "anywhere",
]);

const GENERIC_CAREER_LINK_LABELS = new Set([
  "careers",
  "jobs",
  "open positions",
  "view all jobs",
  "all jobs",
  "see all jobs",
  "join us",
  "work with us",
  "learn more",
  "apply",
  "apply now",
  "read more",
  "back to jobs",
]);

const CAREER_URL_PATH_REGEX =
  /\/(?:jobs?|careers?|positions?|openings?|roles?|requisitions?)\/[^/?#]+/i;
const CAREER_URL_QUERY_REGEX = /(?:gh_jid|job_id|posting_id|lever-source|ashby_jid)=/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function truncateSnippet(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.length <= FEED_SNIPPET_MAX_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, FEED_SNIPPET_MAX_CHARS - 3).trimEnd()}...`;
}

function unwrapCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function cleanPlainText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const unwrapped = unwrapCdata(raw);
  const withoutTags = unwrapped.replace(/<[^>]+>/g, " ");
  const cleaned = decodeHtmlEntities(withoutTags)
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || null;
}

function cleanFeedSnippet(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let content = unwrapCdata(raw).trim();
  if (!content) return null;

  // Greenhouse and many RSS feeds double-encode HTML markup inside JSON/XML text.
  if (
    /&lt;\/?(?:p|div|ul|ol|li|br|h[1-6]|strong|em|b|i|span|a)\b/i.test(content)
  ) {
    content = decodeHtmlEntities(content);
  }

  return truncateSnippet(htmlToReadableText(content));
}

function resolveHttpUrl(rawUrl: string | null | undefined, baseUrl: string): string | null {
  if (!rawUrl) return null;
  const trimmed = decodeHtmlEntities(unwrapCdata(rawUrl)).trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("mailto:") ||
    lower.startsWith("javascript:") ||
    lower.startsWith("tel:") ||
    trimmed.startsWith("#")
  ) {
    return null;
  }

  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function canonicalExternalGuid(rawGuid: string | null | undefined, jobUrl: string): string {
  const cleaned = rawGuid ? decodeHtmlEntities(unwrapCdata(rawGuid)).trim() : "";
  if (cleaned) {
    if (/^https?:\/\//i.test(cleaned)) {
      try {
        return normalizeJobUrl(cleaned);
      } catch {
        return cleaned;
      }
    }
    return cleaned.slice(0, 500);
  }

  try {
    return normalizeJobUrl(jobUrl);
  } catch {
    return jobUrl;
  }
}

function normalizeWorkModeExplicit(
  rawValue: string | null | undefined,
  ...fallbackParts: Array<string | null | undefined>
): WorkMode | null {
  if (rawValue) {
    const lower = rawValue.trim().toLowerCase();
    if (lower === "remote" || lower === "telecommute") return "REMOTE";
    if (lower === "hybrid") return "HYBRID";
    if (lower === "onsite" || lower === "on-site" || lower === "in-office") {
      return "ONSITE";
    }
  }
  return inferWorkModeFromText(rawValue, ...fallbackParts);
}

function splitRoleAndCompanySafe(rawTitle: string): {
  title: string;
  companyName: string | null;
} {
  const split = splitRoleAndCompanyTitle(rawTitle);
  const candidateCompany = split.companyName?.trim() ?? null;
  if (
    candidateCompany &&
    !NON_COMPANY_TITLE_SUFFIXES.has(candidateCompany.toLowerCase()) &&
    candidateCompany.length >= 2 &&
    candidateCompany.length <= 120
  ) {
    return {
      title: split.roleTitle?.trim() || rawTitle.trim(),
      companyName: candidateCompany,
    };
  }
  return {
    title: rawTitle.trim(),
    companyName: null,
  };
}

function deriveCompanyFromAtsUrl(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase();
    const segments = url.pathname.split("/").filter(Boolean);

    // e.g. https://boards-api.greenhouse.io/v1/boards/stripe/jobs
    if (host.includes("greenhouse.io")) {
      const boardsIdx = segments.findIndex((s) => s.toLowerCase() === "boards");
      const slug =
        boardsIdx >= 0 && segments[boardsIdx + 1]
          ? segments[boardsIdx + 1]
          : segments[0];
      if (slug && slug !== "v1") {
        return formatSlugAsName(slug);
      }
    }

    // e.g. https://api.lever.co/v0/postings/stripe
    if (host.includes("lever.co")) {
      const postingsIdx = segments.findIndex((s) => s.toLowerCase() === "postings");
      const slug =
        postingsIdx >= 0 && segments[postingsIdx + 1]
          ? segments[postingsIdx + 1]
          : segments[0];
      if (slug && slug !== "v0") {
        return formatSlugAsName(slug);
      }
    }

    return null;
  } catch {
    return null;
  }
}

function formatSlugAsName(slug: string): string {
  return slug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function stripXmlDeclarationsAndDoctype(xml: string): string {
  return xml
    .replace(/<\?xml[\s\S]*?\?>/gi, " ")
    .replace(/<!DOCTYPE\b[^>\[]*(?:\[[\s\S]*?\])?\s*>/gi, " ")
    .replace(/<!ENTITY\b[^>]*>/gi, " ");
}

function extractXmlTagRaw(block: string, tagNames: readonly string[]): string | null {
  for (const tag of tagNames) {
    const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(
      `<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`,
      "i",
    );
    const match = regex.exec(block);
    if (match?.[1] !== undefined) {
      return match[1];
    }
  }
  return null;
}

function extractAtomLink(block: string, baseUrl: string): string | null {
  const linkTags = block.match(/<link\b[^>]*>/gi) ?? [];
  let fallbackHref: string | null = null;

  for (const tag of linkTags) {
    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch?.[1]) continue;

    const resolved = resolveHttpUrl(hrefMatch[1], baseUrl);
    if (!resolved) continue;

    const relMatch = /\brel=["']([^"']+)["']/i.exec(tag);
    const rel = relMatch?.[1]?.trim().toLowerCase() ?? "alternate";
    if (rel === "alternate") {
      return resolved;
    }
    if (rel !== "self" && !fallbackHref) {
      fallbackHref = resolved;
    }
  }

  return fallbackHref;
}

function extractXmlAuthorCompany(block: string): string | null {
  const rawAuthor = extractXmlTagRaw(block, [
    "job:company",
    "company",
    "dc:creator",
    "author",
  ]);
  if (!rawAuthor) return null;

  const nestedName = extractXmlTagRaw(rawAuthor, ["name"]);
  const cleaned = cleanPlainText(nestedName ?? rawAuthor);
  if (!cleaned) return null;

  // Handle RSS "<author>jobs@acme.com (Acme Corp)</author>" format
  const parenMatch = /^[^\s@]+@[^\s@]+\s*\(([^)]+)\)$/.exec(cleaned);
  if (parenMatch?.[1]) {
    return parenMatch[1].trim() || null;
  }

  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
    return null;
  }

  return cleaned;
}

/**
 * Safely parses RSS 2.0 (<item>) and Atom (<entry>) XML without DTD or XML external entity (XXE) expansion.
 */
export function parseRssOrAtomFeed(
  xmlText: string,
  feedUrl: string,
): ParsedFeedJobItem[] {
  const sanitizedXml = stripXmlDeclarationsAndDoctype(xmlText);
  const firstEntryMatch = /<(?:item|entry)\b/i.exec(sanitizedXml);
  const feedHeader = firstEntryMatch
    ? sanitizedXml.slice(0, firstEntryMatch.index)
    : sanitizedXml;

  const rawFeedTitle = cleanPlainText(extractXmlTagRaw(feedHeader, ["title"]));
  const cleanedFeedCompany = rawFeedTitle
    ? rawFeedTitle
        .replace(
          /\s*(?:\||-|—|–)?\s*(?:RSS|Atom|Job\s*Feed|Jobs?|Careers?|Hiring)\s*$/i,
          "",
        )
        .trim()
    : null;
  const fallbackHostCompany = deriveCompanyFromHostname(feedUrl);

  const entryBlocks: string[] = [];
  const blockRegex = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = blockRegex.exec(sanitizedXml)) !== null) {
    entryBlocks.push(blockMatch[2]);
    if (entryBlocks.length >= MAX_PARSED_FEED_ITEMS) {
      break;
    }
  }

  const results: ParsedFeedJobItem[] = [];
  const seenGuids = new Set<string>();

  for (const block of entryBlocks) {
    const rawTitle = cleanPlainText(extractXmlTagRaw(block, ["title"]));
    if (!rawTitle) continue;

    const rawLinkText = extractXmlTagRaw(block, ["link"]);
    const rawGuidText = extractXmlTagRaw(block, ["guid", "id"]);
    const linkCandidate =
      resolveHttpUrl(rawLinkText, feedUrl) ??
      extractAtomLink(block, feedUrl) ??
      resolveHttpUrl(rawGuidText, feedUrl);

    if (!linkCandidate) continue;

    const externalGuid = canonicalExternalGuid(rawGuidText, linkCandidate);
    if (seenGuids.has(externalGuid)) continue;
    seenGuids.add(externalGuid);

    const { title, companyName: titleCompany } = splitRoleAndCompanySafe(rawTitle);
    const explicitCompany = extractXmlAuthorCompany(block);
    const companyName =
      explicitCompany ??
      titleCompany ??
      (cleanedFeedCompany && cleanedFeedCompany.length > 1
        ? cleanedFeedCompany
        : null) ??
      fallbackHostCompany;

    const location = cleanPlainText(
      extractXmlTagRaw(block, ["job:location", "location", "g:location"]),
    );

    const rawBody = extractXmlTagRaw(block, [
      "content:encoded",
      "content",
      "description",
      "summary",
    ]);
    const rawSnippet = cleanFeedSnippet(rawBody);

    const explicitWorkMode = cleanPlainText(
      extractXmlTagRaw(block, ["job:work_mode", "work_mode"]),
    );
    const workMode = normalizeWorkModeExplicit(
      explicitWorkMode,
      rawTitle,
      location,
      rawSnippet?.slice(0, 600),
    );

    results.push({
      externalGuid,
      title: title.slice(0, 255),
      companyName: companyName.slice(0, 255),
      location: location ? location.slice(0, 200) : null,
      workMode,
      jobUrl: linkCandidate,
      rawSnippet,
    });
  }

  return results;
}

/**
 * Parses standard JSON Feed v1/v1.1 as well as public Greenhouse and Lever ATS JSON responses.
 */
export function parseJsonJobFeed(
  jsonText: string,
  feedUrl: string,
): ParsedFeedJobItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new ValidationError("Feed URL did not return valid JSON.");
  }

  const results: ParsedFeedJobItem[] = [];
  const seenGuids = new Set<string>();
  const atsCompany = deriveCompanyFromAtsUrl(feedUrl);
  const hostCompany = deriveCompanyFromHostname(feedUrl);

  // 1. Lever Postings Array: [{ id, text, hostedUrl, applyUrl, categories, workplaceType, ... }]
  if (Array.isArray(parsed)) {
    for (const rawItem of parsed.slice(0, MAX_PARSED_FEED_ITEMS)) {
      if (!isRecord(rawItem)) continue;

      const rawTitle =
        typeof rawItem.text === "string"
          ? rawItem.text.trim()
          : typeof rawItem.title === "string"
            ? rawItem.title.trim()
            : "";
      const jobUrl = resolveHttpUrl(
        typeof rawItem.hostedUrl === "string"
          ? rawItem.hostedUrl
          : typeof rawItem.applyUrl === "string"
            ? rawItem.applyUrl
            : typeof rawItem.url === "string"
              ? rawItem.url
              : null,
        feedUrl,
      );

      if (!rawTitle || !jobUrl) continue;

      const rawGuid =
        rawItem.id !== undefined && rawItem.id !== null ? String(rawItem.id) : null;
      const externalGuid = canonicalExternalGuid(rawGuid, jobUrl);
      if (seenGuids.has(externalGuid)) continue;
      seenGuids.add(externalGuid);

      const categories = isRecord(rawItem.categories) ? rawItem.categories : null;
      const location =
        typeof categories?.location === "string" && categories.location.trim()
          ? categories.location.trim()
          : typeof rawItem.location === "string" && rawItem.location.trim()
            ? rawItem.location.trim()
            : null;

      const rawSnippet =
        truncateSnippet(
          typeof rawItem.descriptionPlain === "string" &&
            rawItem.descriptionPlain.trim()
            ? rawItem.descriptionPlain
            : cleanFeedSnippet(
                typeof rawItem.description === "string"
                  ? rawItem.description
                  : null,
              ),
        ) ?? null;

      const workplaceType =
        typeof rawItem.workplaceType === "string" ? rawItem.workplaceType : null;
      const workMode = normalizeWorkModeExplicit(
        workplaceType,
        rawTitle,
        location,
        rawSnippet?.slice(0, 600),
      );

      const companyName =
        (typeof rawItem.company === "string" && rawItem.company.trim()) ||
        atsCompany ||
        hostCompany;

      results.push({
        externalGuid,
        title: decodeHtmlEntities(rawTitle).slice(0, 255),
        companyName: decodeHtmlEntities(companyName).slice(0, 255),
        location: location ? decodeHtmlEntities(location).slice(0, 200) : null,
        workMode,
        jobUrl,
        rawSnippet,
      });
    }
    return results;
  }

  if (!isRecord(parsed)) {
    throw new ValidationError(
      "Unsupported JSON feed structure. Expected JSON Feed, Greenhouse jobs, or Lever postings.",
    );
  }

  // 2. Greenhouse Boards API: { jobs: [{ id, title, absolute_url, location: { name }, content }] }
  if (Array.isArray(parsed.jobs)) {
    for (const rawJob of parsed.jobs.slice(0, MAX_PARSED_FEED_ITEMS)) {
      if (!isRecord(rawJob)) continue;

      const rawTitle =
        typeof rawJob.title === "string" ? decodeHtmlEntities(rawJob.title).trim() : "";
      const jobUrl = resolveHttpUrl(
        typeof rawJob.absolute_url === "string"
          ? rawJob.absolute_url
          : typeof rawJob.url === "string"
            ? rawJob.url
            : null,
        feedUrl,
      );

      if (!rawTitle || !jobUrl) continue;

      const rawGuid =
        rawJob.id !== undefined && rawJob.id !== null ? String(rawJob.id) : null;
      const externalGuid = canonicalExternalGuid(rawGuid, jobUrl);
      if (seenGuids.has(externalGuid)) continue;
      seenGuids.add(externalGuid);

      const locationObj = isRecord(rawJob.location) ? rawJob.location : null;
      const location =
        typeof locationObj?.name === "string" && locationObj.name.trim()
          ? decodeHtmlEntities(locationObj.name).trim()
          : typeof rawJob.location === "string" && rawJob.location.trim()
            ? decodeHtmlEntities(rawJob.location).trim()
            : null;

      const rawSnippet = cleanFeedSnippet(
        typeof rawJob.content === "string" ? rawJob.content : null,
      );
      const companyName =
        (typeof rawJob.company_name === "string" && rawJob.company_name.trim()) ||
        atsCompany ||
        deriveCompanyFromHostname(jobUrl) ||
        hostCompany;

      const workMode = normalizeWorkModeExplicit(
        null,
        rawTitle,
        location,
        rawSnippet?.slice(0, 600),
      );

      results.push({
        externalGuid,
        title: rawTitle.slice(0, 255),
        companyName: decodeHtmlEntities(companyName).slice(0, 255),
        location: location ? location.slice(0, 200) : null,
        workMode,
        jobUrl,
        rawSnippet,
      });
    }
    return results;
  }

  // 3. Standard JSON Feed v1 / v1.1: { title, home_page_url, items: [...] }
  if (Array.isArray(parsed.items)) {
    const feedTitle =
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim()
        : null;
    const homeUrl =
      typeof parsed.home_page_url === "string" ? parsed.home_page_url : feedUrl;
    const feedCompany =
      atsCompany ??
      (feedTitle
        ? feedTitle
            .replace(/\s*(?:\||-|—|–)?\s*(?:Jobs?|Careers?|Feed)\s*$/i, "")
            .trim()
        : null) ??
      deriveCompanyFromHostname(homeUrl);

    for (const rawItem of parsed.items.slice(0, MAX_PARSED_FEED_ITEMS)) {
      if (!isRecord(rawItem)) continue;

      const rawTitle =
        typeof rawItem.title === "string" ? decodeHtmlEntities(rawItem.title).trim() : "";
      const jobUrl = resolveHttpUrl(
        typeof rawItem.external_url === "string"
          ? rawItem.external_url
          : typeof rawItem.url === "string"
            ? rawItem.url
            : null,
        feedUrl,
      );

      if (!rawTitle || !jobUrl) continue;

      const rawGuid =
        rawItem.id !== undefined && rawItem.id !== null ? String(rawItem.id) : null;
      const externalGuid = canonicalExternalGuid(rawGuid, jobUrl);
      if (seenGuids.has(externalGuid)) continue;
      seenGuids.add(externalGuid);

      const { title, companyName: titleCompany } = splitRoleAndCompanySafe(rawTitle);

      let authorCompany: string | null = null;
      if (Array.isArray(rawItem.authors) && rawItem.authors.length > 0) {
        const firstAuthor = rawItem.authors[0];
        if (isRecord(firstAuthor) && typeof firstAuthor.name === "string") {
          authorCompany = firstAuthor.name.trim() || null;
        }
      } else if (
        isRecord(rawItem.author) &&
        typeof rawItem.author.name === "string"
      ) {
        authorCompany = rawItem.author.name.trim() || null;
      }

      const rawSnippet =
        truncateSnippet(
          typeof rawItem.content_text === "string" && rawItem.content_text.trim()
            ? rawItem.content_text
            : cleanFeedSnippet(
                typeof rawItem.content_html === "string"
                  ? rawItem.content_html
                  : typeof rawItem.summary === "string"
                    ? rawItem.summary
                    : null,
              ),
        ) ?? null;

      const workMode = normalizeWorkModeExplicit(
        null,
        rawTitle,
        rawSnippet?.slice(0, 600),
      );

      const companyName = authorCompany ?? titleCompany ?? feedCompany;

      results.push({
        externalGuid,
        title: title.slice(0, 255),
        companyName: decodeHtmlEntities(companyName).slice(0, 255),
        location: null,
        workMode,
        jobUrl,
        rawSnippet,
      });
    }
    return results;
  }

  throw new ValidationError(
    "Unsupported JSON feed format. Expected items[], Greenhouse jobs[], or Lever postings[].",
  );
}

/**
 * Extracts job listings from an HTML career page using JobPosting JSON-LD items
 * and matching career/job anchor links.
 */
export function parseCareerPageHtml(
  html: string,
  pageUrl: string,
): ParsedFeedJobItem[] {
  const results: ParsedFeedJobItem[] = [];
  const seenNormalizedUrls = new Set<string>();
  const defaultCompany =
    deriveCompanyFromAtsUrl(pageUrl) ?? deriveCompanyFromHostname(pageUrl);

  // 1. Structured JSON-LD JobPosting blocks (supports single posting, arrays, or @graph listings)
  const jsonLdPostings = extractAllJobPostingsFromHtml(html, pageUrl);
  for (const posting of jsonLdPostings) {
    if (!posting.roleTitle) continue;
    const jobUrl = resolveHttpUrl(posting.sourceUrl, pageUrl) ?? pageUrl;
    const guid = canonicalExternalGuid(null, jobUrl);
    if (seenNormalizedUrls.has(guid)) continue;
    seenNormalizedUrls.add(guid);

    results.push({
      externalGuid: guid,
      title: posting.roleTitle.slice(0, 255),
      companyName: (posting.companyName ?? defaultCompany).slice(0, 255),
      location: posting.location ? posting.location.slice(0, 200) : null,
      workMode: posting.workMode,
      jobUrl,
      rawSnippet: truncateSnippet(posting.description),
    });

    if (results.length >= MAX_PARSED_FEED_ITEMS) {
      return results;
    }
  }

  // 2. Fallback scan of anchor links targeting specific job/position/career paths
  const anchorRegex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = anchorRegex.exec(html)) !== null) {
    const attrs = anchorMatch[1];
    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(attrs);
    if (!hrefMatch?.[1]) continue;

    const resolvedUrl = resolveHttpUrl(hrefMatch[1], pageUrl);
    if (!resolvedUrl) continue;

    let parsedLink: URL;
    try {
      parsedLink = new URL(resolvedUrl);
    } catch {
      continue;
    }

    const matchesCareerPattern =
      CAREER_URL_PATH_REGEX.test(parsedLink.pathname) ||
      CAREER_URL_QUERY_REGEX.test(parsedLink.search);
    if (!matchesCareerPattern) {
      continue;
    }

    const guid = canonicalExternalGuid(null, resolvedUrl);
    if (seenNormalizedUrls.has(guid)) continue;

    const rawAnchorText = cleanPlainText(anchorMatch[2]);
    if (
      !rawAnchorText ||
      rawAnchorText.length < 3 ||
      GENERIC_CAREER_LINK_LABELS.has(rawAnchorText.toLowerCase())
    ) {
      continue;
    }

    seenNormalizedUrls.add(guid);
    const { title, companyName: titleCompany } =
      splitRoleAndCompanySafe(rawAnchorText);

    results.push({
      externalGuid: guid,
      title: title.slice(0, 255),
      companyName: (titleCompany ?? defaultCompany).slice(0, 255),
      location: null,
      workMode: inferWorkModeFromText(rawAnchorText),
      jobUrl: resolvedUrl,
      rawSnippet: null,
    });

    if (results.length >= MAX_PARSED_FEED_ITEMS) {
      return results;
    }
  }

  // 3. Single-posting fallback via extractJobDataFromHtml if page represents an individual role
  if (results.length === 0) {
    const single = extractJobDataFromHtml(html, pageUrl);
    if (single.roleTitle && single.extractionSource !== "minimal") {
      const guid = canonicalExternalGuid(null, pageUrl);
      results.push({
        externalGuid: guid,
        title: single.roleTitle.slice(0, 255),
        companyName: (single.companyName ?? defaultCompany).slice(0, 255),
        location: single.location ? single.location.slice(0, 200) : null,
        workMode: single.workMode,
        jobUrl: pageUrl,
        rawSnippet: truncateSnippet(single.description),
      });
    }
  }

  return results;
}

/**
 * Case-insensitive keyword filtering for watcher include/exclude rules.
 * Rejects if any exclude keyword matches the title; requires at least one
 * include keyword match in title or snippet when includeKeywords is non-empty.
 */
export function matchesWatcherFilters(
  item: Pick<ParsedFeedJobItem, "title" | "rawSnippet">,
  includeKeywords: readonly string[],
  excludeKeywords: readonly string[],
): boolean {
  const titleLower = item.title.toLowerCase();
  const searchableLower = `${item.title}\n${item.rawSnippet ?? ""}`.toLowerCase();

  for (const rawExclude of excludeKeywords) {
    const kw = rawExclude.trim().toLowerCase();
    if (kw && titleLower.includes(kw)) {
      return false;
    }
  }

  const cleanedIncludes = includeKeywords
    .map((kw) => kw.trim().toLowerCase())
    .filter(Boolean);

  if (cleanedIncludes.length === 0) {
    return true;
  }

  return cleanedIncludes.some((kw) => searchableLower.includes(kw));
}

function acceptHeaderForSourceType(sourceType: WatcherSourceType): string {
  switch (sourceType) {
    case "RSS_ATOM":
      return "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8";
    case "JSON_FEED":
      return "application/feed+json, application/json;q=0.9, */*;q=0.8";
    case "CAREER_PAGE_HTML":
      return "text/html, application/xhtml+xml;q=0.9, */*;q=0.8";
  }
}

/**
 * Fetches a feed URL with strict DNS/IP SSRF protection, redirect blocking ("error"),
 * 8-second timeout, and a 2MB response cap.
 */
export async function fetchFeedPayloadSafely(
  feedUrl: string,
  sourceType: WatcherSourceType,
  deps: FeedFetchDeps = {},
): Promise<string> {
  const { url } = await assertSafePublicUrl(feedUrl, deps.dnsLookup);
  const fetchFn = deps.fetchFn ?? fetch;

  let response: Response;
  try {
    response = await fetchFn(url.toString(), {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(PARSE_FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "JobHunter-Watcher/1.0 (+https://localhost)",
        Accept: acceptHeaderForSourceType(sourceType),
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      throw error;
    }
    throw new ValidationError(
      "Unable to fetch watcher feed URL (network error, redirect rejected, or timeout).",
    );
  }

  if (!response.ok) {
    void response.body?.cancel();
    throw new ValidationError(
      `Watcher feed endpoint returned HTTP ${response.status}.`,
    );
  }

  return readResponseTextWithLimit(response, PARSE_MAX_HTML_BYTES);
}

/**
 * Fetches and parses a feed/career page into normalized job items according to sourceType.
 */
export async function fetchAndParseFeed(
  sourceType: WatcherSourceType,
  feedUrl: string,
  deps: FeedFetchDeps = {},
): Promise<ParsedFeedJobItem[]> {
  const payload = await fetchFeedPayloadSafely(feedUrl, sourceType, deps);

  switch (sourceType) {
    case "RSS_ATOM":
      return parseRssOrAtomFeed(payload, feedUrl);
    case "JSON_FEED":
      return parseJsonJobFeed(payload, feedUrl);
    case "CAREER_PAGE_HTML":
      return parseCareerPageHtml(payload, feedUrl);
  }
}
