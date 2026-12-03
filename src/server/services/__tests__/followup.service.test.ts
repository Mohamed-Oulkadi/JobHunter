import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { db, pool } from "@/db";
import { jobApplications } from "@/db/schema";
import { NotFoundError } from "@/server/errors";
import {
  createApplication,
  getActionableFollowUps,
  getDashboardMetrics,
  listEvents,
  logFollowUpAndSnooze,
  markApplicationGhosted,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

function isoDateDaysOffset(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function utcDateDaysOffset(days: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

describe("Smart Follow-Up & Stale Application Engine", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("identifies overdue, due today, and stale post-submission apps while excluding SAVED, OFFER, REJECTED, and GHOSTED", async () => {
    const userId = await createTestUser("followup-queue");
    const otherUserId = await createTestUser("followup-other");

    const overdueApp = await createApplication(userId, {
      companyName: "Overdue Co",
      roleTitle: "Backend Engineer",
      status: "APPLIED",
      appliedDate: isoDateDaysOffset(-10),
      nextFollowUpDate: isoDateDaysOffset(-3),
    });

    const dueTodayApp = await createApplication(userId, {
      companyName: "Due Today Co",
      roleTitle: "Product Engineer",
      status: "SCREENING",
      appliedDate: isoDateDaysOffset(-7),
      nextFollowUpDate: isoDateDaysOffset(0),
    });

    const staleApplied = await createApplication(userId, {
      companyName: "Stale Applied Co",
      roleTitle: "Platform Engineer",
      status: "APPLIED",
      appliedDate: isoDateDaysOffset(-15),
      nextFollowUpDate: null,
    });

    const staleInterview = await createApplication(userId, {
      companyName: "Stale Interview Co",
      roleTitle: "Systems Engineer",
      status: "TECHNICAL_INTERVIEW",
      appliedDate: isoDateDaysOffset(-20),
      nextFollowUpDate: null,
    });
    await db
      .update(jobApplications)
      .set({ updatedAt: utcDateDaysOffset(-11) })
      .where(eq(jobApplications.id, staleInterview.id));

    // Should NOT appear in actionable follow-ups:
    await createApplication(userId, {
      companyName: "Fresh Applied",
      roleTitle: "Engineer",
      status: "APPLIED",
      appliedDate: isoDateDaysOffset(-14),
      nextFollowUpDate: null,
    });
    await createApplication(userId, {
      companyName: "Future FollowUp",
      roleTitle: "Engineer",
      status: "APPLIED",
      appliedDate: isoDateDaysOffset(-25),
      nextFollowUpDate: isoDateDaysOffset(3),
    });
    await createApplication(userId, {
      companyName: "Saved Role",
      roleTitle: "Engineer",
      status: "SAVED",
      nextFollowUpDate: isoDateDaysOffset(-5),
    });
    await createApplication(userId, {
      companyName: "Offer Role",
      roleTitle: "Engineer",
      status: "OFFER",
      nextFollowUpDate: isoDateDaysOffset(-1),
    });
    await createApplication(userId, {
      companyName: "Rejected Role",
      roleTitle: "Engineer",
      status: "REJECTED",
      nextFollowUpDate: isoDateDaysOffset(-1),
    });
    await createApplication(userId, {
      companyName: "Ghosted Role",
      roleTitle: "Engineer",
      status: "GHOSTED",
      nextFollowUpDate: null,
    });
    await createApplication(otherUserId, {
      companyName: "Other User Overdue",
      roleTitle: "Engineer",
      status: "APPLIED",
      nextFollowUpDate: isoDateDaysOffset(-4),
    });

    const items = await getActionableFollowUps(userId);
    expect(items.map((item) => item.application.id)).toEqual([
      overdueApp.id,
      dueTodayApp.id,
      staleApplied.id,
      staleInterview.id,
    ]);
    expect(items.map((item) => item.reason)).toEqual([
      "OVERDUE",
      "DUE_TODAY",
      "STALE",
      "STALE",
    ]);
    expect(items[0].daysOverdue).toBe(3);
  });

  it("logs FOLLOW_UP event and snoozes nextFollowUpDate by +7 days atomically", async () => {
    const userId = await createTestUser("followup-snooze");
    const attackerId = await createTestUser("followup-attacker");

    const app = await createApplication(userId, {
      companyName: "Snooze Labs",
      roleTitle: "Senior Engineer",
      status: "APPLIED",
      appliedDate: isoDateDaysOffset(-18),
      nextFollowUpDate: isoDateDaysOffset(-1),
    });

    await expect(
      logFollowUpAndSnooze(attackerId, app.id, "Unauthorized attempt"),
    ).rejects.toThrow(NotFoundError);

    const result = await logFollowUpAndSnooze(
      userId,
      app.id,
      "Sent polite LinkedIn message to hiring manager.",
    );

    const expectedNextDate = isoDateDaysOffset(7);
    expect(result.application.nextFollowUpDate).toBe(expectedNextDate);
    expect(result.event?.eventType).toBe("FOLLOW_UP");
    expect(result.event?.title).toBe("Sent follow-up");

    const events = await listEvents(userId, app.id);
    expect(events).toHaveLength(1);
    expect(events[0].details).toBe(
      "Sent polite LinkedIn message to hiring manager.",
    );

    const remainingQueue = await getActionableFollowUps(userId);
    expect(remainingQueue).toEqual([]);

    const metrics = await getDashboardMetrics(userId);
    expect(metrics.followUpsDue).toBe(0);
  });

  it("marks application as GHOSTED, clears nextFollowUpDate, and logs automated NOTE event", async () => {
    const userId = await createTestUser("followup-ghost");
    const attackerId = await createTestUser("followup-ghost-attacker");

    const app = await createApplication(userId, {
      companyName: "Silent Corp",
      roleTitle: "Full-Stack Developer",
      status: "SCREENING",
      appliedDate: isoDateDaysOffset(-25),
      nextFollowUpDate: isoDateDaysOffset(-4),
    });

    await expect(markApplicationGhosted(attackerId, app.id)).rejects.toThrow(
      NotFoundError,
    );

    const result = await markApplicationGhosted(userId, app.id);
    expect(result.application.status).toBe("GHOSTED");
    expect(result.application.nextFollowUpDate).toBeNull();
    expect(result.event?.eventType).toBe("NOTE");
    expect(result.event?.title).toBe("Marked as ghosted after no response");

    const events = await listEvents(userId, app.id);
    expect(events).toHaveLength(1);
    expect(events[0].title).toBe("Marked as ghosted after no response");

    const remainingQueue = await getActionableFollowUps(userId);
    expect(remainingQueue).toEqual([]);

    const metrics = await getDashboardMetrics(userId);
    expect(metrics.followUpsDue).toBe(0);
  });
});
