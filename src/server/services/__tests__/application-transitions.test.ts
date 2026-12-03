import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import {
  createApplication,
  getApplicationById,
  listApplications,
  listEvents,
  moveApplication,
  updateApplication,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("Application Status Transitions & Kanban Ordering", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("sets appliedDate and inserts an APPLIED event atomically when moving SAVED -> APPLIED", async () => {
    const userId = await createTestUser("transition-move");
    const today = new Date().toISOString().slice(0, 10);

    const savedApp = await createApplication(userId, {
      companyName: "Acme Cloud",
      roleTitle: "Platform Engineer",
      status: "SAVED",
      appliedDate: null,
    });

    expect(savedApp.appliedDate).toBeNull();

    const moved = await moveApplication(userId, {
      applicationId: savedApp.id,
      targetStatus: "APPLIED",
      targetOrder: 0,
    });

    expect(moved.status).toBe("APPLIED");
    expect(moved.appliedDate).toBe(today);

    const events = await listEvents(userId, savedApp.id);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("APPLIED");
    expect(events[0].title).toBe("Application submitted");
  });

  it("triggers the same SAVED -> APPLIED side effects on updateApplication and preserves existing appliedDate", async () => {
    const userId = await createTestUser("transition-update");

    const savedApp = await createApplication(userId, {
      companyName: "Orbit Labs",
      roleTitle: "Senior Backend Engineer",
      status: "SAVED",
      appliedDate: "2026-11-15",
    });

    const updated = await updateApplication(userId, savedApp.id, {
      status: "APPLIED",
    });

    expect(updated.status).toBe("APPLIED");
    expect(updated.appliedDate).toBe("2026-11-15");

    const events = await listEvents(userId, savedApp.id);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("APPLIED");

    // Subsequent transition APPLIED -> SCREENING should not create another APPLIED event
    const screening = await moveApplication(userId, {
      applicationId: savedApp.id,
      targetStatus: "SCREENING",
      targetOrder: 0,
    });

    expect(screening.status).toBe("SCREENING");
    expect(screening.appliedDate).toBe("2026-11-15");

    const detail = await getApplicationById(userId, savedApp.id);
    expect(detail?.events).toHaveLength(1);
  });

  it("maintains contiguous boardOrder within columns when reordering cards", async () => {
    const userId = await createTestUser("transition-order");

    const app1 = await createApplication(userId, {
      companyName: "One",
      roleTitle: "Engineer",
      status: "SAVED",
    });
    const app2 = await createApplication(userId, {
      companyName: "Two",
      roleTitle: "Engineer",
      status: "SAVED",
    });
    const app3 = await createApplication(userId, {
      companyName: "Three",
      roleTitle: "Engineer",
      status: "SAVED",
    });

    await moveApplication(userId, {
      applicationId: app1.id,
      targetStatus: "SAVED",
      targetOrder: 2,
    });

    const ordered = await listApplications(userId, {
      status: "SAVED",
      sortBy: "boardOrder",
      sortOrder: "asc",
    });

    expect(ordered.map((a) => a.id)).toEqual([app2.id, app3.id, app1.id]);
    expect(ordered.map((a) => a.boardOrder)).toEqual([0, 1, 2]);
  });
});
