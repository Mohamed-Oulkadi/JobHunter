import { describe, expect, it, vi } from "vitest";
import { ValidationError } from "@/server/errors";
import {
  fetchAndParseFeed,
  matchesWatcherFilters,
  parseCareerPageHtml,
  parseJsonJobFeed,
  parseRssOrAtomFeed,
} from "@/server/services/feed-parser.service";

const PUBLIC_DNS = async () => [{ address: "93.184.216.34", family: 4 }];

describe("Feed Parser Service & Security Controls", () => {
  it("parses RSS 2.0 items into normalized job listings", () => {
    const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel>
          <title>Acme Careers RSS</title>
          <item>
            <guid isPermaLink="false">job-rss-101</guid>
            <title>Staff Backend Engineer (Remote)</title>
            <link>https://careers.acme.example/jobs/101?utm_source=rss</link>
            <dc:creator>Acme Cloud</dc:creator>
            <description><![CDATA[<p>Build <strong>TypeScript</strong> and PostgreSQL services.</p><ul><li>Distributed systems</li></ul>]]></description>
          </item>
          <item>
            <title>Product Designer at Linear</title>
            <link>https://careers.linear.example/roles/design-2</link>
            <description>Hybrid San Francisco role designing developer tools.</description>
          </item>
        </channel>
      </rss>`;

    const items = parseRssOrAtomFeed(rssXml, "https://careers.acme.example/feed.xml");
    expect(items).toHaveLength(2);

    expect(items[0]).toMatchObject({
      externalGuid: "job-rss-101",
      title: "Staff Backend Engineer (Remote)",
      companyName: "Acme Cloud",
      workMode: "REMOTE",
      jobUrl: "https://careers.acme.example/jobs/101?utm_source=rss",
    });
    expect(items[0].rawSnippet).toContain("Build TypeScript and PostgreSQL services.");
    expect(items[0].rawSnippet).toContain("Distributed systems");

    expect(items[1]).toMatchObject({
      externalGuid: "https://careers.linear.example/roles/design-2",
      title: "Product Designer",
      companyName: "Linear",
      workMode: "HYBRID",
    });
  });

  it("parses Atom entries with rel=alternate href links", () => {
    const atomXml = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Vercel Engineering Jobs</title>
        <entry>
          <id>tag:vercel.com,2026:role-77</id>
          <title>Senior Infrastructure Engineer</title>
          <link rel="self" href="https://vercel.com/feed.atom" />
          <link rel="alternate" href="https://vercel.com/careers/infra-77" />
          <author><name>Vercel</name></author>
          <summary>Scale edge networks using Rust, Go, and Kubernetes.</summary>
        </entry>
      </feed>`;

    const items = parseRssOrAtomFeed(atomXml, "https://vercel.com/feed.atom");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      externalGuid: "tag:vercel.com,2026:role-77",
      title: "Senior Infrastructure Engineer",
      companyName: "Vercel",
      jobUrl: "https://vercel.com/careers/infra-77",
      rawSnippet: "Scale edge networks using Rust, Go, and Kubernetes.",
    });
  });

  it("parses Greenhouse-style JSON feeds accurately", () => {
    const greenhousePayload = JSON.stringify({
      jobs: [
        {
          id: 987654,
          title: "Senior Full-Stack Engineer",
          absolute_url: "https://boards.greenhouse.io/stripe/jobs/987654",
          location: { name: "Remote - US" },
          content:
            "&lt;p&gt;Own Next.js, TypeScript, and PostgreSQL reliability.&lt;/p&gt;",
        },
        {
          id: 987655,
          title: "Staff Security Engineer",
          absolute_url: "https://boards.greenhouse.io/stripe/jobs/987655",
          location: { name: "Seattle, WA (Hybrid)" },
          content: "&lt;div&gt;AppSec and cloud infrastructure.&lt;/div&gt;",
        },
      ],
    });

    const items = parseJsonJobFeed(
      greenhousePayload,
      "https://boards-api.greenhouse.io/v1/boards/stripe/jobs",
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      externalGuid: "987654",
      title: "Senior Full-Stack Engineer",
      companyName: "Stripe",
      location: "Remote - US",
      workMode: "REMOTE",
      jobUrl: "https://boards.greenhouse.io/stripe/jobs/987654",
    });
    expect(items[0].rawSnippet).toContain(
      "Own Next.js, TypeScript, and PostgreSQL reliability.",
    );
    expect(items[1].workMode).toBe("HYBRID");
  });

  it("parses HTML career pages from JobPosting JSON-LD and fallback job links", () => {
    const html = `
      <html>
        <head><title>Careers at Orbit Labs</title></head>
        <body>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "JobPosting",
                  "title": "Platform Engineer",
                  "url": "https://orbit.example/jobs/platform-1",
                  "hiringOrganization": { "name": "Orbit Labs" },
                  "jobLocationType": "TELECOMMUTE",
                  "description": "TypeScript, Docker, and Kubernetes tooling."
                }
              ]
            }
          </script>
          <nav><a href="/careers">Careers</a></nav>
          <main>
            <a href="/jobs/backend-rust-2">Backend Rust Engineer (Hybrid)</a>
            <a href="/jobs">All jobs</a>
          </main>
        </body>
      </html>
    `;

    const items = parseCareerPageHtml(html, "https://orbit.example/careers");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: "Platform Engineer",
      companyName: "Orbit Labs",
      workMode: "REMOTE",
      jobUrl: "https://orbit.example/jobs/platform-1",
    });
    expect(items[1]).toMatchObject({
      title: "Backend Rust Engineer (Hybrid)",
      companyName: "Orbit",
      workMode: "HYBRID",
      jobUrl: "https://orbit.example/jobs/backend-rust-2",
    });
  });

  it("prevents XXE entity expansion in malicious DOCTYPE/ENTITY XML payloads", () => {
    const maliciousXml = `<?xml version="1.0"?>
      <!DOCTYPE foo [
        <!ENTITY xxe SYSTEM "file:///etc/passwd">
      ]>
      <rss version="2.0">
        <channel>
          <title>Security Test Feed</title>
          <item>
            <guid>xxe-1</guid>
            <title>Backend Engineer &xxe;</title>
            <link>https://safe.example/jobs/1</link>
            <description>Role details: &xxe;</description>
          </item>
        </channel>
      </rss>`;

    const items = parseRssOrAtomFeed(maliciousXml, "https://safe.example/feed.xml");
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Backend Engineer &xxe;");
    expect(items[0].rawSnippet).toBe("Role details: &xxe;");
    expect(items[0].rawSnippet).not.toContain("root:x:");
    expect(items[0].rawSnippet).not.toContain("/etc/passwd");
  });

  it("blocks SSRF targets before making any network request and sets redirect: error", async () => {
    const fetchSpy = vi.fn();

    await expect(
      fetchAndParseFeed("RSS_ATOM", "http://127.0.0.1/feed.xml", {
        fetchFn: fetchSpy as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      fetchAndParseFeed(
        "JSON_FEED",
        "http://169.254.169.254/latest/meta-data/",
        {
          fetchFn: fetchSpy as unknown as typeof fetch,
        },
      ),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      fetchAndParseFeed("RSS_ATOM", "https://internal-corp.example/jobs.xml", {
        dnsLookup: async () => [{ address: "10.0.0.12", family: 4 }],
        fetchFn: fetchSpy as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(fetchSpy).not.toHaveBeenCalled();

    const okFetch = vi.fn(async () => {
      return new Response(
        `<rss version="2.0"><channel><item><title>Go Engineer</title><link>https://example.com/jobs/1</link></item></channel></rss>`,
        { status: 200, headers: { "content-type": "application/xml" } },
      );
    });

    const items = await fetchAndParseFeed(
      "RSS_ATOM",
      "https://example.com/jobs.xml",
      {
        dnsLookup: PUBLIC_DNS,
        fetchFn: okFetch as unknown as typeof fetch,
      },
    );

    expect(items).toHaveLength(1);
    expect(okFetch).toHaveBeenCalledWith(
      "https://example.com/jobs.xml",
      expect.objectContaining({
        method: "GET",
        redirect: "error",
      }),
    );
  });

  it("filters items accurately with case-insensitive include and exclude keywords", () => {
    const item = {
      title: "Senior TypeScript Backend Engineer",
      rawSnippet: "Build APIs using PostgreSQL and Docker on AWS.",
    };

    expect(
      matchesWatcherFilters(item, ["typescript", "golang"], ["manager", "intern"]),
    ).toBe(true);

    // Match inside snippet
    expect(matchesWatcherFilters(item, ["postgresql"], [])).toBe(true);

    // Reject if exclude keyword appears in title
    expect(
      matchesWatcherFilters(item, ["typescript"], ["SENIOR"]),
    ).toBe(false);

    // Reject if include keywords non-empty and none match title or snippet
    expect(matchesWatcherFilters(item, ["Rust", "Elixir"], [])).toBe(false);

    // Empty include list passes when no exclude hits
    expect(matchesWatcherFilters(item, [], ["director"])).toBe(true);
  });

  it("parses past 100 items on large Greenhouse feeds so downstream keyword filters do not miss alphabetical roles", () => {
    const jobs = [
      ...Array.from({ length: 120 }, (_, i) => ({
        id: 1000 + i,
        title: `Account Executive ${i + 1}`,
        absolute_url: `https://boards.greenhouse.io/stripe/jobs/${1000 + i}`,
        location: { name: "New York" },
      })),
      {
        id: 9999,
        title: "Staff Backend Engineer, TypeScript",
        absolute_url: "https://boards.greenhouse.io/stripe/jobs/9999",
        location: { name: "Remote - US" },
      },
    ];

    const items = parseJsonJobFeed(
      JSON.stringify({ jobs }),
      "https://boards-api.greenhouse.io/v1/boards/stripe/jobs",
    );

    expect(items).toHaveLength(121);
    const matching = items.filter((item) =>
      matchesWatcherFilters(item, ["Engineer"], ["Intern"]),
    );
    expect(matching).toHaveLength(1);
    expect(matching[0].externalGuid).toBe("9999");
  });
});
