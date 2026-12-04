import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { applicationTailoring, jobApplications } from "@/db/schema";
import {
  attachDocumentToApplication,
  createApplication,
  createContact,
  createEvent,
  getSearchAnalytics,
  linkContactToApplication,
  uploadDocument,
} from "@/server/services";
import {
  cleanupTestStorage,
  cleanupTestUsers,
  createTestStorage,
  createTestUser,
  createValidPdfBuffer,
} from "./test-helpers";

describe("Analytics Aggregation Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
    await cleanupTestStorage();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("returns zeroes and empty buckets when user has no data", async () => {
    const userId = await createTestUser("analytics-empty");
    const now = new Date("2026-12-03T12:00:00.000Z");

    const analytics = await getSearchAnalytics(userId, { range: "90d", now });

    expect(analytics.range).toBe("90d");
    expect(analytics.asOfDate).toBe("2026-12-03");
    expect(analytics.cutoffDate).toBe("2026-09-04");
    expect(analytics.summary).toEqual({
      totalTrackedInRange: 0,
      totalApplied: 0,
      interviewsReachedCount: 0,
      offersReachedCount: 0,
      interviewRatePercent: 0,
      offerRatePercent: 0,
      avgDaysToFirstResponse: null,
      responseSampleSize: 0,
    });
    expect(analytics.funnel.stages.map((s) => s.count)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(analytics.funnel.rejectedCount).toBe(0);
    expect(analytics.funnel.ghostedCount).toBe(0);
    expect(analytics.weeklyVelocity).toHaveLength(12);
    expect(analytics.weeklyVelocity[11]).toMatchObject({
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      applicationsSubmitted: 0,
      interviewsScheduled: 0,
    });
    expect(analytics.resumePerformance).toEqual([
      {
        documentId: null,
        label: "Unattached / No Resume",
        language: null,
        isUnattached: true,
        applicationsCount: 0,
        interviewsCount: 0,
        offersCount: 0,
        interviewRatePercent: 0,
      },
    ]);
  });

  it("computes cumulative funnel stages, <=100% step conversions, and response latency", async () => {
    const userId = await createTestUser("analytics-funnel");
    const now = new Date("2026-12-03T12:00:00.000Z");

    // 1 SAVED
    await createApplication(userId, {
      companyName: "Saved Co",
      roleTitle: "SWE",
      status: "SAVED",
    });

    // 1 APPLIED (no response events)
    await createApplication(userId, {
      companyName: "Applied Co",
      roleTitle: "SWE",
      status: "APPLIED",
      appliedDate: "2026-11-20",
    });

    // 1 SCREENING (earliest response 4 days after appliedDate; NOTE should be ignored)
    const screenApp = await createApplication(userId, {
      companyName: "Screen Co",
      roleTitle: "SWE",
      status: "SCREENING",
      appliedDate: "2026-11-10",
    });
    await createEvent(userId, {
      applicationId: screenApp.id,
      eventType: "NOTE",
      title: "Sent cold note",
      eventDate: new Date("2026-11-11T10:00:00.000Z"),
    });
    await createEvent(userId, {
      applicationId: screenApp.id,
      eventType: "RECRUITER_SCREEN",
      title: "Intro screen",
      eventDate: new Date("2026-11-14T16:00:00.000Z"),
    });

    // 1 TECHNICAL_INTERVIEW
    await createApplication(userId, {
      companyName: "Tech Co",
      roleTitle: "SWE",
      status: "TECHNICAL_INTERVIEW",
      appliedDate: "2026-11-08",
    });

    // 1 FINAL_ROUND
    await createApplication(userId, {
      companyName: "Final Co",
      roleTitle: "SWE",
      status: "FINAL_ROUND",
      appliedDate: "2026-11-05",
    });

    // 1 OFFER (reaches Applied, Screening, Technical Interview, Final Round, and Offer)
    const offerApp = await createApplication(userId, {
      companyName: "Offer Co",
      roleTitle: "SWE",
      status: "OFFER",
      appliedDate: "2026-11-01",
    });
    await createEvent(userId, {
      applicationId: offerApp.id,
      eventType: "OFFER",
      title: "Offer extended",
      eventDate: new Date("2026-11-09T12:00:00.000Z"), // 8 days after appliedDate
    });

    // 1 REJECTED after RECRUITER_SCREEN (should credit Screening, and count in Rejected drop-off)
    const rejectedAfterScreen = await createApplication(userId, {
      companyName: "Rejected Screen Co",
      roleTitle: "SWE",
      status: "REJECTED",
      appliedDate: "2026-11-12",
    });
    await createEvent(userId, {
      applicationId: rejectedAfterScreen.id,
      eventType: "RECRUITER_SCREEN",
      title: "Recruiter chat",
      eventDate: new Date("2026-11-18T12:00:00.000Z"), // 6 days after appliedDate
    });
    await createEvent(userId, {
      applicationId: rejectedAfterScreen.id,
      eventType: "REJECTION",
      title: "Role filled",
      eventDate: new Date("2026-11-22T12:00:00.000Z"),
    });

    // 1 GHOSTED (no interview events)
    await createApplication(userId, {
      companyName: "Ghosted Co",
      roleTitle: "SWE",
      status: "GHOSTED",
      appliedDate: "2026-11-03",
    });

    // Totals (note SAVED createdAt is today ~2026-12-04; pass range: "all" to guarantee SAVED inclusion independent of wall clock)
    const analytics = await getSearchAnalytics(userId, { range: "all", now });

    expect(analytics.summary).toEqual({
      totalTrackedInRange: 8,
      totalApplied: 7,
      interviewsReachedCount: 5, // Screen + Tech + Final + Offer + RejectedAfterScreen
      offersReachedCount: 1,
      interviewRatePercent: 71, // Math.round(5 / 7 * 100)
      offerRatePercent: 14, // Math.round(1 / 7 * 100)
      avgDaysToFirstResponse: 6, // (4 + 8 + 6) / 3 = 6
      responseSampleSize: 3,
    });

    expect(analytics.funnel.stages).toEqual([
      {
        key: "SAVED",
        label: "Saved",
        count: 8,
        conversionFromPreviousPercent: 100,
        conversionFromAppliedPercent: 100,
      },
      {
        key: "APPLIED",
        label: "Applied",
        count: 7,
        conversionFromPreviousPercent: 88,
        conversionFromAppliedPercent: 100,
      },
      {
        key: "SCREENING",
        label: "Screening",
        count: 5,
        conversionFromPreviousPercent: 71,
        conversionFromAppliedPercent: 71,
      },
      {
        key: "TECHNICAL_INTERVIEW",
        label: "Technical Interview",
        count: 3,
        conversionFromPreviousPercent: 60,
        conversionFromAppliedPercent: 43,
      },
      {
        key: "FINAL_ROUND",
        label: "Final Round",
        count: 2,
        conversionFromPreviousPercent: 67,
        conversionFromAppliedPercent: 29,
      },
      {
        key: "OFFER",
        label: "Offer",
        count: 1,
        conversionFromPreviousPercent: 50,
        conversionFromAppliedPercent: 14,
      },
    ]);

    for (const stage of analytics.funnel.stages) {
      expect(stage.conversionFromPreviousPercent).toBeLessThanOrEqual(100);
      expect(stage.conversionFromAppliedPercent).toBeLessThanOrEqual(100);
    }
    expect(analytics.funnel.rejectedCount).toBe(1);
    expect(analytics.funnel.ghostedCount).toBe(1);
  });

  it("filters cohorts deterministically with injectable `now` clock and bins 12-week velocity", async () => {
    const userId = await createTestUser("analytics-window");
    const now = new Date("2026-12-03T12:00:00.000Z"); // 30d cutoff = 2026-11-03

    // Older than 90d (cutoff 2026-09-04)
    await createApplication(userId, {
      companyName: "Old Aug Co",
      roleTitle: "SWE",
      status: "REJECTED",
      appliedDate: "2026-08-20",
    });

    // Between 31d and 90d (included in 90d & all, excluded in 30d)
    await createApplication(userId, {
      companyName: "Oct Co",
      roleTitle: "SWE",
      status: "APPLIED",
      appliedDate: "2026-10-15",
    });

    // Within 30d (2026-11-23 is Monday of week 10, 2026-12-01 is Tuesday of week 11)
    const novApp = await createApplication(userId, {
      companyName: "Nov Co",
      roleTitle: "SWE",
      status: "SCREENING",
      appliedDate: "2026-11-24",
    });
    await createEvent(userId, {
      applicationId: novApp.id,
      eventType: "RECRUITER_SCREEN",
      title: "Screen call",
      eventDate: new Date("2026-11-26T15:00:00.000Z"),
    });
    await createApplication(userId, {
      companyName: "Dec Co",
      roleTitle: "SWE",
      status: "TECHNICAL_INTERVIEW",
      appliedDate: "2026-12-01",
    });

    const last30 = await getSearchAnalytics(userId, { range: "30d", now });
    expect(last30.summary.totalApplied).toBe(2);
    expect(last30.summary.interviewsReachedCount).toBe(2);

    const last90 = await getSearchAnalytics(userId, { range: "90d", now });
    expect(last90.summary.totalApplied).toBe(3);

    const allTime = await getSearchAnalytics(userId, { range: "all", now });
    expect(allTime.summary.totalApplied).toBe(4);
    expect(allTime.funnel.rejectedCount).toBe(1);

    // Check 12-week buckets anchored to 2026-12-03
    expect(last30.weeklyVelocity).toHaveLength(12);
    const weekNov23 = last30.weeklyVelocity.find(
      (w) => w.weekStart === "2026-11-23",
    );
    const weekNov30 = last30.weeklyVelocity.find(
      (w) => w.weekStart === "2026-11-30",
    );
    expect(weekNov23).toMatchObject({
      weekStart: "2026-11-23",
      weekEnd: "2026-11-29",
      applicationsSubmitted: 1,
      interviewsScheduled: 1,
    });
    expect(weekNov30).toMatchObject({
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      applicationsSubmitted: 1,
      interviewsScheduled: 0,
    });
  });

  it("attributes resume versions, referral lift, match-score tiers, and stage bottlenecks", async () => {
    const userId = await createTestUser("analytics-attribution");
    const storage = createTestStorage();

    const now = new Date("2026-12-03T12:00:00.000Z");

    const backendResume = await uploadDocument(
      userId,
      { label: "Backend Resume v3", docType: "RESUME", language: "EN" },
      {
        originalFileName: "backend-v3.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer(),
      },
      { storage },
    );
    const fullstackResume = await uploadDocument(
      userId,
      { label: "FullStack Resume v1", docType: "RESUME", language: "EN" },
      {
        originalFileName: "fullstack-v1.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer(),
      },
      { storage },
    );
    const coverLetter = await uploadDocument(
      userId,
      { label: "Generic Cover", docType: "COVER_LETTER", language: "EN" },
      {
        originalFileName: "cover.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer(),
      },
      { storage },
    );

    // Referral vs non-referral contacts
    const referralContact = await createContact(userId, {
      fullName: "Alex Referrer",
      companyName: "Backend Offer Co",
      relationship: "REFERRAL",
    });
    const recruiterContact = await createContact(userId, {
      fullName: "Sam Recruiter",
      companyName: "FullStack Direct Co",
      relationship: "RECRUITER",
    });

    // App 1: Backend Resume, Referral, High Match (88%), OFFER
    const app1 = await createApplication(userId, {
      companyName: "Backend Offer Co",
      roleTitle: "Backend Eng",
      status: "OFFER",
      appliedDate: "2026-11-10",
    });
    await attachDocumentToApplication(userId, {
      applicationId: app1.id,
      documentId: backendResume.id,
    });
    await linkContactToApplication(userId, app1.id, referralContact.id);

    // App 2: Backend Resume, Referral, Medium Match (64%), SCREENING (bottleneck age = 6d)
    const app2 = await createApplication(userId, {
      companyName: "Backend Screen Co",
      roleTitle: "Staff Backend",
      status: "SCREENING",
      appliedDate: "2026-11-15",
    });
    await attachDocumentToApplication(userId, {
      applicationId: app2.id,
      documentId: backendResume.id,
    });
    await linkContactToApplication(userId, app2.id, referralContact.id);
    await db
      .update(jobApplications)
      .set({ updatedAt: new Date("2026-11-27T12:00:00.000Z") }) // 6 days before now
      .where(eq(jobApplications.id, app2.id));

    // App 3: FullStack Resume, Recruiter (non-referral), Low Match (42%), APPLIED (13 days ago)
    const app3 = await createApplication(userId, {
      companyName: "FullStack Direct Co",
      roleTitle: "Product Eng",
      status: "APPLIED",
      appliedDate: "2026-11-20",
    });
    await attachDocumentToApplication(userId, {
      applicationId: app3.id,
      documentId: fullstackResume.id,
    });
    await linkContactToApplication(userId, app3.id, recruiterContact.id);

    // App 4: Cover letter only (no RESUME -> counts in Unattached), Direct, unanalyzed, APPLIED (3 days ago)
    const app4 = await createApplication(userId, {
      companyName: "Cover Only Co",
      roleTitle: "SWE",
      status: "APPLIED",
      appliedDate: "2026-11-30",
    });
    await attachDocumentToApplication(userId, {
      applicationId: app4.id,
      documentId: coverLetter.id,
    });

    await db.insert(applicationTailoring).values([
      {
        applicationId: app1.id,
        userId,
        matchScore: 88,
        extractedKeywords: ["PostgreSQL"],
        matchedSkills: ["PostgreSQL"],
        missingSkills: [],
        recommendedBulletIds: [],
      },
      {
        applicationId: app2.id,
        userId,
        matchScore: 64,
        extractedKeywords: ["Go"],
        matchedSkills: ["Go"],
        missingSkills: [],
        recommendedBulletIds: [],
      },
      {
        applicationId: app3.id,
        userId,
        matchScore: 42,
        extractedKeywords: ["Rust"],
        matchedSkills: [],
        missingSkills: ["Rust"],
        recommendedBulletIds: [],
      },
    ]);

    const analytics = await getSearchAnalytics(userId, { range: "90d", now });

    // Resume breakdown: Backend 2/2 (100%, 1 offer), FullStack 0/1 (0%), Unattached 0/1 (0%)
    expect(analytics.resumePerformance).toEqual([
      {
        documentId: backendResume.id,
        label: "Backend Resume v3",
        language: "EN",
        isUnattached: false,
        applicationsCount: 2,
        interviewsCount: 2,
        offersCount: 1,
        interviewRatePercent: 100,
      },
      {
        documentId: fullstackResume.id,
        label: "FullStack Resume v1",
        language: "EN",
        isUnattached: false,
        applicationsCount: 1,
        interviewsCount: 0,
        offersCount: 0,
        interviewRatePercent: 0,
      },
      {
        documentId: null,
        label: "Unattached / No Resume",
        language: null,
        isUnattached: true,
        applicationsCount: 1,
        interviewsCount: 0,
        offersCount: 0,
        interviewRatePercent: 0,
      },
    ]);

    // Referral vs Direct (app1 + app2 referral => 2/2 = 100%; app3 + app4 direct => 0/2 = 0%; lift = +100)
    expect(analytics.referralBreakdown).toEqual({
      referral: {
        totalApplied: 2,
        interviewsCount: 2,
        offersCount: 1,
        interviewRatePercent: 100,
      },
      direct: {
        totalApplied: 2,
        interviewsCount: 0,
        offersCount: 0,
        interviewRatePercent: 0,
      },
      referralLiftPoints: 100,
    });

    // Match score tiers
    expect(analytics.matchScoreCorrelation).toEqual({
      tiers: [
        {
          tierKey: "LOW",
          label: "Low Match",
          rangeLabel: "< 50%",
          applicationsCount: 1,
          interviewsCount: 0,
          offersCount: 0,
          interviewRatePercent: 0,
        },
        {
          tierKey: "MEDIUM",
          label: "Moderate Match",
          rangeLabel: "50–74%",
          applicationsCount: 1,
          interviewsCount: 1,
          offersCount: 0,
          interviewRatePercent: 100,
        },
        {
          tierKey: "HIGH",
          label: "Strong Match",
          rangeLabel: "75–100%",
          applicationsCount: 1,
          interviewsCount: 1,
          offersCount: 1,
          interviewRatePercent: 100,
        },
      ],
      analyzedAppliedCount: 3,
      unanalyzedAppliedCount: 1,
    });

    // Bottlenecks: APPLIED (FullStack Direct Co: 13d, Cover Only Co: 3d => avg 8d, max 13d), SCREENING (6d)
    expect(analytics.stageBottlenecks).toEqual([
      {
        status: "APPLIED",
        label: "Applied",
        activeCount: 2,
        avgDaysInStage: 8,
        maxDaysInStage: 13,
        longestCompanyName: "FullStack Direct Co",
      },
      {
        status: "SCREENING",
        label: "Screening",
        activeCount: 1,
        avgDaysInStage: 6,
        maxDaysInStage: 6,
        longestCompanyName: "Backend Screen Co",
      },
      {
        status: "TECHNICAL_INTERVIEW",
        label: "Technical Interview",
        activeCount: 0,
        avgDaysInStage: null,
        maxDaysInStage: null,
        longestCompanyName: null,
      },
      {
        status: "FINAL_ROUND",
        label: "Final Round",
        activeCount: 0,
        avgDaysInStage: null,
        maxDaysInStage: null,
        longestCompanyName: null,
      },
    ]);
  });

  it("enforces strict multi-tenant userId isolation", async () => {
    const userA = await createTestUser("analytics-tenant-a");
    const userB = await createTestUser("analytics-tenant-b");
    const storage = createTestStorage();

    const now = new Date("2026-12-03T12:00:00.000Z");

    await createApplication(userA, {
      companyName: "User A Co",
      roleTitle: "Backend Engineer",
      status: "APPLIED",
      appliedDate: "2026-11-25",
    });

    // User B data that must never appear in User A's analytics
    const appB = await createApplication(userB, {
      companyName: "Secret User B Co",
      roleTitle: "Principal Engineer",
      status: "OFFER",
      appliedDate: "2026-11-20",
    });
    const resumeB = await uploadDocument(
      userB,
      { label: "User B Confidential CV", docType: "RESUME", language: "EN" },
      {
        originalFileName: "secret-b.pdf",
        mimeType: "application/pdf",
        buffer: createValidPdfBuffer(),
      },
      { storage },
    );
    await attachDocumentToApplication(userB, {
      applicationId: appB.id,
      documentId: resumeB.id,
    });
    const referralB = await createContact(userB, {
      fullName: "Secret Referrer B",
      companyName: "Secret User B Co",
      relationship: "REFERRAL",
    });
    await linkContactToApplication(userB, appB.id, referralB.id);
    await createEvent(userB, {
      applicationId: appB.id,
      eventType: "RECRUITER_SCREEN",
      title: "Secret screen",
      eventDate: new Date("2026-11-22T12:00:00.000Z"),
    });
    await db.insert(applicationTailoring).values({
      applicationId: appB.id,
      userId: userB,
      matchScore: 95,
      extractedKeywords: ["Rust"],
      matchedSkills: ["Rust"],
      missingSkills: [],
      recommendedBulletIds: [],
    });

    const analyticsA = await getSearchAnalytics(userA, { range: "all", now });

    expect(analyticsA.summary).toEqual({
      totalTrackedInRange: 1,
      totalApplied: 1,
      interviewsReachedCount: 0,
      offersReachedCount: 0,
      interviewRatePercent: 0,
      offerRatePercent: 0,
      avgDaysToFirstResponse: null,
      responseSampleSize: 0,
    });
    expect(analyticsA.referralBreakdown.referral.totalApplied).toBe(0);
    expect(analyticsA.matchScoreCorrelation.analyzedAppliedCount).toBe(0);
    expect(analyticsA.resumePerformance.map((r) => r.label)).toEqual([
      "Unattached / No Resume",
    ]);
    expect(analyticsA.weeklyVelocity[10]?.interviewsScheduled).toBe(0);
  });
});
