import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { JobScrapeBlockedError, ValidationError } from "@/server/errors";
import {
  assertSafePublicUrl,
  createApplication,
  extractJobDataFromHtml,
  fetchPublicHtmlSafely,
  findDuplicateByUrl,
  ingestClippedJob,
  isBlockedIpAddress,
  normalizeJobUrl,
  type DnsLookupFn,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

const publicDns: DnsLookupFn = async () => [
  { address: "93.184.216.34", family: 4 },
];

describe("Job Parser SSRF Security & Extraction", () => {
  it("blocks non-http protocols, embedded credentials, and internal hostnames", async () => {
    const blockedUrls = [
      "file:///etc/passwd",
      "ftp://example.com/jobs/1",
      "javascript:alert(1)",
      "https://user:pass@jobs.example.com/role",
      "http://localhost:3000/api/health",
      "http://sub.localhost/jobs",
      "http://printer.local/jobs",
      "http://service.internal/jobs",
      "http://metadata.google.internal/computeMetadata/v1/",
    ];

    for (const url of blockedUrls) {
      await expect(assertSafePublicUrl(url, publicDns)).rejects.toThrow(
        ValidationError,
      );
    }
  });

  it("blocks loopback, private RFC1918, cloud metadata, CGNAT, and obfuscated IPs", async () => {
    const blockedIpUrls = [
      "http://127.0.0.1/admin",
      "http://127.0.0.2:8080/",
      "http://10.0.0.1/internal",
      "http://172.16.0.1/internal",
      "http://172.31.255.254/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://0.0.0.0/",
      "http://100.64.0.1/",
      "http://2130706433/",
      "http://0x7f000001/",
      "http://[::1]:3000/",
      "http://[::ffff:127.0.0.1]/",
      "http://[fc00::1]/",
      "http://[fe80::1]/",
      "http://[2002:7f00:0001::1]/",
    ];

    for (const url of blockedIpUrls) {
      await expect(assertSafePublicUrl(url, publicDns)).rejects.toThrow(
        ValidationError,
      );
    }

    expect(isBlockedIpAddress("93.184.216.34")).toBe(false);
    expect(isBlockedIpAddress("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    expect(isBlockedIpAddress("169.254.169.254")).toBe(true);
    expect(isBlockedIpAddress("::ffff:10.0.0.1")).toBe(true);
  });

  it("blocks domains whose DNS resolves to private IPs including multi-record mixes", async () => {
    const mixedDns: DnsLookupFn = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];

    await expect(
      assertSafePublicUrl("https://rebind.example.com/jobs/123", mixedDns),
    ).rejects.toThrow(ValidationError);

    const resolved = await assertSafePublicUrl(
      "https://careers.example.com/jobs/123",
      publicDns,
    );
    expect(resolved.resolvedAddresses).toEqual(["93.184.216.34"]);
  });

  it("blocks redirect hops targeting internal/metadata IPs and surfaces scrape-blocked status codes", async () => {
    const ssrfRedirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://169.254.169.254/latest/meta-data/" },
      });

    await expect(
      fetchPublicHtmlSafely("https://careers.example.com/redirect", {
        dnsLookup: publicDns,
        fetchFn: ssrfRedirectFetch,
      }),
    ).rejects.toThrow(ValidationError);

    const blockedFetch: typeof fetch = async () =>
      new Response("Access Denied", { status: 403 });

    await expect(
      fetchPublicHtmlSafely("https://linkedin.com/jobs/view/123", {
        dnsLookup: publicDns,
        fetchFn: blockedFetch,
      }),
    ).rejects.toThrow(JobScrapeBlockedError);
  });

  it("extracts structured fields from JSON-LD JobPosting including @graph and strips description HTML", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Fallback Title</title>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                { "@type": "Organization", "name": "Acme Corp" },
                {
                  "@type": "JobPosting",
                  "title": "Senior Backend Engineer",
                  "hiringOrganization": { "@type": "Organization", "name": "Acme Corp" },
                  "jobLocationType": "TELECOMMUTE",
                  "jobLocation": {
                    "@type": "Place",
                    "address": {
                      "@type": "PostalAddress",
                      "addressLocality": "Austin",
                      "addressRegion": "TX",
                      "addressCountry": "US"
                    }
                  },
                  "baseSalary": {
                    "@type": "MonetaryAmount",
                    "currency": "usd",
                    "value": {
                      "@type": "QuantitativeValue",
                      "minValue": 165000,
                      "maxValue": 195000
                    }
                  },
                  "description": "<p>Build scalable <strong>TypeScript</strong> APIs.</p><ul><li>PostgreSQL</li><li>Next.js</li></ul>"
                }
              ]
            }
          </script>
        </head>
        <body></body>
      </html>
    `;

    const extracted = extractJobDataFromHtml(html, "https://acme.com/jobs/42");
    expect(extracted.extractionSource).toBe("json-ld");
    expect(extracted.roleTitle).toBe("Senior Backend Engineer");
    expect(extracted.companyName).toBe("Acme Corp");
    expect(extracted.workMode).toBe("REMOTE");
    expect(extracted.location).toBe("Austin, TX, US");
    expect(extracted.salaryMin).toBe(165000);
    expect(extracted.salaryMax).toBe(195000);
    expect(extracted.currency).toBe("USD");
    expect(extracted.description).toContain("Build scalable TypeScript APIs.");
    expect(extracted.description).toContain("• PostgreSQL");
    expect(extracted.description).not.toContain("<strong>");
  });

  it("falls back to OpenGraph and title heuristics when JSON-LD is absent", () => {
    const html = `
      <html>
        <head>
          <title>Staff Full-Stack Engineer - Linear | Lever</title>
          <meta property="og:site_name" content="Linear" />
        </head>
        <body>
          <main>
            <p>Hybrid role in San Francisco working on sync engines and React.</p>
          </main>
        </body>
      </html>
    `;

    const extracted = extractJobDataFromHtml(html, "https://jobs.lever.co/linear/1");
    expect(extracted.extractionSource).toBe("meta-fallback");
    expect(extracted.roleTitle).toBe("Staff Full-Stack Engineer");
    expect(extracted.companyName).toBe("Linear");
    expect(extracted.workMode).toBe("HYBRID");
    expect(extracted.description).toContain("Hybrid role in San Francisco");
  });

  it("normalizes job URLs by removing tracking params while preserving job identifiers", () => {
    const dirty =
      "HTTPS://Boards.Greenhouse.io:443/stripe/jobs/555/?utm_source=linkedin&gh_jid=999&trk=nav#apply";
    const clean = "https://boards.greenhouse.io/stripe/jobs/555?gh_jid=999";

    expect(normalizeJobUrl(dirty)).toBe(clean);
    expect(
      normalizeJobUrl("https://boards.greenhouse.io/stripe/jobs/555/?gh_jid=999&fbclid=abc"),
    ).toBe(clean);
  });
});

describe("Job Ingestion Duplicate Detection & Clipping", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("detects duplicate applications across tracking variants strictly scoped by userId", async () => {
    const userA = await createTestUser("ingest-a");
    const userB = await createTestUser("ingest-b");

    const created = await createApplication(userA, {
      companyName: "Stripe",
      roleTitle: "Backend Engineer",
      jobUrl: "https://stripe.com/jobs/listing/backend-engineer/12345?gh_jid=77",
    });

    const matchA = await findDuplicateByUrl(
      userA,
      "https://stripe.com/jobs/listing/backend-engineer/12345/?gh_jid=77&utm_source=linkedin#top",
    );
    expect(matchA?.id).toBe(created.id);

    const matchB = await findDuplicateByUrl(
      userB,
      "https://stripe.com/jobs/listing/backend-engineer/12345?gh_jid=77",
    );
    expect(matchB).toBeNull();
  });

  it("clips a job into SAVED state and short-circuits subsequent duplicate clips unless forceCreate is true", async () => {
    const userId = await createTestUser("ingest-clip");

    const first = await ingestClippedJob(userId, {
      url: "https://jobs.example.com/roles/101?utm_medium=social",
      title: "Platform Engineer - CloudScale",
      description: "Remote Kubernetes and PostgreSQL platform infrastructure role.",
    });

    expect(first.duplicate).toBe(false);
    if (!first.duplicate) {
      expect(first.application.status).toBe("SAVED");
      expect(first.application.companyName).toBe("CloudScale");
      expect(first.application.roleTitle).toBe("Platform Engineer");
      expect(first.application.workMode).toBe("REMOTE");
    }

    const second = await ingestClippedJob(userId, {
      url: "https://jobs.example.com/roles/101/",
      title: "Platform Engineer - CloudScale",
    });
    expect(second.duplicate).toBe(true);

    const forced = await ingestClippedJob(userId, {
      url: "https://jobs.example.com/roles/101/",
      title: "Platform Engineer",
      companyName: "CloudScale",
      forceCreate: true,
    });
    expect(forced.duplicate).toBe(false);
  });
});
