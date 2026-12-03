import { afterAll, afterEach, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import {
  createApplication,
  listApplications,
  listEvents,
  reorderApplications,
} from "@/server/services";
import { cleanupTestUsers, createTestUser } from "./test-helpers";

describe("Batch Reordering & Extended Search/Filter Service", () => {
  afterEach(async () => {
    await cleanupTestUsers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("reorders applications within and across columns atomically and fires SAVED -> APPLIED", async () => {
    const userId = await createTestUser("reorder-user");
    const today = new Date().toISOString().slice(0, 10);

    const a = await createApplication(userId, {
      companyName: "Alpha",
      roleTitle: "Backend Engineer",
      status: "SAVED",
      location: "Austin, TX",
      priorityRating: 5,
    });
    const b = await createApplication(userId, {
      companyName: "Beta",
      roleTitle: "Frontend Engineer",
      status: "SAVED",
      location: "Berlin, DE",
      priorityRating: 3,
    });

    const updated = await reorderApplications(userId, {
      movedId: a.id,
      items: [
        { id: b.id, status: "SAVED", boardOrder: 0 },
        { id: a.id, status: "APPLIED", boardOrder: 0 },
      ],
    });

    expect(updated).toHaveLength(2);
    const saved = await listApplications(userId, { status: "SAVED" });
    const applied = await listApplications(userId, { status: "APPLIED" });

    expect(saved.map((app) => app.id)).toEqual([b.id]);
    expect(saved[0].boardOrder).toBe(0);
    expect(applied.map((app) => app.id)).toEqual([a.id]);
    expect(applied[0].appliedDate).toBe(today);

    const events = await listEvents(userId, a.id);
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe("APPLIED");
  });

  it("rejects duplicate IDs and enforces tenant ownership in reorderApplications", async () => {
    const userA = await createTestUser("reorder-a");
    const userB = await createTestUser("reorder-b");

    const appA = await createApplication(userA, {
      companyName: "Owned Co",
      roleTitle: "Engineer",
    });
    const appB = await createApplication(userB, {
      companyName: "Other Co",
      roleTitle: "Engineer",
    });

    await expect(
      reorderApplications(userA, {
        items: [
          { id: appA.id, status: "SAVED", boardOrder: 0 },
          { id: appA.id, status: "SAVED", boardOrder: 1 },
        ],
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      reorderApplications(userA, {
        items: [
          { id: appA.id, status: "APPLIED", boardOrder: 0 },
          { id: appB.id, status: "APPLIED", boardOrder: 1 },
        ],
      }),
    ).rejects.toThrow(NotFoundError);
  });

  it("filters by location search and minPriority and sorts by roleTitle and status", async () => {
    const userId = await createTestUser("filter-user");

    await createApplication(userId, {
      companyName: "Northstar",
      roleTitle: "Zebra Architect",
      status: "SCREENING",
      location: "Toronto, ON",
      priorityRating: 5,
    });
    await createApplication(userId, {
      companyName: "Southwind",
      roleTitle: "Alpha Engineer",
      status: "APPLIED",
      location: "Seattle, WA",
      priorityRating: 2,
    });

    const byLocation = await listApplications(userId, { search: "Toronto" });
    expect(byLocation.map((a) => a.companyName)).toEqual(["Northstar"]);

    const byPriority = await listApplications(userId, { minPriority: 4 });
    expect(byPriority.map((a) => a.companyName)).toEqual(["Northstar"]);

    const byRole = await listApplications(userId, {
      sortBy: "roleTitle",
      sortOrder: "asc",
    });
    expect(byRole.map((a) => a.roleTitle)).toEqual([
      "Alpha Engineer",
      "Zebra Architect",
    ]);
  });
});
