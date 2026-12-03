import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "./index";
import {
  applicationEvents,
  jobApplications,
  user,
  type ApplicationEventType,
  type ApplicationStatus,
  type WorkMode,
} from "./schema";
import { auth } from "@/lib/auth";

interface SeedApplicationSpec {
  companyName: string;
  roleTitle: string;
  status: ApplicationStatus;
  workMode: WorkMode;
  location: string;
  salaryMin: number;
  salaryMax: number;
  currency: string;
  jobUrl: string;
  jobDescriptionSnapshot: string;
  priorityRating: number;
  appliedDate: string | null;
  nextFollowUpDate: string | null;
  notes: string;
  boardOrder: number;
  events: Array<{
    eventType: ApplicationEventType;
    title: string;
    details: string;
    daysAgo: number;
  }>;
}

function isoDateDaysFromToday(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function dateDaysAgo(daysAgo: number): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date;
}

const DEMO_EMAIL = "demo@example.com";
const DEMO_PASSWORD = "Password123!";
const DEMO_NAME = "Demo Candidate";

function buildSeedApplications(): SeedApplicationSpec[] {
  return [
    {
      companyName: "Stripe",
      roleTitle: "Senior Backend Engineer, Billing Core",
      status: "SAVED",
      workMode: "HYBRID",
      location: "San Francisco, CA",
      salaryMin: 195000,
      salaryMax: 245000,
      currency: "USD",
      jobUrl: "https://stripe.com/jobs/listing/senior-backend-engineer-billing",
      jobDescriptionSnapshot:
        "Design fault-tolerant distributed ledger pipelines, idempotent payment webhooks, and low-latency PostgreSQL data models serving millions of merchants globally.",
      priorityRating: 5,
      appliedDate: null,
      nextFollowUpDate: isoDateDaysFromToday(2),
      notes: "Tailor resume to emphasize idempotency keys and PostgreSQL indexing work.",
      boardOrder: 0,
      events: [
        {
          eventType: "NOTE",
          title: "Role bookmarked for resume tailoring",
          details: "Strong overlap with payment reliability and Postgres throughput tuning.",
          daysAgo: 2,
        },
      ],
    },
    {
      companyName: "Linear",
      roleTitle: "Product Engineer, Sync Engine",
      status: "SAVED",
      workMode: "REMOTE",
      location: "Remote (US/EU)",
      salaryMin: 185000,
      salaryMax: 230000,
      currency: "USD",
      jobUrl: "https://linear.app/careers/product-engineer-sync",
      jobDescriptionSnapshot:
        "Build ultra-responsive local-first client sync, conflict resolution queues, and sub-50ms keyboard-driven workflows in TypeScript and React.",
      priorityRating: 5,
      appliedDate: null,
      nextFollowUpDate: isoDateDaysFromToday(4),
      notes: "Draft short product engineering note highlighting performance profiling.",
      boardOrder: 1,
      events: [],
    },
    {
      companyName: "Vercel",
      roleTitle: "Senior Full-Stack Engineer, Developer Dashboard",
      status: "APPLIED",
      workMode: "REMOTE",
      location: "Remote",
      salaryMin: 180000,
      salaryMax: 225000,
      currency: "USD",
      jobUrl: "https://vercel.com/careers/senior-fullstack-dashboard",
      jobDescriptionSnapshot:
        "Architect Next.js App Router dashboards, streaming telemetry views, and edge observability controls for enterprise engineering teams.",
      priorityRating: 4,
      appliedDate: isoDateDaysFromToday(-6),
      nextFollowUpDate: isoDateDaysFromToday(0),
      notes: "Submitted via careers page; follow up with hiring manager on LinkedIn today.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Submitted tailored Next.js + TypeScript resume.",
          daysAgo: 6,
        },
      ],
    },
    {
      companyName: "Supabase",
      roleTitle: "Database Platform Engineer",
      status: "APPLIED",
      workMode: "REMOTE",
      location: "Remote",
      salaryMin: 170000,
      salaryMax: 215000,
      currency: "USD",
      jobUrl: "https://supabase.com/careers/database-platform-engineer",
      jobDescriptionSnapshot:
        "Work on managed PostgreSQL 16 provisioning, connection pooling, automated backups, and Drizzle/Prisma developer tooling.",
      priorityRating: 4,
      appliedDate: isoDateDaysFromToday(-10),
      nextFollowUpDate: isoDateDaysFromToday(-2),
      notes: "Follow-up overdue by 2 days — send polite check-in note.",
      boardOrder: 1,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Applied directly with PostgreSQL infrastructure portfolio.",
          daysAgo: 10,
        },
      ],
    },
    {
      companyName: "Datadog",
      roleTitle: "Software Engineer, Distributed Query Engine",
      status: "SCREENING",
      workMode: "HYBRID",
      location: "New York, NY",
      salaryMin: 175000,
      salaryMax: 220000,
      currency: "USD",
      jobUrl: "https://careers.datadoghq.com/detail/query-engine",
      jobDescriptionSnapshot:
        "Optimize petabyte-scale time-series query execution, ingestion pipelines, and high-concurrency Go/TypeScript control planes.",
      priorityRating: 4,
      appliedDate: isoDateDaysFromToday(-14),
      nextFollowUpDate: isoDateDaysFromToday(1),
      notes: "Recruiter screen went smoothly; waiting on technical phone screen slot.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Submitted online with employee referral.",
          daysAgo: 14,
        },
        {
          eventType: "RECRUITER_SCREEN",
          title: "30-min Recruiter Screen",
          details: "Discussed team scope, comp band, and hybrid NYC expectations.",
          daysAgo: 5,
        },
      ],
    },
    {
      companyName: "Figma",
      roleTitle: "Infrastructure Engineer, Core Services",
      status: "TECHNICAL_INTERVIEW",
      workMode: "HYBRID",
      location: "San Francisco, CA",
      salaryMin: 190000,
      salaryMax: 240000,
      currency: "USD",
      jobUrl: "https://www.figma.com/careers/infrastructure-core-services",
      jobDescriptionSnapshot:
        "Scale multiplayer document persistence, real-time presence routing, and automated failover across multi-region PostgreSQL clusters.",
      priorityRating: 5,
      appliedDate: isoDateDaysFromToday(-19),
      nextFollowUpDate: isoDateDaysFromToday(3),
      notes: "Passed coding screen; systems architecture round scheduled next week.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Applied directly via Figma careers portal.",
          daysAgo: 19,
        },
        {
          eventType: "RECRUITER_SCREEN",
          title: "Recruiter intro call",
          details: "Aligned on Core Services team.",
          daysAgo: 13,
        },
        {
          eventType: "TECHNICAL_TEST",
          title: "Live debugging & concurrency pairing",
          details: "Implemented rate-limited async queue in TypeScript.",
          daysAgo: 4,
        },
      ],
    },
    {
      companyName: "Anthropic",
      roleTitle: "Software Engineer, Applied Developer Platform",
      status: "FINAL_ROUND",
      workMode: "ONSITE",
      location: "San Francisco, CA",
      salaryMin: 220000,
      salaryMax: 285000,
      currency: "USD",
      jobUrl: "https://www.anthropic.com/careers/applied-developer-platform",
      jobDescriptionSnapshot:
        "Build developer APIs, evaluation pipelines, and reliable TypeScript/Python SDK tooling for frontier AI applications.",
      priorityRating: 5,
      appliedDate: isoDateDaysFromToday(-24),
      nextFollowUpDate: isoDateDaysFromToday(-1),
      notes: "Completed virtual onsite loop; send thank-you follow-up to coordinator.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Submitted cover letter and systems resume.",
          daysAgo: 24,
        },
        {
          eventType: "RECRUITER_SCREEN",
          title: "Initial engineering recruiter sync",
          details: "Reviewed background and timeline.",
          daysAgo: 18,
        },
        {
          eventType: "INTERVIEW",
          title: "Final Onsite Loop (4 rounds)",
          details: "Architecture, API design, coding, and values interviews completed.",
          daysAgo: 2,
        },
      ],
    },
    {
      companyName: "Raycast",
      roleTitle: "Senior TypeScript Engineer, Extensions Platform",
      status: "OFFER",
      workMode: "REMOTE",
      location: "Remote (GMT/EST overlap)",
      salaryMin: 175000,
      salaryMax: 205000,
      currency: "USD",
      jobUrl: "https://www.raycast.com/jobs/senior-typescript-engineer",
      jobDescriptionSnapshot:
        "Own extension runtime sandboxing, CLI tooling, and cloud sync APIs empowering thousands of developer workflows.",
      priorityRating: 5,
      appliedDate: isoDateDaysFromToday(-30),
      nextFollowUpDate: isoDateDaysFromToday(5),
      notes: "Written offer received! Reviewing equity schedule before responding.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Shared open-source TypeScript tooling links.",
          daysAgo: 30,
        },
        {
          eventType: "TECHNICAL_TEST",
          title: "Take-home sandbox CLI project",
          details: "Delivered plugin manifest validator and unit test suite.",
          daysAgo: 17,
        },
        {
          eventType: "OFFER",
          title: "Verbal & written offer received",
          details: "$195k base + equity package.",
          daysAgo: 1,
        },
      ],
    },
    {
      companyName: "Notion",
      roleTitle: "Full-Stack Product Engineer",
      status: "REJECTED",
      workMode: "HYBRID",
      location: "San Francisco, CA",
      salaryMin: 180000,
      salaryMax: 220000,
      currency: "USD",
      jobUrl: "https://www.notion.so/careers/fullstack-product-engineer",
      jobDescriptionSnapshot:
        "Build collaborative block editor features, permissions inheritance, and offline caching across web and desktop clients.",
      priorityRating: 3,
      appliedDate: isoDateDaysFromToday(-22),
      nextFollowUpDate: null,
      notes: "Great feedback on product sense; headcount filled internally.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Applied with referral.",
          daysAgo: 22,
        },
        {
          eventType: "RECRUITER_SCREEN",
          title: "Recruiter screen",
          details: "Walked through recent full-stack projects.",
          daysAgo: 15,
        },
        {
          eventType: "REJECTION",
          title: "Role filled internally",
          details: "Recruiter invited re-application in Q1.",
          daysAgo: 7,
        },
      ],
    },
    {
      companyName: "Retool",
      roleTitle: "Backend Engineer, Workflows",
      status: "GHOSTED",
      workMode: "HYBRID",
      location: "San Francisco, CA",
      salaryMin: 165000,
      salaryMax: 205000,
      currency: "USD",
      jobUrl: "https://retool.com/careers/backend-workflows",
      jobDescriptionSnapshot:
        "Maintain DAG execution workers, webhook triggers, and customer database connectors at high reliability.",
      priorityRating: 2,
      appliedDate: isoDateDaysFromToday(-40),
      nextFollowUpDate: null,
      notes: "No response after two follow-ups; archived as ghosted.",
      boardOrder: 0,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Submitted online application.",
          daysAgo: 40,
        },
        {
          eventType: "FOLLOW_UP",
          title: "Sent follow-up email",
          details: "Checked in after 14 days with no reply.",
          daysAgo: 26,
        },
      ],
    },
  ];
}

async function ensureDemoUser(): Promise<string> {
  const [existingUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, DEMO_EMAIL))
    .limit(1);

  if (existingUser) {
    return existingUser.id;
  }

  const created = await auth.api.signUpEmail({
    body: {
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      name: DEMO_NAME,
    },
  });

  if (!created?.user?.id) {
    throw new Error("Failed to create demo user via Better Auth.");
  }

  await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.id, created.user.id));

  return created.user.id;
}

async function seed(): Promise<void> {
  const demoUserId = await ensureDemoUser();

  const existingApps = await db
    .select({
      companyName: jobApplications.companyName,
      roleTitle: jobApplications.roleTitle,
    })
    .from(jobApplications)
    .where(eq(jobApplications.userId, demoUserId));

  const existingKeys = new Set(
    existingApps.map((app) => `${app.companyName}::${app.roleTitle}`),
  );

  const specs = buildSeedApplications();
  let insertedCount = 0;

  for (const spec of specs) {
    const key = `${spec.companyName}::${spec.roleTitle}`;
    if (existingKeys.has(key)) {
      continue;
    }

    await db.transaction(async (tx) => {
      const [insertedApp] = await tx
        .insert(jobApplications)
        .values({
          userId: demoUserId,
          companyName: spec.companyName,
          roleTitle: spec.roleTitle,
          status: spec.status,
          workMode: spec.workMode,
          location: spec.location,
          salaryMin: spec.salaryMin,
          salaryMax: spec.salaryMax,
          currency: spec.currency,
          jobUrl: spec.jobUrl,
          jobDescriptionSnapshot: spec.jobDescriptionSnapshot,
          priorityRating: spec.priorityRating,
          appliedDate: spec.appliedDate,
          nextFollowUpDate: spec.nextFollowUpDate,
          notes: spec.notes,
          boardOrder: spec.boardOrder,
        })
        .returning({ id: jobApplications.id });

      if (spec.events.length > 0) {
        await tx.insert(applicationEvents).values(
          spec.events.map((ev) => ({
            applicationId: insertedApp.id,
            eventType: ev.eventType,
            title: ev.title,
            details: ev.details,
            eventDate: dateDaysAgo(ev.daysAgo),
          })),
        );
      }
    });

    insertedCount += 1;
  }

  console.log(
    `Seed complete for ${DEMO_EMAIL} (userId=${demoUserId}): inserted ${insertedCount} new application(s), skipped ${specs.length - insertedCount} existing.`,
  );
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
