import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockPollDueWatchers = vi.fn();

vi.mock("@/server/services/watcher.service", () => ({
  pollDueWatchers: (...args: unknown[]) => mockPollDueWatchers(...args),
}));

import { POST } from "@/app/api/cron/poll-watchers/route";

describe("Cron Poll Watchers Auth Boundary (POST /api/cron/poll-watchers)", () => {
  const originalCronSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    mockPollDueWatchers.mockReset();
    mockPollDueWatchers.mockResolvedValue({
      polledCount: 2,
      newJobsCount: 5,
      errorCount: 0,
    });
  });

  afterEach(() => {
    if (originalCronSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalCronSecret;
    }
  });

  it("fails closed with 503 when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;

    const req = new NextRequest("http://localhost:3000/api/cron/poll-watchers", {
      method: "POST",
      headers: { authorization: "Bearer some-arbitrary-token-1234" },
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Cron worker not configured" });
    expect(mockPollDueWatchers).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when CRON_SECRET is shorter than 16 characters", async () => {
    process.env.CRON_SECRET = "too-short-15chr";

    const req = new NextRequest("http://localhost:3000/api/cron/poll-watchers", {
      method: "POST",
      headers: { authorization: "Bearer too-short-15chr" },
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    expect(mockPollDueWatchers).not.toHaveBeenCalled();
  });

  it("returns 401 when Authorization header is missing, non-Bearer, or invalid", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";

    const missingHeaderReq = new NextRequest(
      "http://localhost:3000/api/cron/poll-watchers",
      { method: "POST" },
    );
    expect((await POST(missingHeaderReq)).status).toBe(401);

    const basicHeaderReq = new NextRequest(
      "http://localhost:3000/api/cron/poll-watchers",
      {
        method: "POST",
        headers: { authorization: "Basic c2VjcmV0OnRva2Vu" },
      },
    );
    expect((await POST(basicHeaderReq)).status).toBe(401);

    const wrongLengthReq = new NextRequest(
      "http://localhost:3000/api/cron/poll-watchers",
      {
        method: "POST",
        headers: { authorization: "Bearer wrong-short" },
      },
    );
    expect((await POST(wrongLengthReq)).status).toBe(401);
    expect(mockPollDueWatchers).not.toHaveBeenCalled();
  });

  it("executes pollDueWatchers and returns 200 summary when Bearer token matches CRON_SECRET", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token-123456";

    const req = new NextRequest("http://localhost:3000/api/cron/poll-watchers", {
      method: "POST",
      headers: {
        authorization: "Bearer super-secret-cron-token-123456",
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      polledCount: 2,
      newJobsCount: 5,
      errorCount: 0,
    });
    expect(mockPollDueWatchers).toHaveBeenCalledTimes(1);
  });
});
