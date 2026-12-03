import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { createApplication, getDashboardMetrics } from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("KPI Metrics Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("returns zeroes when a user has no applications", async () => {
    const userId = await createTestUser("metrics-empty");
    const metrics = await getDashboardMetrics(userId, "2026-12-03");

    expect(metrics).toEqual({
      activeApplications: 0,
      interviewsInProgress: 0,
      followUpsDue: 0,
      responseRatePercent: 0,
      totalSubmitted: 0,
      totalApplications: 0,
    });
  });

  it("computes accurate KPI counts and response rate across mixed statuses", async () => {
    const userId = await createTestUser("metrics-mixed");
    const asOfDate = "2026-12-03";

    // 2 SAVED (not submitted, not active; 1 has overdue follow-up so counts in followUpsDue)
    await createApplication(userId, {
      companyName: "Saved One",
      roleTitle: "SWE",
      status: "SAVED",
      nextFollowUpDate: "2026-12-01",
    });
    await createApplication(userId, {
      companyName: "Saved Two",
      roleTitle: "SWE",
      status: "SAVED",
      nextFollowUpDate: "2026-12-10",
    });

    // 2 APPLIED (active, submitted, not responded; 1 due today)
    await createApplication(userId, {
      companyName: "Applied One",
      roleTitle: "SWE",
      status: "APPLIED",
      nextFollowUpDate: "2026-12-03",
    });
    await createApplication(userId, {
      companyName: "Applied Two",
      roleTitle: "SWE",
      status: "APPLIED",
      nextFollowUpDate: "2026-12-08",
    });

    // 3 Interview stages (active, submitted, responded, interviewsInProgress; 1 overdue)
    await createApplication(userId, {
      companyName: "Screen Co",
      roleTitle: "SWE",
      status: "SCREENING",
      nextFollowUpDate: "2026-12-02",
    });
    await createApplication(userId, {
      companyName: "Tech Co",
      roleTitle: "SWE",
      status: "TECHNICAL_INTERVIEW",
    });
    await createApplication(userId, {
      companyName: "Final Co",
      roleTitle: "SWE",
      status: "FINAL_ROUND",
    });

    // 1 OFFER (active, submitted, responded; closed for followUpsDue)
    await createApplication(userId, {
      companyName: "Offer Co",
      roleTitle: "SWE",
      status: "OFFER",
      nextFollowUpDate: "2026-12-01",
    });

    // 1 REJECTED (submitted, responded; closed for active & followUpsDue)
    await createApplication(userId, {
      companyName: "Rejected Co",
      roleTitle: "SWE",
      status: "REJECTED",
      nextFollowUpDate: "2026-12-01",
    });

    // 1 GHOSTED (submitted, NOT responded; closed for active & followUpsDue)
    await createApplication(userId, {
      companyName: "Ghosted Co",
      roleTitle: "SWE",
      status: "GHOSTED",
      nextFollowUpDate: "2026-12-01",
    });

    const metrics = await getDashboardMetrics(userId, asOfDate);

    expect(metrics).toEqual({
      totalApplications: 10,
      activeApplications: 6, // 2 APPLIED + 1 SCREENING + 1 TECH + 1 FINAL + 1 OFFER
      interviewsInProgress: 3, // SCREENING + TECH + FINAL
      followUpsDue: 3, // Saved One (12-01) + Applied One (12-03) + Screen Co (12-02)
      totalSubmitted: 8, // 10 total - 2 SAVED
      responseRatePercent: 63, // round(5 / 8 * 100)
    });
  });
});
