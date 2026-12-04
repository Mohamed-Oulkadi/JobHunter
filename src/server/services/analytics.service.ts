import { and, eq } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import {
  applicationContacts,
  applicationDocuments,
  applicationEvents,
  applicationTailoring,
  contacts,
  documents,
  jobApplications,
  type ApplicationEventType,
  type ApplicationStatus,
} from "@/db/schema";
import {
  analyticsOptionsSchema,
  type AnalyticsRange,
} from "@/lib/validations/analytics.schema";
import { parseWithSchema } from "@/lib/validations/common";
import { ValidationError } from "@/server/errors";
import type { ServiceDeps } from "./helpers";

const MS_PER_DAY = 86_400_000;

const RANGE_DAYS: Record<Exclude<AnalyticsRange, "all">, number> = {
  "30d": 30,
  "90d": 90,
  "365d": 365,
};

const RESPONSE_EVENT_TYPES = new Set<ApplicationEventType>([
  "RECRUITER_SCREEN",
  "TECHNICAL_TEST",
  "INTERVIEW",
  "OFFER",
  "REJECTION",
]);

const INTERVIEW_SCHEDULED_EVENT_TYPES = new Set<ApplicationEventType>([
  "RECRUITER_SCREEN",
  "TECHNICAL_TEST",
  "INTERVIEW",
]);

const STATUS_STAGE_RANK: Record<ApplicationStatus, number> = {
  SAVED: 0,
  APPLIED: 1,
  REJECTED: 1,
  GHOSTED: 1,
  SCREENING: 2,
  TECHNICAL_INTERVIEW: 3,
  FINAL_ROUND: 4,
  OFFER: 5,
};

const EVENT_STAGE_RANK: Partial<Record<ApplicationEventType, number>> = {
  RECRUITER_SCREEN: 2,
  TECHNICAL_TEST: 3,
  INTERVIEW: 3,
  OFFER: 5,
};

const FUNNEL_STAGE_DEFINITIONS = [
  { key: "SAVED", label: "Saved", minRank: 0 },
  { key: "APPLIED", label: "Applied", minRank: 1 },
  { key: "SCREENING", label: "Screening", minRank: 2 },
  { key: "TECHNICAL_INTERVIEW", label: "Technical Interview", minRank: 3 },
  { key: "FINAL_ROUND", label: "Final Round", minRank: 4 },
  { key: "OFFER", label: "Offer", minRank: 5 },
] as const;

const ACTIVE_BOTTLENECK_STAGES = [
  { status: "APPLIED", label: "Applied" },
  { status: "SCREENING", label: "Screening" },
  { status: "TECHNICAL_INTERVIEW", label: "Technical Interview" },
  { status: "FINAL_ROUND", label: "Final Round" },
] as const;

const MATCH_SCORE_TIER_DEFINITIONS = [
  { tierKey: "LOW", label: "Low Match", rangeLabel: "< 50%" },
  { tierKey: "MEDIUM", label: "Moderate Match", rangeLabel: "50–74%" },
  { tierKey: "HIGH", label: "Strong Match", rangeLabel: "75–100%" },
] as const;

const UTC_SHORT_MONTH_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export type AnalyticsFunnelStageKey =
  (typeof FUNNEL_STAGE_DEFINITIONS)[number]["key"];
export type ActiveBottleneckStatus =
  (typeof ACTIVE_BOTTLENECK_STAGES)[number]["status"];
export type MatchScoreTierKey =
  (typeof MATCH_SCORE_TIER_DEFINITIONS)[number]["tierKey"];

export interface AnalyticsFunnelStage {
  key: AnalyticsFunnelStageKey;
  label: string;
  count: number;
  conversionFromPreviousPercent: number;
  conversionFromAppliedPercent: number;
}

export interface WeeklyVelocityBucket {
  weekStart: string;
  weekEnd: string;
  label: string;
  applicationsSubmitted: number;
  interviewsScheduled: number;
}

export interface ResumePerformanceRow {
  documentId: string | null;
  label: string;
  language: string | null;
  isUnattached: boolean;
  applicationsCount: number;
  interviewsCount: number;
  offersCount: number;
  interviewRatePercent: number;
}

export interface ChannelCohortStats {
  totalApplied: number;
  interviewsCount: number;
  offersCount: number;
  interviewRatePercent: number;
}

export interface MatchScoreTierRow {
  tierKey: MatchScoreTierKey;
  label: string;
  rangeLabel: string;
  applicationsCount: number;
  interviewsCount: number;
  offersCount: number;
  interviewRatePercent: number;
}

export interface StageBottleneckRow {
  status: ActiveBottleneckStatus;
  label: string;
  activeCount: number;
  avgDaysInStage: number | null;
  maxDaysInStage: number | null;
  longestCompanyName: string | null;
}

export interface SearchAnalytics {
  range: AnalyticsRange;
  asOfDate: string;
  cutoffDate: string | null;
  summary: {
    totalTrackedInRange: number;
    totalApplied: number;
    interviewsReachedCount: number;
    offersReachedCount: number;
    interviewRatePercent: number;
    offerRatePercent: number;
    avgDaysToFirstResponse: number | null;
    responseSampleSize: number;
  };
  funnel: {
    stages: AnalyticsFunnelStage[];
    rejectedCount: number;
    ghostedCount: number;
  };
  weeklyVelocity: WeeklyVelocityBucket[];
  resumePerformance: ResumePerformanceRow[];
  referralBreakdown: {
    referral: ChannelCohortStats;
    direct: ChannelCohortStats;
    referralLiftPoints: number | null;
  };
  matchScoreCorrelation: {
    tiers: MatchScoreTierRow[];
    analyzedAppliedCount: number;
    unanalyzedAppliedCount: number;
  };
  stageBottlenecks: StageBottleneckRow[];
}

interface AnalyzedApplication {
  id: string;
  companyName: string;
  status: ApplicationStatus;
  appliedDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  anchorDate: string;
  isApplied: boolean;
  reachedRank: number;
}

function toUtcIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseUtcMidnightMs(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00.000Z`);
}

function addUtcDaysIso(isoDate: string, deltaDays: number): string {
  const date = new Date(parseUtcMidnightMs(isoDate));
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return toUtcIsoDate(date);
}

function toPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  return Math.round((numerator / denominator) * 100);
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeCohortStats(apps: AnalyzedApplication[]): ChannelCohortStats {
  const totalApplied = apps.length;
  const interviewsCount = apps.filter((app) => app.reachedRank >= 2).length;
  const offersCount = apps.filter((app) => app.reachedRank >= 5).length;

  return {
    totalApplied,
    interviewsCount,
    offersCount,
    interviewRatePercent: toPercent(interviewsCount, totalApplied),
  };
}

function classifyMatchScoreTier(score: number): MatchScoreTierKey {
  if (score < 50) return "LOW";
  if (score <= 74) return "MEDIUM";
  return "HIGH";
}

function buildWeeklyVelocityBuckets(
  nowIso: string,
  submittedDates: string[],
  interviewEventDates: string[],
): WeeklyVelocityBucket[] {
  const nowDate = new Date(parseUtcMidnightMs(nowIso));
  const daysSinceMonday = (nowDate.getUTCDay() + 6) % 7;
  const currentWeekMonday = addUtcDaysIso(nowIso, -daysSinceMonday);

  const buckets: WeeklyVelocityBucket[] = [];
  for (let weeksAgo = 11; weeksAgo >= 0; weeksAgo -= 1) {
    const weekStart = addUtcDaysIso(currentWeekMonday, -weeksAgo * 7);
    const weekEnd = addUtcDaysIso(weekStart, 6);
    const label = UTC_SHORT_MONTH_FORMATTER.format(
      new Date(parseUtcMidnightMs(weekStart)),
    );
    buckets.push({
      weekStart,
      weekEnd,
      label,
      applicationsSubmitted: 0,
      interviewsScheduled: 0,
    });
  }

  for (const date of submittedDates) {
    const bucket = buckets.find(
      (b) => date >= b.weekStart && date <= b.weekEnd,
    );
    if (bucket) {
      bucket.applicationsSubmitted += 1;
    }
  }

  for (const date of interviewEventDates) {
    const bucket = buckets.find(
      (b) => date >= b.weekStart && date <= b.weekEnd,
    );
    if (bucket) {
      bucket.interviewsScheduled += 1;
    }
  }

  return buckets;
}

/**
 * Computes search funnel KPIs, 12-week velocity, resume/referral attribution,
 * match-score correlation, and active stage bottlenecks strictly scoped to userId.
 */
export async function getSearchAnalytics(
  userId: string,
  options: { range?: AnalyticsRange; now?: Date } = {},
  deps: ServiceDeps = {},
): Promise<SearchAnalytics> {
  const db = deps.db ?? defaultDb;
  const parsedOptions = parseWithSchema(analyticsOptionsSchema, {
    range: options.range,
  });
  const range = parsedOptions.range;
  const now = options.now ?? new Date();

  if (Number.isNaN(now.getTime())) {
    throw new ValidationError("Invalid reference timestamp for analytics.");
  }

  const asOfDate = toUtcIsoDate(now);
  const cutoffDate =
    range === "all" ? null : addUtcDaysIso(asOfDate, -RANGE_DAYS[range]);

  const [
    applicationRows,
    eventRows,
    resumeDocuments,
    resumeLinkRows,
    tailoringRows,
    referralLinkRows,
  ] = await Promise.all([
    db
      .select({
        id: jobApplications.id,
        companyName: jobApplications.companyName,
        status: jobApplications.status,
        appliedDate: jobApplications.appliedDate,
        createdAt: jobApplications.createdAt,
        updatedAt: jobApplications.updatedAt,
      })
      .from(jobApplications)
      .where(eq(jobApplications.userId, userId)),

    db
      .select({
        applicationId: applicationEvents.applicationId,
        eventType: applicationEvents.eventType,
        eventDate: applicationEvents.eventDate,
      })
      .from(applicationEvents)
      .innerJoin(
        jobApplications,
        eq(applicationEvents.applicationId, jobApplications.id),
      )
      .where(eq(jobApplications.userId, userId)),

    db
      .select({
        id: documents.id,
        label: documents.label,
        language: documents.language,
      })
      .from(documents)
      .where(and(eq(documents.userId, userId), eq(documents.docType, "RESUME"))),

    db
      .select({
        applicationId: applicationDocuments.applicationId,
        documentId: applicationDocuments.documentId,
      })
      .from(applicationDocuments)
      .innerJoin(
        jobApplications,
        eq(applicationDocuments.applicationId, jobApplications.id),
      )
      .innerJoin(
        documents,
        eq(applicationDocuments.documentId, documents.id),
      )
      .where(
        and(
          eq(jobApplications.userId, userId),
          eq(documents.userId, userId),
          eq(documents.docType, "RESUME"),
        ),
      ),

    db
      .select({
        applicationId: applicationTailoring.applicationId,
        matchScore: applicationTailoring.matchScore,
      })
      .from(applicationTailoring)
      .where(eq(applicationTailoring.userId, userId)),

    db
      .select({
        applicationId: applicationContacts.applicationId,
      })
      .from(applicationContacts)
      .innerJoin(
        jobApplications,
        eq(applicationContacts.applicationId, jobApplications.id),
      )
      .innerJoin(
        contacts,
        eq(applicationContacts.contactId, contacts.id),
      )
      .where(
        and(
          eq(jobApplications.userId, userId),
          eq(contacts.userId, userId),
          eq(contacts.relationship, "REFERRAL"),
        ),
      ),
  ]);

  // Index events by applicationId
  const eventsByAppId = new Map<
    string,
    Array<{ eventType: ApplicationEventType; eventDate: Date }>
  >();
  for (const row of eventRows) {
    const existing = eventsByAppId.get(row.applicationId);
    if (existing) {
      existing.push({ eventType: row.eventType, eventDate: row.eventDate });
    } else {
      eventsByAppId.set(row.applicationId, [
        { eventType: row.eventType, eventDate: row.eventDate },
      ]);
    }
  }

  // Index attached resume IDs, match scores, and referral presence per applicationId
  const resumeIdsByAppId = new Map<string, Set<string>>();
  for (const link of resumeLinkRows) {
    const existing = resumeIdsByAppId.get(link.applicationId);
    if (existing) {
      existing.add(link.documentId);
    } else {
      resumeIdsByAppId.set(link.applicationId, new Set([link.documentId]));
    }
  }

  const matchScoreByAppId = new Map<string, number>();
  for (const row of tailoringRows) {
    matchScoreByAppId.set(row.applicationId, row.matchScore);
  }

  const referralAppIds = new Set<string>(
    referralLinkRows.map((link) => link.applicationId),
  );

  // Annotate applications with cohort date & cumulative reached stage rank
  const analyzedApps: AnalyzedApplication[] = applicationRows.map((app) => {
    const isApplied = app.status !== "SAVED" || app.appliedDate !== null;
    const baseRank = Math.max(
      STATUS_STAGE_RANK[app.status],
      isApplied ? 1 : 0,
    );
    const appEvents = eventsByAppId.get(app.id) ?? [];
    let maxEventRank = 0;
    for (const ev of appEvents) {
      const evRank = EVENT_STAGE_RANK[ev.eventType] ?? 0;
      if (evRank > maxEventRank) {
        maxEventRank = evRank;
      }
    }

    return {
      ...app,
      anchorDate: app.appliedDate ?? toUtcIsoDate(app.createdAt),
      isApplied,
      reachedRank: Math.max(baseRank, maxEventRank),
    };
  });

  const inRangeApps = analyzedApps.filter((app) => {
    if (cutoffDate === null) {
      return true;
    }
    return app.anchorDate >= cutoffDate && app.anchorDate <= asOfDate;
  });

  const inRangeApplied = inRangeApps.filter((app) => app.isApplied);
  const totalApplied = inRangeApplied.length;

  // Summary KPIs & Cumulative Funnel
  const interviewsReachedCount = inRangeApplied.filter(
    (app) => app.reachedRank >= 2,
  ).length;
  const offersReachedCount = inRangeApplied.filter(
    (app) => app.reachedRank >= 5,
  ).length;

  let responseDaysTotal = 0;
  let responseSampleSize = 0;
  for (const app of inRangeApplied) {
    if (!app.appliedDate) {
      continue;
    }
    const appEvents = eventsByAppId.get(app.id) ?? [];
    let earliestResponseDate: string | null = null;
    for (const ev of appEvents) {
      if (!RESPONSE_EVENT_TYPES.has(ev.eventType)) {
        continue;
      }
      const evIso = toUtcIsoDate(ev.eventDate);
      if (earliestResponseDate === null || evIso < earliestResponseDate) {
        earliestResponseDate = evIso;
      }
    }

    if (earliestResponseDate !== null) {
      const diffDays =
        (parseUtcMidnightMs(earliestResponseDate) -
          parseUtcMidnightMs(app.appliedDate)) /
        MS_PER_DAY;
      responseDaysTotal += Math.max(0, diffDays);
      responseSampleSize += 1;
    }
  }

  const avgDaysToFirstResponse =
    responseSampleSize === 0
      ? null
      : roundOneDecimal(responseDaysTotal / responseSampleSize);

  let previousStageCount = inRangeApps.length;
  const funnelStages: AnalyticsFunnelStage[] = FUNNEL_STAGE_DEFINITIONS.map(
    (stageDef, index) => {
      const count =
        stageDef.key === "SAVED"
          ? inRangeApps.length
          : inRangeApplied.filter((app) => app.reachedRank >= stageDef.minRank)
              .length;

      const conversionFromPreviousPercent =
        index === 0
          ? count > 0
            ? 100
            : 0
          : toPercent(count, previousStageCount);

      const conversionFromAppliedPercent =
        stageDef.key === "SAVED"
          ? count > 0
            ? 100
            : 0
          : toPercent(count, totalApplied);

      previousStageCount = count;

      return {
        key: stageDef.key,
        label: stageDef.label,
        count,
        conversionFromPreviousPercent,
        conversionFromAppliedPercent,
      };
    },
  );

  const rejectedCount = inRangeApps.filter(
    (app) => app.status === "REJECTED",
  ).length;
  const ghostedCount = inRangeApps.filter(
    (app) => app.status === "GHOSTED",
  ).length;

  // 12-week velocity anchored to `now`
  const submittedDates = applicationRows
    .map((app) => app.appliedDate)
    .filter((d): d is string => d !== null);
  const interviewEventDates = eventRows
    .filter((ev) => INTERVIEW_SCHEDULED_EVENT_TYPES.has(ev.eventType))
    .map((ev) => toUtcIsoDate(ev.eventDate));

  const weeklyVelocity = buildWeeklyVelocityBuckets(
    asOfDate,
    submittedDates,
    interviewEventDates,
  );

  // Resume version attribution
  const resumePerformanceRows: ResumePerformanceRow[] = resumeDocuments
    .map((doc) => {
      const matchingApps = inRangeApplied.filter((app) =>
        resumeIdsByAppId.get(app.id)?.has(doc.id),
      );
      const { totalApplied: applicationsCount, ...cohortRest } =
        computeCohortStats(matchingApps);
      return {
        documentId: doc.id,
        label: doc.label,
        language: doc.language,
        isUnattached: false,
        applicationsCount,
        ...cohortRest,
      };
    })
    .sort(
      (a, b) =>
        b.applicationsCount - a.applicationsCount ||
        b.interviewRatePercent - a.interviewRatePercent ||
        a.label.localeCompare(b.label),
    );

  const unattachedAppliedApps = inRangeApplied.filter((app) => {
    const attachedIds = resumeIdsByAppId.get(app.id);
    return !attachedIds || attachedIds.size === 0;
  });

  const {
    totalApplied: unattachedApplicationsCount,
    ...unattachedCohortRest
  } = computeCohortStats(unattachedAppliedApps);

  const resumePerformance: ResumePerformanceRow[] = [
    ...resumePerformanceRows,
    {
      documentId: null,
      label: "Unattached / No Resume",
      language: null,
      isUnattached: true,
      applicationsCount: unattachedApplicationsCount,
      ...unattachedCohortRest,
    },
  ];

  // Referral vs Direct attribution
  const referralApps = inRangeApplied.filter((app) =>
    referralAppIds.has(app.id),
  );
  const directApps = inRangeApplied.filter(
    (app) => !referralAppIds.has(app.id),
  );
  const referralStats = computeCohortStats(referralApps);
  const directStats = computeCohortStats(directApps);
  const referralLiftPoints =
    referralStats.totalApplied > 0 && directStats.totalApplied > 0
      ? referralStats.interviewRatePercent - directStats.interviewRatePercent
      : null;

  // Match score tier correlation
  const appsByTier = new Map<MatchScoreTierKey, AnalyzedApplication[]>([
    ["LOW", []],
    ["MEDIUM", []],
    ["HIGH", []],
  ]);
  let analyzedAppliedCount = 0;
  for (const app of inRangeApplied) {
    const score = matchScoreByAppId.get(app.id);
    if (score === undefined) {
      continue;
    }
    analyzedAppliedCount += 1;
    appsByTier.get(classifyMatchScoreTier(score))?.push(app);
  }

  const matchScoreTiers: MatchScoreTierRow[] = MATCH_SCORE_TIER_DEFINITIONS.map(
    (tierDef) => {
      const apps = appsByTier.get(tierDef.tierKey) ?? [];
      const { totalApplied: applicationsCount, ...cohortRest } =
        computeCohortStats(apps);
      return {
        tierKey: tierDef.tierKey,
        label: tierDef.label,
        rangeLabel: tierDef.rangeLabel,
        applicationsCount,
        ...cohortRest,
      };
    },
  );

  // Active stage bottlenecks
  const nowMs = now.getTime();
  const asOfMidnightMs = parseUtcMidnightMs(asOfDate);
  const stageBottlenecks: StageBottleneckRow[] = ACTIVE_BOTTLENECK_STAGES.map(
    (stage) => {
      const stageApps = inRangeApps.filter(
        (app) => app.status === stage.status,
      );
      if (stageApps.length === 0) {
        return {
          status: stage.status,
          label: stage.label,
          activeCount: 0,
          avgDaysInStage: null,
          maxDaysInStage: null,
          longestCompanyName: null,
        };
      }

      let totalDays = 0;
      let maxDays = -1;
      let longestCompanyName: string | null = null;

      for (const app of stageApps) {
        const elapsedDays =
          stage.status === "APPLIED" && app.appliedDate
            ? Math.max(
                0,
                (asOfMidnightMs - parseUtcMidnightMs(app.appliedDate)) /
                  MS_PER_DAY,
              )
            : Math.max(0, (nowMs - app.updatedAt.getTime()) / MS_PER_DAY);
        totalDays += elapsedDays;
        if (elapsedDays > maxDays) {
          maxDays = elapsedDays;
          longestCompanyName = app.companyName;
        }
      }

      return {
        status: stage.status,
        label: stage.label,
        activeCount: stageApps.length,
        avgDaysInStage: roundOneDecimal(totalDays / stageApps.length),
        maxDaysInStage: roundOneDecimal(maxDays),
        longestCompanyName,
      };
    },
  );

  return {
    range,
    asOfDate,
    cutoffDate,
    summary: {
      totalTrackedInRange: inRangeApps.length,
      totalApplied,
      interviewsReachedCount,
      offersReachedCount,
      interviewRatePercent: toPercent(interviewsReachedCount, totalApplied),
      offerRatePercent: toPercent(offersReachedCount, totalApplied),
      avgDaysToFirstResponse,
      responseSampleSize,
    },
    funnel: {
      stages: funnelStages,
      rejectedCount,
      ghostedCount,
    },
    weeklyVelocity,
    resumePerformance,
    referralBreakdown: {
      referral: referralStats,
      direct: directStats,
      referralLiftPoints,
    },
    matchScoreCorrelation: {
      tiers: matchScoreTiers,
      analyzedAppliedCount,
      unanalyzedAppliedCount: totalApplied - analyzedAppliedCount,
    },
    stageBottlenecks,
  };
}
