import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { db, pool } from "@/db";
import {
  applicationTailoring,
  discoveredJobs,
  jobApplications,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  addSkills,
  createApplication,
  createWatcher,
  deleteWatcher,
  dismissDiscoveredJob,
  listDiscoveredJobs,
  listWatchers,
  pollDueWatchers,
  pollSingleWatcher,
  promoteDiscoveredJob,
  updateWatcher,
  upsertProfileHeader,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

const PUBLIC_DNS = async () => [{ address: "93.184.216.34", family: 4 }];

function createSampleRssResponse(prefix = "acme"): Response {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>Acme Careers</title>
        <item>
          <guid>${prefix}-role-1</guid>
          <title>Senior Backend Engineer at Acme</title>
          <link>https://careers.acme.example/${prefix}/jobs/1?utm_source=feed</link>
          <description>We build high-scale APIs with TypeScript, PostgreSQL, and Next.js.</description>
        </item>
        <item>
          <guid>${prefix}-role-2</guid>
          <title>Frontend Platform Engineer</title>
          <link>https://careers.acme.example/${prefix}/jobs/2</link>
          <description>React and TypeScript design systems.</description>
        </item>
      </channel>
    </rss>`;

  return new Response(xml, {
    status: 200,
    headers: { "content-type": "application/rss+xml" },
  });
}

describe("Watcher & Discovery Inbox Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("rejects SSRF URLs when creating or updating a watcher", async () => {
    const userId = await createTestUser("watcher-ssrf");

    await expect(
      createWatcher(userId, {
        name: "Loopback RSS",
        sourceType: "RSS_ATOM",
        feedUrl: "http://127.0.0.1/feed.xml",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const created = await createWatcher(
      userId,
      {
        name: "Valid Public Feed",
        sourceType: "RSS_ATOM",
        feedUrl: "https://careers.acme.example/feed.xml",
      },
      { dnsLookup: PUBLIC_DNS },
    );

    await expect(
      updateWatcher(userId, created.id, {
        feedUrl: "http://169.254.169.254/latest/meta-data/",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("deduplicates repeated polls via onConflictDoNothing and scores against Master Profile", async () => {
    const userId = await createTestUser("watcher-dedup");
    await upsertProfileHeader(userId, {
      headline: "Senior TypeScript & PostgreSQL Engineer",
    });
    await addSkills(userId, {
      names: ["TypeScript", "Next.js"],
      category: "FRONTEND",
      proficiency: "CORE",
    });
    await addSkills(userId, {
      names: ["PostgreSQL"],
      category: "DATABASE",
      proficiency: "CORE",
    });

    const watcher = await createWatcher(
      userId,
      {
        name: "Acme RSS",
        sourceType: "RSS_ATOM",
        feedUrl: "https://careers.acme.example/feed.xml",
        includeKeywords: ["TypeScript"],
      },
      { dnsLookup: PUBLIC_DNS },
    );

    const fetchFn = vi.fn(async () => createSampleRssResponse());
    const t1 = new Date("2026-12-01T10:00:00.000Z");
    const firstPoll = await pollSingleWatcher(userId, watcher.id, t1, {
      dnsLookup: PUBLIC_DNS,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(firstPoll.status).toBe("OK");
    expect(firstPoll.fetchedCount).toBe(2);
    expect(firstPoll.matchedCount).toBe(2);
    expect(firstPoll.insertedCount).toBe(2);
    expect(firstPoll.watcher.lastStatus).toBe("OK");

    // Second poll with the same feed must insert 0 duplicate rows
    const t2 = new Date("2026-12-01T16:30:00.000Z");
    const secondPoll = await pollSingleWatcher(userId, watcher.id, t2, {
      dnsLookup: PUBLIC_DNS,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(secondPoll.status).toBe("OK");
    expect(secondPoll.insertedCount).toBe(0);

    const inbox = await listDiscoveredJobs(userId, { status: "NEW" });
    expect(inbox.newCount).toBe(2);
    expect(inbox.jobs[0].matchScore).toBeGreaterThanOrEqual(
      inbox.jobs[1].matchScore,
    );
    expect(inbox.jobs[0].matchScore).toBeGreaterThan(0);
    expect(inbox.jobs[0].matchedSkills).toContain("TypeScript");
    expect(inbox.jobs[0].watcherName).toBe("Acme RSS");
  });

  it("respects pollIntervalMinutes with injectable clock and skips paused watchers", async () => {
    const userId = await createTestUser("watcher-clock");

    const dueNeverRun = await createWatcher(
      userId,
      {
        name: "Never Run Due",
        sourceType: "RSS_ATOM",
        feedUrl: "https://never.example/feed.xml",
        pollIntervalMinutes: 120,
        isActive: true,
      },
      { dnsLookup: PUBLIC_DNS },
    );

    const recentlyPolled = await createWatcher(
      userId,
      {
        name: "Recently Polled Skip",
        sourceType: "RSS_ATOM",
        feedUrl: "https://recent.example/feed.xml",
        pollIntervalMinutes: 120,
        isActive: true,
      },
      { dnsLookup: PUBLIC_DNS },
    );

    const pausedWatcher = await createWatcher(
      userId,
      {
        name: "Paused Skip",
        sourceType: "RSS_ATOM",
        feedUrl: "https://paused.example/feed.xml",
        pollIntervalMinutes: 15,
        isActive: false,
      },
      { dnsLookup: PUBLIC_DNS },
    );

    const baseTime = new Date("2026-12-02T12:00:00.000Z");
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      if (urlStr.includes("never.example")) {
        return createSampleRssResponse("never");
      }
      return createSampleRssResponse("recent");
    });

    // Simulate recentlyPolled was polled 30 minutes ago (not due under 120m interval)
    await pollSingleWatcher(
      userId,
      recentlyPolled.id,
      new Date(baseTime.getTime() - 30 * 60_000),
      { dnsLookup: PUBLIC_DNS, fetchFn: fetchFn as unknown as typeof fetch },
    );
    fetchFn.mockClear();

    const summary = await pollDueWatchers(baseTime, {
      userId,
      dnsLookup: PUBLIC_DNS,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    expect(summary).toEqual({
      polledCount: 1,
      newJobsCount: 2,
      errorCount: 0,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://never.example/feed.xml",
      expect.anything(),
    );

    // Advance clock +95 minutes (total 125m since recentlyPolled was polled) -> now due!
    const laterTime = new Date(baseTime.getTime() + 95 * 60_000);
    fetchFn.mockClear();

    const summaryLater = await pollDueWatchers(laterTime, {
      userId,
      dnsLookup: PUBLIC_DNS,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    // dueNeverRun was just polled at baseTime (95m < 120m), recentlyPolled is at 125m >= 120m, pausedWatcher stays skipped
    expect(summaryLater.polledCount).toBe(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://recent.example/feed.xml",
      expect.anything(),
    );

    // Ensure pausedWatcher remained NEVER_RUN
    const watchers = await listWatchers(userId);
    const pausedRecord = watchers.find((w) => w.id === pausedWatcher.id);
    expect(pausedRecord?.lastStatus).toBe("NEVER_RUN");
    const dueRecord = watchers.find((w) => w.id === dueNeverRun.id);
    expect(dueRecord?.lastStatus).toBe("OK");
  });

  it("promotes discovered jobs atomically into SAVED applications and handles URL duplicates", async () => {
    const userId = await createTestUser("watcher-promote");
    await addSkills(userId, {
      names: ["TypeScript"],
      category: "BACKEND",
      proficiency: "CORE",
    });

    const watcher = await createWatcher(
      userId,
      {
        name: "Acme Jobs",
        sourceType: "RSS_ATOM",
        feedUrl: "https://careers.acme.example/feed.xml",
      },
      { dnsLookup: PUBLIC_DNS },
    );

    await pollSingleWatcher(
      userId,
      watcher.id,
      new Date("2026-12-03T09:00:00.000Z"),
      {
        dnsLookup: PUBLIC_DNS,
        fetchFn: vi.fn(async () => createSampleRssResponse()) as unknown as typeof fetch,
      },
    );

    const inbox = await listDiscoveredJobs(userId, { status: "NEW" });
    expect(inbox.jobs).toHaveLength(2);

    const firstJob = inbox.jobs.find((j) => j.title.includes("Senior Backend"))!;
    const secondJob = inbox.jobs.find((j) => j.title.includes("Frontend Platform"))!;

    // Pre-existing application with same normalized URL (no tracking params) for secondJob
    const existingApp = await createApplication(userId, {
      companyName: "Acme",
      roleTitle: "Frontend Platform Engineer",
      status: "APPLIED",
      jobUrl: "https://careers.acme.example/acme/jobs/2?ref=manual",
    });

    const firstPromo = await promoteDiscoveredJob(userId, firstJob.id);
    expect(firstPromo.duplicate).toBe(false);

    const [createdApp] = await db
      .select()
      .from(jobApplications)
      .where(eq(jobApplications.id, firstPromo.applicationId));
    expect(createdApp).toBeDefined();
    expect(createdApp.status).toBe("SAVED");
    expect(createdApp.jobDescriptionSnapshot).toContain("PostgreSQL");

    const [tailoringRow] = await db
      .select()
      .from(applicationTailoring)
      .where(eq(applicationTailoring.applicationId, createdApp.id));
    expect(tailoringRow).toBeDefined();
    expect(tailoringRow.matchedSkills).toContain("TypeScript");

    const [promotedRow] = await db
      .select()
      .from(discoveredJobs)
      .where(eq(discoveredJobs.id, firstJob.id));
    expect(promotedRow.status).toBe("PROMOTED");
    expect(promotedRow.promotedApplicationId).toBe(createdApp.id);

    // Promote second job which matches existingApp by normalized URL
    const dupPromo = await promoteDiscoveredJob(userId, secondJob.id);
    expect(dupPromo.duplicate).toBe(true);
    expect(dupPromo.applicationId).toBe(existingApp.id);

    const afterPromoInbox = await listDiscoveredJobs(userId, { status: "NEW" });
    expect(afterPromoInbox.newCount).toBe(0);
  });

  it("enforces strict tenant isolation across watchers and discovered jobs", async () => {
    const ownerId = await createTestUser("watcher-owner");
    const intruderId = await createTestUser("watcher-intruder");

    const watcher = await createWatcher(
      ownerId,
      {
        name: "Private Feed",
        sourceType: "RSS_ATOM",
        feedUrl: "https://careers.acme.example/feed.xml",
      },
      { dnsLookup: PUBLIC_DNS },
    );

    await pollSingleWatcher(
      ownerId,
      watcher.id,
      new Date("2026-12-03T10:00:00.000Z"),
      {
        dnsLookup: PUBLIC_DNS,
        fetchFn: vi.fn(async () => createSampleRssResponse()) as unknown as typeof fetch,
      },
    );

    const ownerInbox = await listDiscoveredJobs(ownerId);
    expect(ownerInbox.jobs).toHaveLength(2);

    const intruderWatchers = await listWatchers(intruderId);
    const intruderInbox = await listDiscoveredJobs(intruderId);
    expect(intruderWatchers).toHaveLength(0);
    expect(intruderInbox.jobs).toHaveLength(0);
    expect(intruderInbox.newCount).toBe(0);

    await expect(
      updateWatcher(intruderId, watcher.id, { name: "Hacked" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWatcher(intruderId, watcher.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      pollSingleWatcher(intruderId, watcher.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      promoteDiscoveredJob(intruderId, ownerInbox.jobs[0].id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      dismissDiscoveredJob(intruderId, ownerInbox.jobs[0].id),
    ).rejects.toBeInstanceOf(NotFoundError);

    // Owner can dismiss cleanly and failed polls persist lastStatus = "ERROR"
    const dismissed = await dismissDiscoveredJob(ownerId, ownerInbox.jobs[0].id);
    expect(dismissed.status).toBe("DISMISSED");

    const errorPoll = await pollSingleWatcher(
      ownerId,
      watcher.id,
      new Date("2026-12-03T11:00:00.000Z"),
      {
        dnsLookup: PUBLIC_DNS,
        fetchFn: vi.fn(
          async () => new Response("Service Unavailable", { status: 503 }),
        ) as unknown as typeof fetch,
      },
    );
    expect(errorPoll.status).toBe("ERROR");
    expect(errorPoll.watcher.lastStatus).toBe("ERROR");
    expect(errorPoll.watcher.lastError).toContain("503");
  });
});
