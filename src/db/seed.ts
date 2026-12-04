import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "./index";
import {
  applicationContacts,
  applicationEvents,
  careerProfiles,
  contacts,
  jobApplications,
  outreachTemplates,
  profileExperiences,
  profileSkills,
  user,
  type ApplicationEventType,
  type ApplicationStatus,
  type ContactRelationship,
  type OutreachTemplateCategory,
  type ProfileEntryType,
  type SkillCategory,
  type SkillProficiency,
  type WorkMode,
} from "./schema";
import { auth } from "@/lib/auth";
import {
  analyzeApplicationFit,
  getTailoringForApplication,
} from "@/server/services/matching.service";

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
  updatedDaysAgo?: number;
  events: Array<{
    eventType: ApplicationEventType;
    title: string;
    details: string;
    daysAgo: number;
  }>;
}

interface SeedExperienceSpec {
  entryType: ProfileEntryType;
  title: string;
  organization: string;
  location: string;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
  bullets: string[];
  skillsUsed: string[];
}

interface SeedSkillSpec {
  name: string;
  category: SkillCategory;
  proficiency: SkillProficiency;
}

interface SeedContactSpec {
  fullName: string;
  companyName: string;
  jobTitle: string;
  relationship: ContactRelationship;
  email: string;
  linkedinUrl: string;
  lastContactedDaysAgo: number | null;
  notes: string;
  linkedAppCompany?: string;
  roleInProcess?: string;
}

interface SeedTemplateSpec {
  name: string;
  category: OutreachTemplateCategory;
  subjectTemplate: string;
  bodyTemplate: string;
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
      companyName: "Sentry",
      roleTitle: "Senior Platform Engineer, Ingestion Pipeline",
      status: "APPLIED",
      workMode: "HYBRID",
      location: "San Francisco, CA",
      salaryMin: 185000,
      salaryMax: 235000,
      currency: "USD",
      jobUrl: "https://sentry.io/careers/senior-platform-engineer",
      jobDescriptionSnapshot:
        "Build resilient event ingestion queues, ClickHouse/PostgreSQL storage tiers, and high-volume Python/TypeScript telemetry services.",
      priorityRating: 4,
      appliedDate: isoDateDaysFromToday(-18),
      nextFollowUpDate: null,
      notes: "Applied 18 days ago with no follow-up scheduled yet — stale outreach candidate.",
      boardOrder: 2,
      updatedDaysAgo: 18,
      events: [
        {
          eventType: "APPLIED",
          title: "Application submitted",
          details: "Applied directly via Sentry careers portal.",
          daysAgo: 18,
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

function buildSeedExperiences(): SeedExperienceSpec[] {
  return [
    {
      entryType: "WORK",
      title: "Senior Software Engineer",
      organization: "Northstar Cloud",
      location: "San Francisco, CA",
      startDate: "2023-03-01",
      endDate: null,
      isCurrent: true,
      bullets: [
        "Architected multi-tenant Next.js 16 and TypeScript customer control planes serving 40k+ weekly active engineering users.",
        "Optimized PostgreSQL 16 indexing and connection pooling, cutting p95 billing webhook latency by 58% under peak bursts.",
        "Built idempotent job orchestration queues backed by Redis and Docker containers with zero duplicate ledger mutations.",
      ],
      skillsUsed: ["TypeScript", "Next.js", "PostgreSQL", "Node.js", "Redis", "Docker"],
    },
    {
      entryType: "WORK",
      title: "Backend Software Engineer",
      organization: "Harbor Payments",
      location: "New York, NY",
      startDate: "2020-07-01",
      endDate: "2023-02-15",
      isCurrent: false,
      bullets: [
        "Designed Go and Python settlement workers processing $180M+ annualized merchant payouts with transactional guarantees.",
        "Led zero-downtime Drizzle/SQL schema migrations and automated integration test harnesses across AWS ECS services.",
      ],
      skillsUsed: ["Go", "Python", "PostgreSQL", "Kubernetes", "AWS"],
    },
    {
      entryType: "PROJECT",
      title: "JobHunter — Career CRM & Tailoring Studio",
      organization: "Full-Stack TypeScript Application",
      location: "Remote",
      startDate: "2025-11-01",
      endDate: null,
      isCurrent: true,
      bullets: [
        "Implemented strict userId-scoped Drizzle ORM services, Better Auth authentication, Kanban drag-and-drop workflows, and PDF attachment streaming.",
        "Added Playwright and Vitest verification suites covering multi-tenant authorization, CSV export formula-injection safety, and status transition side effects.",
      ],
      skillsUsed: ["Next.js", "TypeScript", "React", "Drizzle ORM", "Tailwind CSS", "PostgreSQL"],
    },
    {
      entryType: "PROJECT",
      title: "StreamPulse — Distributed Webhook Relay",
      organization: "Open Source Infrastructure Project",
      location: "Remote",
      startDate: "2024-06-01",
      endDate: "2024-11-01",
      isCurrent: false,
      bullets: [
        "Built exponential-backoff delivery workers in Go with dead-letter inspection queues and pgvector similarity clustering for failure triage.",
        "Packaged multi-stage Docker deployments with reproducible local PostgreSQL and Redis compose profiles.",
      ],
      skillsUsed: ["Go", "Docker", "Redis", "PostgreSQL", "pgvector"],
    },
  ];
}

function buildSeedSkills(): SeedSkillSpec[] {
  return [
    { name: "TypeScript", category: "BACKEND", proficiency: "CORE" },
    { name: "Node.js", category: "BACKEND", proficiency: "CORE" },
    { name: "Go", category: "BACKEND", proficiency: "CORE" },
    { name: "Python", category: "BACKEND", proficiency: "FAMILIAR" },
    { name: "React", category: "FRONTEND", proficiency: "CORE" },
    { name: "Next.js", category: "FRONTEND", proficiency: "CORE" },
    { name: "Tailwind CSS", category: "FRONTEND", proficiency: "CORE" },
    { name: "PostgreSQL", category: "DATABASE", proficiency: "CORE" },
    { name: "Drizzle ORM", category: "DATABASE", proficiency: "CORE" },
    { name: "Redis", category: "DATABASE", proficiency: "FAMILIAR" },
    { name: "Docker", category: "DEVOPS_CLOUD", proficiency: "CORE" },
    { name: "AWS", category: "DEVOPS_CLOUD", proficiency: "FAMILIAR" },
    { name: "Kubernetes", category: "DEVOPS_CLOUD", proficiency: "FAMILIAR" },
    { name: "OpenAI API", category: "AI_DATA", proficiency: "FAMILIAR" },
    { name: "pgvector", category: "AI_DATA", proficiency: "FAMILIAR" },
  ];
}

async function seedCareerProfileData(demoUserId: string): Promise<void> {
  const [existingProfile] = await db
    .select({ id: careerProfiles.id })
    .from(careerProfiles)
    .where(eq(careerProfiles.userId, demoUserId))
    .limit(1);

  if (!existingProfile) {
    await db.insert(careerProfiles).values({
      userId: demoUserId,
      headline: "Senior Full-Stack & Backend Software Engineer",
      summary:
        "Software engineer with 6+ years building fault-tolerant distributed backends, PostgreSQL data platforms, and crisp React/Next.js product interfaces.",
      targetRoles: [
        "Senior Backend Engineer",
        "Senior Full-Stack Engineer",
        "Platform Engineer",
      ],
      location: "San Francisco, CA (Hybrid / Remote)",
      linkedinUrl: "https://linkedin.com/in/demo-candidate",
      githubUrl: "https://github.com/demo-candidate",
      portfolioUrl: "https://demo-candidate.dev",
    });
  }

  const existingExperiences = await db
    .select({
      entryType: profileExperiences.entryType,
      title: profileExperiences.title,
      organization: profileExperiences.organization,
    })
    .from(profileExperiences)
    .where(eq(profileExperiences.userId, demoUserId));

  const existingExpKeys = new Set(
    existingExperiences.map(
      (exp) => `${exp.entryType}::${exp.title}::${exp.organization ?? ""}`,
    ),
  );

  const experienceSpecs = buildSeedExperiences();
  let nextSortOrder = existingExperiences.length;
  for (const spec of experienceSpecs) {
    const key = `${spec.entryType}::${spec.title}::${spec.organization}`;
    if (existingExpKeys.has(key)) {
      continue;
    }
    await db.insert(profileExperiences).values({
      userId: demoUserId,
      entryType: spec.entryType,
      title: spec.title,
      organization: spec.organization,
      location: spec.location,
      startDate: spec.startDate,
      endDate: spec.endDate,
      isCurrent: spec.isCurrent,
      bullets: spec.bullets,
      skillsUsed: spec.skillsUsed,
      sortOrder: nextSortOrder,
    });
    nextSortOrder += 1;
  }

  const existingSkills = await db
    .select({ name: profileSkills.name })
    .from(profileSkills)
    .where(eq(profileSkills.userId, demoUserId));

  const existingSkillNames = new Set(
    existingSkills.map((skill) => skill.name.toLowerCase()),
  );

  const skillsToInsert = buildSeedSkills().filter(
    (skill) => !existingSkillNames.has(skill.name.toLowerCase()),
  );

  if (skillsToInsert.length > 0) {
    await db.insert(profileSkills).values(
      skillsToInsert.map((skill) => ({
        userId: demoUserId,
        name: skill.name,
        category: skill.category,
        proficiency: skill.proficiency,
      })),
    );
  }
}

function buildSeedContacts(): SeedContactSpec[] {
  return [
    {
      fullName: "Maya Lin",
      companyName: "Stripe",
      jobTitle: "Senior Technical Recruiter",
      relationship: "RECRUITER",
      email: "maya.lin@stripe.com",
      linkedinUrl: "https://linkedin.com/in/maya-lin-recruiting",
      lastContactedDaysAgo: 3,
      notes: "Connected after Stripe Infrastructure meetup; covers Billing Core engineering.",
      linkedAppCompany: "Stripe",
      roleInProcess: "Primary technical recruiter",
    },
    {
      fullName: "Marcus Vance",
      companyName: "Datadog",
      jobTitle: "Staff Distributed Systems Engineer",
      relationship: "REFERRAL",
      email: "marcus.vance@datadoghq.com",
      linkedinUrl: "https://linkedin.com/in/marcus-vance-eng",
      lastContactedDaysAgo: 14,
      notes: "Former teammate at Harbor Payments — submitted employee referral for Distributed Query Engine.",
      linkedAppCompany: "Datadog",
      roleInProcess: "Employee referral sponsor",
    },
    {
      fullName: "Elena Rostova",
      companyName: "Vercel",
      jobTitle: "Engineering Manager, Developer Experience",
      relationship: "HIRING_MANAGER",
      email: "elena@vercel.com",
      linkedinUrl: "https://linkedin.com/in/elena-rostova",
      lastContactedDaysAgo: null,
      notes: "Hiring manager for Developer Dashboard team; shared Next.js telemetry post.",
    },
    {
      fullName: "Devon Brooks",
      companyName: "Figma",
      jobTitle: "Staff Infrastructure Engineer",
      relationship: "PEER",
      email: "devon.brooks@figma.com",
      linkedinUrl: "https://linkedin.com/in/devon-brooks",
      lastContactedDaysAgo: 7,
      notes: "Discussed multi-region PostgreSQL failover architecture at local meetup.",
    },
  ];
}

function buildSeedTemplates(): SeedTemplateSpec[] {
  return [
    {
      name: "Cold Recruiter Outreach",
      category: "RECRUITER_OUTREACH",
      subjectTemplate: "{{roleTitle}} at {{companyName}} — {{myHeadline}}",
      bodyTemplate:
        "Hi {{contactFirstName}},\n\nI recently applied for the {{roleTitle}} role at {{companyName}} and noticed you recruit for the engineering team. As a {{myHeadline}}, I've built high-throughput backend systems and developer platforms closely aligned with your team's scope.\n\nI'd love to connect briefly or share anything helpful for your review—here is my LinkedIn profile: {{linkedinUrl}}\n\nBest,\n{{myName}}",
    },
    {
      name: "Employee Referral Request",
      category: "REFERRAL_REQUEST",
      subjectTemplate: "Quick question about {{roleTitle}} at {{companyName}}",
      bodyTemplate:
        "Hi {{contactFirstName}},\n\nHope you're doing well! I saw the {{roleTitle}} opening at {{companyName}} and thought it looked like a strong fit for my background as a {{myHeadline}}.\n\nIf you're open to it, would you feel comfortable sharing your perspective on the team or submitting a referral? Happy to send over a tailored resume and my LinkedIn ({{linkedinUrl}}) to make it easy.\n\nThanks so much,\n{{myName}}",
    },
    {
      name: "Post-Interview Thank You",
      category: "THANK_YOU",
      subjectTemplate: "Thank you — {{roleTitle}} conversation at {{companyName}}",
      bodyTemplate:
        "Hi {{contactFirstName}},\n\nThank you for taking the time to speak with me about the {{roleTitle}} role at {{companyName}}. I really enjoyed learning more about the engineering challenges your team is tackling.\n\nOur conversation reinforced how excited I am to bring my experience as a {{myHeadline}} to {{companyName}}. Please let me know if there is any additional context I can share as next steps move forward.\n\nBest regards,\n{{myName}}",
    },
  ];
}

async function seedContactsAndTemplates(demoUserId: string): Promise<void> {
  const [existingContacts, userApps, existingTemplates] = await Promise.all([
    db
      .select({
        id: contacts.id,
        fullName: contacts.fullName,
        companyName: contacts.companyName,
      })
      .from(contacts)
      .where(eq(contacts.userId, demoUserId)),
    db
      .select({
        id: jobApplications.id,
        companyName: jobApplications.companyName,
      })
      .from(jobApplications)
      .where(eq(jobApplications.userId, demoUserId)),
    db
      .select({ name: outreachTemplates.name })
      .from(outreachTemplates)
      .where(eq(outreachTemplates.userId, demoUserId)),
  ]);

  const contactByKey = new Map<string, string>(
    existingContacts.map((c) => [
      `${c.fullName.toLowerCase()}::${c.companyName.toLowerCase()}`,
      c.id,
    ]),
  );
  const appIdByCompany = new Map<string, string>(
    userApps.map((app) => [app.companyName.toLowerCase(), app.id]),
  );

  for (const spec of buildSeedContacts()) {
    const key = `${spec.fullName.toLowerCase()}::${spec.companyName.toLowerCase()}`;
    let contactId = contactByKey.get(key);

    if (!contactId) {
      const [inserted] = await db
        .insert(contacts)
        .values({
          userId: demoUserId,
          fullName: spec.fullName,
          companyName: spec.companyName,
          jobTitle: spec.jobTitle,
          relationship: spec.relationship,
          email: spec.email,
          linkedinUrl: spec.linkedinUrl,
          lastContactedAt:
            spec.lastContactedDaysAgo !== null
              ? dateDaysAgo(spec.lastContactedDaysAgo)
              : null,
          notes: spec.notes,
        })
        .returning({ id: contacts.id });
      contactId = inserted.id;
      contactByKey.set(key, contactId);
    }

    if (spec.linkedAppCompany) {
      const applicationId = appIdByCompany.get(
        spec.linkedAppCompany.toLowerCase(),
      );
      if (applicationId) {
        await db
          .insert(applicationContacts)
          .values({
            applicationId,
            contactId,
            roleInProcess: spec.roleInProcess ?? null,
          })
          .onConflictDoNothing();
      }
    }
  }

  const existingTemplateNames = new Set(
    existingTemplates.map((t) => t.name.toLowerCase()),
  );
  const templatesToInsert = buildSeedTemplates().filter(
    (t) => !existingTemplateNames.has(t.name.toLowerCase()),
  );

  if (templatesToInsert.length > 0) {
    await db.insert(outreachTemplates).values(
      templatesToInsert.map((tpl) => ({
        userId: demoUserId,
        name: tpl.name,
        category: tpl.category,
        subjectTemplate: tpl.subjectTemplate,
        bodyTemplate: tpl.bodyTemplate,
      })),
    );
  }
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
          ...(spec.updatedDaysAgo
            ? { updatedAt: dateDaysAgo(spec.updatedDaysAgo) }
            : {}),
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

  await seedCareerProfileData(demoUserId);
  await seedContactsAndTemplates(demoUserId);

  const [stripeApp] = await db
    .select({ id: jobApplications.id, jobDescriptionSnapshot: jobApplications.jobDescriptionSnapshot })
    .from(jobApplications)
    .where(eq(jobApplications.userId, demoUserId))
    .limit(1);

  if (stripeApp?.jobDescriptionSnapshot?.trim()) {
    const existingTailoring = await getTailoringForApplication(
      demoUserId,
      stripeApp.id,
    );
    if (!existingTailoring) {
      await analyzeApplicationFit(demoUserId, stripeApp.id);
    }
  }

  console.log(
    `Seed complete for ${DEMO_EMAIL} (userId=${demoUserId}): inserted ${insertedCount} new application(s), skipped ${specs.length - insertedCount} existing; synced master career profile.`,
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
