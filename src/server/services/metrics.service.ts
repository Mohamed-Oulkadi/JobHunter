import { eq } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import { jobApplications, type ApplicationStatus } from "@/db/schema";
import { isoDateSchema, parseWithSchema } from "@/lib/validations/common";
import { todayIsoDate, type ServiceDeps } from "./helpers";

export interface DashboardMetrics {
  activeApplications: number;
  interviewsInProgress: number;
  followUpsDue: number;
  responseRatePercent: number;
  totalSubmitted: number;
  totalApplications: number;
}

const ACTIVE_STATUSES = new Set<ApplicationStatus>([
  "APPLIED",
  "SCREENING",
  "TECHNICAL_INTERVIEW",
  "FINAL_ROUND",
  "OFFER",
]);

const INTERVIEW_STATUSES = new Set<ApplicationStatus>([
  "SCREENING",
  "TECHNICAL_INTERVIEW",
  "FINAL_ROUND",
]);

const RESPONDED_STATUSES = new Set<ApplicationStatus>([
  "SCREENING",
  "TECHNICAL_INTERVIEW",
  "FINAL_ROUND",
  "OFFER",
  "REJECTED",
]);

const FOLLOW_UP_CLOSED_STATUSES = new Set<ApplicationStatus>([
  "REJECTED",
  "GHOSTED",
  "OFFER",
]);

/**
 * Computes job search KPI metrics strictly scoped to the verified userId.
 */
export async function getDashboardMetrics(
  userId: string,
  asOfDate?: string,
  deps: ServiceDeps = {},
): Promise<DashboardMetrics> {
  const db = deps.db ?? defaultDb;
  const today =
    asOfDate !== undefined ? parseWithSchema(isoDateSchema, asOfDate) : todayIsoDate();

  const rows = await db
    .select({
      status: jobApplications.status,
      nextFollowUpDate: jobApplications.nextFollowUpDate,
    })
    .from(jobApplications)
    .where(eq(jobApplications.userId, userId));

  let activeApplications = 0;
  let interviewsInProgress = 0;
  let followUpsDue = 0;
  let totalSubmitted = 0;
  let respondedCount = 0;

  for (const row of rows) {
    if (ACTIVE_STATUSES.has(row.status)) {
      activeApplications += 1;
    }
    if (INTERVIEW_STATUSES.has(row.status)) {
      interviewsInProgress += 1;
    }
    if (
      row.nextFollowUpDate !== null &&
      row.nextFollowUpDate <= today &&
      !FOLLOW_UP_CLOSED_STATUSES.has(row.status)
    ) {
      followUpsDue += 1;
    }
    if (row.status !== "SAVED") {
      totalSubmitted += 1;
    }
    if (RESPONDED_STATUSES.has(row.status)) {
      respondedCount += 1;
    }
  }

  const responseRatePercent =
    totalSubmitted === 0 ? 0 : Math.round((respondedCount / totalSubmitted) * 100);

  return {
    activeApplications,
    interviewsInProgress,
    followUpsDue,
    responseRatePercent,
    totalSubmitted,
    totalApplications: rows.length,
  };
}
