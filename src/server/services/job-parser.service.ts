import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  jobApplications,
  type ApplicationStatus,
  type JobApplication,
  type WorkMode,
} from "@/db/schema";
import { parseWithSchema } from "@/lib/validations/common";
import {
  clipJobSchema,
  parseUrlSchema,
  type ClipJobInput,
} from "@/lib/validations/ingest.schema";
import { JobScrapeBlockedError, ValidationError } from "@/server/errors";
import { createApplication } from "./application.service";
import type { ServiceDeps } from "./helpers";

export const PARSE_FETCH_TIMEOUT_MS = 8_000;
export const PARSE_MAX_HTML_BYTES = 2 * 1024 * 1024;
export const PARSE_MAX_REDIRECTS = 3;
export const JOB_DESCRIPTION_MAX_CHARS = 20_000;

export interface ResolvedAddressRecord {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<ResolvedAddressRecord[]>;

export interface JobParserDeps extends ServiceDeps {
  dnsLookup?: DnsLookupFn;
  fetchFn?: typeof fetch;
}

export interface DuplicateApplicationMatch {
  id: string;
  companyName: string;
  roleTitle: string;
  status: ApplicationStatus;
  jobUrl: string | null;
}

export interface ExtractedJobData {
  sourceUrl: string;
  roleTitle: string | null;
  companyName: string | null;
  location: string | null;
  workMode: WorkMode | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  description: string | null;
  extractionSource: "json-ld" | "meta-fallback" | "dom-fallback" | "minimal";
}

export interface ParseJobUrlResult {
  extracted: ExtractedJobData;
  duplicateApplication: DuplicateApplicationMatch | null;
}

export type IngestClippedJobResult =
  | {
      duplicate: true;
      application: DuplicateApplicationMatch;
    }
  | {
      duplicate: false;
      application: JobApplication;
    };

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

const TRACKING_QUERY_PARAMS = new Set([
  "trk",
  "trkinfo",
  "ref",
  "ref_src",
  "refid",
  "referrer",
  "source",
  "src",
  "fbclid",
  "gclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "igshid",
  "si",
]);

const KNOWN_BOARD_SUFFIX_REGEX =
  /\s+(?:\||-|—|–)\s*(?:LinkedIn|Greenhouse|Lever|Ashby|Workday|Indeed|Glassdoor|Wellfound|Y Combinator|Careers?)\s*$/i;

const ANTI_BOT_PATTERNS = [
  /cf-browser-verification/i,
  /just a moment\.\.\./i,
  /attention required!\s*\|\s*cloudflare/i,
  /verify you are human/i,
  /sign in to linkedin/i,
  /join linkedin/i,
  /authwall/i,
  /g-recaptcha/i,
  /cf-turnstile/i,
];

const BLOCKED_REDIRECT_PATH_PATTERNS = [
  /\/authwall/i,
  /\/uas\/login/i,
  /\/checkpoint\/challenge/i,
  /\/cdn-cgi\/challenge/i,
];

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  bull: "•",
  hellip: "...",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

async function defaultDnsLookup(hostname: string): Promise<ResolvedAddressRecord[]> {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({
    address: entry.address,
    family: entry.family,
  }));
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }

  let acc = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    acc = (acc << 8) | octet;
  }

  return acc >>> 0;
}

function ipv4InCidr(ipUint32: number, baseIp: string, prefixLen: number): boolean {
  const baseUint32 = parseIpv4ToUint32(baseIp);
  if (baseUint32 === null) {
    return true;
  }
  const mask = prefixLen === 0 ? 0 : (~((1 << (32 - prefixLen)) - 1)) >>> 0;
  return (ipUint32 & mask) >>> 0 === (baseUint32 & mask) >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const ipUint32 = parseIpv4ToUint32(ip);
  if (ipUint32 === null) {
    return true;
  }

  const blockedCidrs: ReadonlyArray<readonly [string, number]> = [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
  ];

  return blockedCidrs.some(([base, prefix]) => ipv4InCidr(ipUint32, base, prefix));
}

function hextetsToIpv4(high: number, low: number): string {
  return [
    (high >>> 8) & 0xff,
    high & 0xff,
    (low >>> 8) & 0xff,
    low & 0xff,
  ].join(".");
}

function expandIpv6ToHextets(rawIp: string): number[] | null {
  const zoneStripped = rawIp.split("%")[0]?.toLowerCase() ?? "";
  if (!zoneStripped) {
    return null;
  }

  let normalized = zoneStripped;
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    if (lastColon === -1) {
      return null;
    }
    const ipv4Suffix = normalized.slice(lastColon + 1);
    const ipv4Val = parseIpv4ToUint32(ipv4Suffix);
    if (ipv4Val === null) {
      return null;
    }
    const hi = ((ipv4Val >>> 16) & 0xffff).toString(16);
    const lo = (ipv4Val & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (segment === "") {
      return [];
    }
    const groups = segment.split(":");
    const out: number[] = [];
    for (const group of groups) {
      if (!/^[0-9a-f]{1,4}$/i.test(group)) {
        return null;
      }
      out.push(Number.parseInt(group, 16));
    }
    return out;
  };

  const left = parseSegment(halves[0] ?? "");
  const right = halves.length === 2 ? parseSegment(halves[1] ?? "") : [];
  if (!left || !right) {
    return null;
  }

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(ip: string): boolean {
  const h = expandIpv6ToHextets(ip);
  if (!h) {
    return true;
  }

  const allZeroPrefix6 =
    h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0;
  if (allZeroPrefix6 && (h[6] === 0 && (h[7] === 0 || h[7] === 1))) {
    return true;
  }

  // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::0:0/96)
  if (
    h[0] === 0 &&
    h[1] === 0 &&
    h[2] === 0 &&
    h[3] === 0 &&
    h[4] === 0 &&
    (h[5] === 0xffff || h[5] === 0)
  ) {
    return isBlockedIpv4(hextetsToIpv4(h[6], h[7]));
  }

  // Unique Local Addresses fc00::/7
  if ((h[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // Link-Local fe80::/10 and deprecated site-local fec0::/10
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) {
    return true;
  }

  // Multicast ff00::/8
  if ((h[0] & 0xff00) === 0xff00) {
    return true;
  }

  // Discard prefix 100::/64
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) {
    return true;
  }

  // Documentation prefix 2001:db8::/32 and Teredo 2001::/32
  if (h[0] === 0x2001 && (h[1] === 0x0db8 || h[1] === 0)) {
    return true;
  }

  // 6to4 2002::/16 — check embedded IPv4
  if (h[0] === 0x2002) {
    return isBlockedIpv4(hextetsToIpv4(h[1], h[2]));
  }

  return false;
}

/**
 * Returns true if the supplied IPv4/IPv6 literal falls into loopback, private,
 * link-local, cloud-metadata, CGNAT, multicast, or reserved ranges.
 */
export function isBlockedIpAddress(ip: string): boolean {
  const trimmed = ip.trim().replace(/^\[|\]$/g, "");
  const version = isIP(trimmed);
  if (version === 4) {
    return isBlockedIpv4(trimmed);
  }
  if (version === 6) {
    return isBlockedIpv6(trimmed);
  }
  return true;
}

/**
 * Validates that a URL uses http/https, contains no embedded credentials,
 * does not target internal hostnames, and resolves solely to public IP addresses.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  dnsLookupFn: DnsLookupFn = defaultDnsLookup,
): Promise<{ url: URL; resolvedAddresses: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ValidationError("Please enter a valid http or https URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ValidationError("Only http and https job URLs are allowed.");
  }

  if (parsed.username || parsed.password) {
    throw new ValidationError("URLs containing embedded credentials are not allowed.");
  }

  const cleanHost = parsed.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();

  if (!cleanHost) {
    throw new ValidationError("URL hostname is required.");
  }

  if (
    BLOCKED_HOSTNAMES.has(cleanHost) ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".local") ||
    cleanHost.endsWith(".internal")
  ) {
    throw new ValidationError(
      "Internal, localhost, and private network URLs are not permitted.",
    );
  }

  if (isIP(cleanHost) !== 0) {
    if (isBlockedIpAddress(cleanHost)) {
      throw new ValidationError(
        "Private, loopback, and metadata IP addresses are not permitted.",
      );
    }
    return { url: parsed, resolvedAddresses: [cleanHost] };
  }

  let records: ResolvedAddressRecord[];
  try {
    records = await dnsLookupFn(cleanHost);
  } catch {
    throw new ValidationError("Could not resolve DNS records for the provided URL.");
  }

  if (!records || records.length === 0) {
    throw new ValidationError("No public DNS addresses found for the provided URL.");
  }

  for (const record of records) {
    if (isBlockedIpAddress(record.address)) {
      throw new ValidationError(
        "URL resolves to a restricted private or internal network address.",
      );
    }
  }

  return {
    url: parsed,
    resolvedAddresses: records.map((entry) => entry.address),
  };
}

/**
 * Decodes common named and numeric HTML entities.
 */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&([a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);/g, (full, entity) => {
    const key = String(entity).toLowerCase();
    if (key in HTML_ENTITY_MAP) {
      return HTML_ENTITY_MAP[key];
    }
    if (key.startsWith("#x")) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    if (key.startsWith("#")) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

/**
 * Strips scripts/tags from HTML while preserving paragraph and bullet structure.
 */
export function htmlToReadableText(html: string): string {
  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<(?:br\s*\/?|\/p|\/div|\/h[1-6]|\/tr|\/section|\/article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(withoutNoise)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (decoded.length <= JOB_DESCRIPTION_MAX_CHARS) {
    return decoded;
  }

  return `${decoded.slice(0, JOB_DESCRIPTION_MAX_CHARS - 3).trimEnd()}...`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function hasJobPostingType(node: Record<string, unknown>): boolean {
  const rawType = node["@type"];
  if (typeof rawType === "string") {
    return rawType.toLowerCase() === "jobposting";
  }
  if (Array.isArray(rawType)) {
    return rawType.some(
      (item) => typeof item === "string" && item.toLowerCase() === "jobposting",
    );
  }
  return false;
}

function collectJobPostingNodes(
  node: unknown,
  found: Record<string, unknown>[],
  depth = 0,
): void {
  if (depth > 8 || !node) {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectJobPostingNodes(item, found, depth + 1);
    }
    return;
  }

  const obj = asRecord(node);
  if (!obj) {
    return;
  }

  if (hasJobPostingType(obj)) {
    found.push(obj);
  }

  if (Array.isArray(obj["@graph"])) {
    collectJobPostingNodes(obj["@graph"], found, depth + 1);
  }
  if (obj.mainEntity) {
    collectJobPostingNodes(obj.mainEntity, found, depth + 1);
  }
}

export function inferWorkModeFromText(...parts: Array<string | null | undefined>): WorkMode | null {
  const combined = parts.filter(Boolean).join(" ").toLowerCase();
  if (!combined) {
    return null;
  }
  if (/\bhybrid\b/.test(combined)) {
    return "HYBRID";
  }
  if (/\bremote\b|\btelecommute\b|\bwork from home\b/.test(combined)) {
    return "REMOTE";
  }
  if (/\bon-?site\b|\bin-?office\b|\bin-?person\b/.test(combined)) {
    return "ONSITE";
  }
  return null;
}

function extractLocationFromJsonLd(rawLocation: unknown): string | null {
  const candidate = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation;
  if (typeof candidate === "string") {
    return decodeHtmlEntities(candidate).trim() || null;
  }

  const place = asRecord(candidate);
  if (!place) {
    return null;
  }

  if (typeof place.name === "string" && place.name.trim()) {
    return decodeHtmlEntities(place.name).trim();
  }

  const address = place.address;
  if (typeof address === "string" && address.trim()) {
    return decodeHtmlEntities(address).trim();
  }

  const addrObj = asRecord(address);
  if (!addrObj) {
    return null;
  }

  const parts = [
    typeof addrObj.addressLocality === "string" ? addrObj.addressLocality.trim() : "",
    typeof addrObj.addressRegion === "string" ? addrObj.addressRegion.trim() : "",
    typeof addrObj.addressCountry === "string"
      ? addrObj.addressCountry.trim()
      : typeof asRecord(addrObj.addressCountry)?.name === "string"
        ? String(asRecord(addrObj.addressCountry)?.name).trim()
        : "",
  ].filter(Boolean);

  return parts.length > 0 ? decodeHtmlEntities(parts.join(", ")) : null;
}

function parseOptionalInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[^0-9.]/g, "");
    if (!cleaned) {
      return null;
    }
    const num = Number(cleaned);
    if (Number.isFinite(num) && num >= 0) {
      return Math.round(num);
    }
  }
  return null;
}

function extractSalaryFromJsonLd(rawSalary: unknown): {
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
} {
  const candidate = Array.isArray(rawSalary) ? rawSalary[0] : rawSalary;
  const salaryObj = asRecord(candidate);
  if (!salaryObj) {
    return { salaryMin: null, salaryMax: null, currency: null };
  }

  const currency =
    typeof salaryObj.currency === "string" && salaryObj.currency.trim()
      ? salaryObj.currency.trim().toUpperCase().slice(0, 10)
      : null;

  const val = asRecord(salaryObj.value);
  let salaryMin: number | null = null;
  let salaryMax: number | null = null;

  if (val) {
    salaryMin = parseOptionalInt(val.minValue) ?? parseOptionalInt(val.value);
    salaryMax = parseOptionalInt(val.maxValue);
  } else {
    salaryMin = parseOptionalInt(salaryObj.minValue) ?? parseOptionalInt(salaryObj.value);
    salaryMax = parseOptionalInt(salaryObj.maxValue);
  }

  if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) {
    [salaryMin, salaryMax] = [salaryMax, salaryMin];
  }

  return { salaryMin, salaryMax, currency };
}

function parsePostingNode(
  posting: Record<string, unknown>,
  sourceUrl: string,
): ExtractedJobData {
  const roleTitle =
    typeof posting.title === "string" && posting.title.trim()
      ? decodeHtmlEntities(posting.title).trim().slice(0, 255)
      : null;

  let companyName: string | null = null;
  if (typeof posting.hiringOrganization === "string") {
    companyName = decodeHtmlEntities(posting.hiringOrganization).trim().slice(0, 255) || null;
  } else {
    const org = asRecord(posting.hiringOrganization);
    if (typeof org?.name === "string" && org.name.trim()) {
      companyName = decodeHtmlEntities(org.name).trim().slice(0, 255);
    }
  }

  const location = extractLocationFromJsonLd(posting.jobLocation);
  const salary = extractSalaryFromJsonLd(posting.baseSalary);
  const description =
    typeof posting.description === "string" && posting.description.trim()
      ? htmlToReadableText(posting.description)
      : null;

  const jobLocType =
    typeof posting.jobLocationType === "string"
      ? posting.jobLocationType.trim().toUpperCase()
      : "";
  const workMode: WorkMode | null =
    jobLocType === "TELECOMMUTE"
      ? "REMOTE"
      : inferWorkModeFromText(roleTitle, location, description?.slice(0, 800));

  return {
    sourceUrl,
    roleTitle,
    companyName,
    location,
    workMode,
    salaryMin: salary.salaryMin,
    salaryMax: salary.salaryMax,
    currency: salary.currency,
    description,
    extractionSource: "json-ld",
  };
}

/**
 * Extracts all structured JobPosting records embedded in JSON-LD script tags within HTML.
 */
export function extractAllJobPostingsFromHtml(
  html: string,
  sourceUrl: string,
): ExtractedJobData[] {
  const jsonLdRegex =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const results: ExtractedJobData[] = [];
  let scriptMatch: RegExpExecArray | null;

  while ((scriptMatch = jsonLdRegex.exec(html)) !== null) {
    const block = scriptMatch[1]?.trim();
    if (!block) continue;
    try {
      const parsed = JSON.parse(block);
      const nodes: Record<string, unknown>[] = [];
      collectJobPostingNodes(parsed, nodes);
      for (const node of nodes) {
        const nodeUrl =
          typeof node.url === "string" && node.url.trim()
            ? node.url.trim()
            : typeof node.sameAs === "string" && node.sameAs.trim()
              ? node.sameAs.trim()
              : sourceUrl;
        const item = parsePostingNode(node, nodeUrl);
        if (item.roleTitle || item.description) {
          results.push(item);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks cleanly.
    }
  }

  return results;
}

/**
 * Extracts structured JobPosting fields from a JSON-LD string (single block or JSON array).
 */
export function extractJobDataFromJsonLdString(
  jsonLdRaw: string,
  sourceUrl: string,
): ExtractedJobData | null {
  try {
    const parsed = JSON.parse(jsonLdRaw);
    const nodes: Record<string, unknown>[] = [];
    collectJobPostingNodes(parsed, nodes);
    if (nodes.length === 0) {
      return null;
    }
    return parsePostingNode(nodes[0], sourceUrl);
  } catch {
    return null;
  }
}

function parseMetaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  const metaRegex = /<meta\b([^>]+)>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = match[1];
    const keyMatch = /\b(?:property|name)=["']([^"']+)["']/i.exec(attrs);
    const contentMatch = /\bcontent=["']([^"']*)["']/i.exec(attrs);
    if (keyMatch && contentMatch) {
      const key = keyMatch[1].toLowerCase().trim();
      const val = decodeHtmlEntities(contentMatch[1]).trim();
      if (val && !map.has(key)) {
        map.set(key, val);
      }
    }
  }

  return map;
}

export function splitRoleAndCompanyTitle(rawTitle: string | null): {
  roleTitle: string | null;
  companyName: string | null;
} {
  if (!rawTitle) {
    return { roleTitle: null, companyName: null };
  }

  let cleaned = decodeHtmlEntities(rawTitle).trim();
  cleaned = cleaned.replace(KNOWN_BOARD_SUFFIX_REGEX, "").trim();

  const atMatch = /^(.+?)\s+at\s+([^|\-—–]+)$/i.exec(cleaned);
  if (atMatch) {
    return {
      roleTitle: atMatch[1].trim().slice(0, 255) || null,
      companyName: atMatch[2].trim().slice(0, 255) || null,
    };
  }

  const sepMatch = /^(.+?)\s+(?:-|\||—|–)\s+(.+?)$/.exec(cleaned);
  if (sepMatch) {
    return {
      roleTitle: sepMatch[1].trim().slice(0, 255) || null,
      companyName: sepMatch[2].trim().slice(0, 255) || null,
    };
  }

  return {
    roleTitle: cleaned.slice(0, 255) || null,
    companyName: null,
  };
}

export function deriveCompanyFromHostname(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, "");
    const parts = host.split(".");
    const ignoredSubdomains = new Set(["boards", "jobs", "careers", "apply", "hire"]);
    const base =
      parts.length > 2 && ignoredSubdomains.has(parts[0].toLowerCase())
        ? parts[1]
        : parts[0];
    if (!base) {
      return "Unknown Company";
    }
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return "Unknown Company";
  }
}

function extractMainBodyText(html: string): string | null {
  const withoutChrome = html
    .replace(/<(header|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const articleMatch = /<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)>/i.exec(
    withoutChrome,
  );
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(withoutChrome);
  const target = articleMatch?.[1] ?? bodyMatch?.[1] ?? withoutChrome;
  const text = htmlToReadableText(target);
  return text.length > 0 ? text : null;
}

/**
 * Extracts structured job fields from raw HTML using JSON-LD first, then OpenGraph/DOM fallback.
 */
export function extractJobDataFromHtml(
  html: string,
  sourceUrl: string,
): ExtractedJobData {
  const jsonLdRegex =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  let jsonLdResult: ExtractedJobData | null = null;

  while ((scriptMatch = jsonLdRegex.exec(html)) !== null) {
    const block = scriptMatch[1]?.trim();
    if (!block) continue;
    const candidate = extractJobDataFromJsonLdString(block, sourceUrl);
    if (candidate && (candidate.roleTitle || candidate.description)) {
      jsonLdResult = candidate;
      break;
    }
  }

  const meta = parseMetaTags(html);
  const rawTitleTagMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const titleTag = rawTitleTagMatch ? decodeHtmlEntities(rawTitleTagMatch[1]).trim() : null;
  const parsedFromTitle = splitRoleAndCompanyTitle(
    meta.get("og:title") ?? meta.get("twitter:title") ?? titleTag,
  );

  const metaSiteName = meta.get("og:site_name") ?? null;
  const metaDescription = meta.get("og:description") ?? meta.get("description") ?? null;
  const bodyText = jsonLdResult?.description ? null : extractMainBodyText(html);

  if (jsonLdResult) {
    const mergedDescription = jsonLdResult.description ?? bodyText ?? metaDescription;
    return {
      ...jsonLdResult,
      roleTitle: jsonLdResult.roleTitle ?? parsedFromTitle.roleTitle,
      companyName:
        jsonLdResult.companyName ?? parsedFromTitle.companyName ?? metaSiteName,
      description: mergedDescription,
    };
  }

  const isBlockedChallenge = ANTI_BOT_PATTERNS.some((pattern) =>
    pattern.test(html.slice(0, 25_000)),
  );
  if (
    isBlockedChallenge &&
    !metaDescription &&
    (!bodyText || bodyText.length < 400)
  ) {
    throw new JobScrapeBlockedError();
  }

  const hasMetaSignals = Boolean(meta.get("og:title") || metaDescription || metaSiteName);

  return {
    sourceUrl,
    roleTitle: parsedFromTitle.roleTitle,
    companyName: parsedFromTitle.companyName ?? metaSiteName,
    location: null,
    workMode: inferWorkModeFromText(parsedFromTitle.roleTitle, bodyText?.slice(0, 1200)),
    salaryMin: null,
    salaryMax: null,
    currency: null,
    description: bodyText ?? metaDescription,
    extractionSource: hasMetaSignals ? "meta-fallback" : bodyText ? "dom-fallback" : "minimal",
  };
}

/**
 * Normalizes job posting URLs for reliable duplicate detection while retaining ATS job IDs.
 */
export function normalizeJobUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();
  const port =
    (protocol === "http:" && parsed.port === "80") ||
    (protocol === "https:" && parsed.port === "443") ||
    !parsed.port
      ? ""
      : `:${parsed.port}`;

  const path =
    parsed.pathname.length > 1 && parsed.pathname.endsWith("/")
      ? parsed.pathname.slice(0, -1)
      : parsed.pathname || "/";

  const filteredParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lowerKey)) {
      continue;
    }
    filteredParams.append(key, value);
  }
  filteredParams.sort();

  const search = filteredParams.toString();
  return `${protocol}//${hostname}${port}${path}${search ? `?${search}` : ""}`;
}

function tryNormalizeJobUrl(rawUrl: string | null): string | null {
  if (!rawUrl) {
    return null;
  }
  try {
    return normalizeJobUrl(rawUrl);
  } catch {
    return null;
  }
}

/**
 * Checks whether the user already tracks a job application matching the normalized URL.
 */
export async function findDuplicateByUrl(
  userId: string,
  rawUrl: string,
  deps: ServiceDeps = {},
): Promise<DuplicateApplicationMatch | null> {
  const normalizedTarget = tryNormalizeJobUrl(rawUrl);
  if (!normalizedTarget) {
    return null;
  }

  const dbClient = deps.db ?? db;
  const rows = await dbClient
    .select({
      id: jobApplications.id,
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
      status: jobApplications.status,
      jobUrl: jobApplications.jobUrl,
    })
    .from(jobApplications)
    .where(and(eq(jobApplications.userId, userId), isNotNull(jobApplications.jobUrl)));

  for (const row of rows) {
    if (tryNormalizeJobUrl(row.jobUrl) === normalizedTarget) {
      return row;
    }
  }

  return null;
}

export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader);
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      void response.body?.cancel();
      throw new ValidationError("Job posting page exceeds the 2MB download limit.");
    }
  }

  if (!response.body) {
    const buf = await response.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      throw new ValidationError("Job posting page exceeds the 2MB download limit.");
    }
    return new TextDecoder("utf-8").decode(buf);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new ValidationError("Job posting page exceeds the 2MB download limit.");
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8").decode(merged);
}

/**
 * Fetches a public HTML page with DNS/IP SSRF validation on every redirect hop,
 * strict 8-second timeout, and a 2MB response cap.
 */
export async function fetchPublicHtmlSafely(
  rawUrl: string,
  deps: JobParserDeps = {},
): Promise<{ html: string; finalUrl: string }> {
  const fetchFn = deps.fetchFn ?? fetch;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= PARSE_MAX_REDIRECTS; hop++) {
    const { url } = await assertSafePublicUrl(currentUrl, deps.dnsLookup);

    let response: Response;
    try {
      response = await fetchFn(url.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(PARSE_FETCH_TIMEOUT_MS),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
    } catch (error) {
      if (error instanceof ValidationError || error instanceof JobScrapeBlockedError) {
        throw error;
      }
      throw new ValidationError(
        "Unable to fetch this job URL (network timeout or connection error).",
      );
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      void response.body?.cancel();

      if (!location || hop >= PARSE_MAX_REDIRECTS) {
        throw new ValidationError("Too many redirects while resolving the job posting URL.");
      }

      const nextUrl = new URL(location, url).toString();
      if (BLOCKED_REDIRECT_PATH_PATTERNS.some((pattern) => pattern.test(nextUrl))) {
        throw new JobScrapeBlockedError();
      }
      currentUrl = nextUrl;
      continue;
    }

    if ([401, 403, 407, 429, 451].includes(response.status)) {
      void response.body?.cancel();
      throw new JobScrapeBlockedError();
    }

    if (!response.ok) {
      void response.body?.cancel();
      throw new ValidationError(
        `Unable to read job posting (target returned HTTP ${response.status}).`,
      );
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml+xml") &&
      !contentType.includes("text/plain")
    ) {
      void response.body?.cancel();
      throw new ValidationError("The target URL did not return an HTML job posting page.");
    }

    const html = await readResponseTextWithLimit(response, PARSE_MAX_HTML_BYTES);
    return { html, finalUrl: url.toString() };
  }

  throw new ValidationError("Exceeded redirect limit while fetching job posting.");
}

/**
 * Server-side URL ingestion entry point for the in-app Auto-Fill workflow.
 */
export async function parseJobUrlForUser(
  userId: string,
  rawUrl: string,
  deps: JobParserDeps = {},
): Promise<ParseJobUrlResult> {
  const input = parseWithSchema(parseUrlSchema, { url: rawUrl });
  const { html, finalUrl } = await fetchPublicHtmlSafely(input.url, deps);
  const extracted = extractJobDataFromHtml(html, finalUrl);
  const duplicateApplication =
    (await findDuplicateByUrl(userId, finalUrl, deps)) ??
    (finalUrl !== input.url
      ? await findDuplicateByUrl(userId, input.url, deps)
      : null);

  return {
    extracted,
    duplicateApplication,
  };
}

/**
 * Browser bookmarklet ingestion entry point creating a SAVED application unless duplicated.
 */
export async function ingestClippedJob(
  userId: string,
  rawInput: ClipJobInput,
  deps: ServiceDeps = {},
): Promise<IngestClippedJobResult> {
  const input = parseWithSchema(clipJobSchema, rawInput);

  if (!input.forceCreate) {
    const duplicate = await findDuplicateByUrl(userId, input.url, deps);
    if (duplicate) {
      return { duplicate: true, application: duplicate };
    }
  }

  const fromJsonLd = input.jsonLdRaw
    ? extractJobDataFromJsonLdString(input.jsonLdRaw, input.url)
    : null;
  const fromTitleHint = !input.companyName
    ? splitRoleAndCompanyTitle(input.title ?? null)
    : { roleTitle: null, companyName: null };

  const roleTitle =
    fromJsonLd?.roleTitle ??
    fromTitleHint.roleTitle ??
    input.title ??
    "Untitled Role";
  const companyName =
    input.companyName ??
    fromJsonLd?.companyName ??
    fromTitleHint.companyName ??
    deriveCompanyFromHostname(input.url);
  const location = input.location ?? fromJsonLd?.location ?? null;
  const description =
    fromJsonLd?.description ??
    (input.description ? input.description.slice(0, JOB_DESCRIPTION_MAX_CHARS) : null);
  const workMode: WorkMode =
    input.workMode ??
    fromJsonLd?.workMode ??
    inferWorkModeFromText(roleTitle, location, description?.slice(0, 1000)) ??
    "HYBRID";

  let salaryMin = input.salaryMin ?? fromJsonLd?.salaryMin ?? null;
  let salaryMax = input.salaryMax ?? fromJsonLd?.salaryMax ?? null;
  if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) {
    [salaryMin, salaryMax] = [salaryMax, salaryMin];
  }
  const currency = input.currency ?? fromJsonLd?.currency ?? "USD";

  const application = await createApplication(
    userId,
    {
      companyName: companyName.slice(0, 255),
      roleTitle: roleTitle.slice(0, 255),
      status: "SAVED",
      workMode,
      location: location ? location.slice(0, 255) : null,
      salaryMin,
      salaryMax,
      currency,
      jobUrl: input.url,
      priorityRating: 3,
      jobDescriptionSnapshot: description,
    },
    deps,
  );

  return {
    duplicate: false,
    application,
  };
}
