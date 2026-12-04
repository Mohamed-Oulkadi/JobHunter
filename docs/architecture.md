# JobHunter Architecture Specification

## 1. Stack Overview
- **Framework:** Next.js 16 (App Router, strict TypeScript, `output: "standalone"`)
- **Database:** PostgreSQL 16 + Drizzle ORM (`drizzle-orm/node-postgres` + `pg`)
- **Authentication:** Better Auth (`drizzleAdapter` for PostgreSQL + `emailAndPassword` + `nextCookies`)
- **Validation:** Zod schemas under `src/lib/validations/`
- **Storage:** `StorageProvider` abstraction under `src/server/storage/` (`LocalStorageProvider` writing to `./uploads` locally or `/app/uploads` in Docker)
- **Packaging:** Multi-stage `Dockerfile` (`node:22-alpine`, non-root `nextjs` user) + `docker-compose.yml` (`app` + `postgres` services with persistent volumes)
- **Testing:** Vitest integration/unit test suite under `src/server/services/__tests__/`, `src/server/tailoring/__tests__/`, `src/lib/matching/__tests__/`, and `src/lib/templates/__tests__/`

---

## 2. Directory Structure & Strict Layering

```text
scripts/
└── migrate.mjs                   # Container-safe Drizzle SQL migration runner

src/
├── proxy.ts                      # Next.js 16 optimistic session cookie gate for /, /analytics, /contacts, /documents, /profile, /settings, /watchers
├── app/                          # Route handlers, layouts, pages, Server Actions
│   ├── api/
│   │   ├── auth/[...all]/        # Better Auth HTTP handler
│   │   ├── applications/export/  # GET authenticated RFC 4180 CSV export
│   │   ├── cron/
│   │   │   └── poll-watchers/    # POST fail-closed CRON_SECRET timingSafeEqual scheduled poller
│   │   ├── documents/
│   │   │   ├── upload/           # POST multipart PDF upload (max 5MB, %PDF-)
│   │   │   └── [id]/             # GET authenticated PDF streaming (?download=1 optional)
│   │   └── ingest/
│   │       ├── parse-url/        # POST authenticated SSRF-safe job URL parser
│   │       └── clip/             # POST/OPTIONS Bearer-key browser bookmarklet clipper (CORS-enabled)
│   ├── (auth)/                   # Public auth routes (/login, /register)
│   └── (workspace)/              # Authenticated routes & Server Actions
│       ├── actions.ts            # Application, timeline event, follow-up/ghosted, fit analysis, and tailoring draft Server Actions
│       ├── page.tsx              # Pipeline dashboard (KPI bar, Needs Attention queue, Kanban/Table, Drawer)
│       ├── analytics/
│       │   └── page.tsx          # Search Analytics & Conversion Funnel dashboard (/analytics?range=30d|90d|365d|all)
│       ├── contacts/
│       │   ├── actions.ts        # Contact CRUD, template CRUD, application linking, and outreach logging Server Actions
│       │   └── page.tsx          # Recruiter & Referral CRM Directory + Outreach Templates (/contacts)
│       ├── documents/
│       │   ├── actions.ts        # Document rename, delete, attach, detach actions
│       │   └── page.tsx          # Reusable PDF Document Library (/documents)
│       ├── profile/
│       │   ├── actions.ts        # Master career profile, experience, and skills Server Actions
│       │   └── page.tsx          # Master Career Profile workspace (/profile)
│       ├── settings/
│       │   ├── actions.ts        # Personal API Key creation and revocation actions
│       │   └── page.tsx          # Integrations & One-Click Browser Bookmarklet (/settings)
│       └── watchers/
│           ├── actions.ts        # Watcher CRUD, manual poll, promote-to-pipeline, and dismiss Server Actions
│           └── page.tsx          # Automated Feed Watchers & Discovery Inbox (/watchers)
├── components/
│   ├── ui/                       # Presentational Radix + Tailwind primitives (Sheet, Dialog, Tabs, Switch, etc.)
│   ├── analytics/                # Analytics KPI strip, cumulative funnel, 12-week SVG velocity chart, attribution & bottleneck cards
│   ├── contacts/                 # Contacts Directory, Contact form dialog, and Outreach Templates editor with variable chips
│   ├── documents/                # Shared PDF upload form, PDF preview modal, Document Library client
│   ├── matching/                 # XSS-safe <HighlightedText /> renderer (zero dangerouslySetInnerHTML)
│   ├── profile/                  # Master Career Profile header, Skills Matrix, Experience & Projects timeline
│   ├── settings/                 # Personal API Key management & Bookmarklet configurator
│   ├── watchers/                 # Discovery Inbox cards, Watchers Panel, and Add/Edit Watcher modal
│   └── workspace/                # KPI bar, Needs Attention queue, toolbar, Kanban board (with Referral badge), table, Quick-Create modal, Detail Drawer (Fit & Tailoring, Contacts & Outreach Generator)
├── db/
│   ├── index.ts                  # Singleton pg.Pool + Drizzle instance
│   ├── seed.ts                   # Idempotent development seed script
│   └── schema/                   # Better Auth & domain Drizzle table definitions (`applications`, `profile`, `api-keys`, `tailoring`, `contacts`, `watchers`)
├── lib/
│   ├── action-result.ts          # Typed ActionResult<T>, Zod & AppError formatters
│   ├── api-response.ts           # Route Handler JSON error mapper + Content-Disposition sanitizer
│   ├── csv.ts                    # RFC 4180 CSV serializer + formula injection neutralization
│   ├── env.ts                    # Zod-validated server env loader
│   ├── auth.ts                   # Better Auth server instance
│   ├── auth-client.ts            # Better Auth React client SDK
│   ├── session.ts                # getOptionalSession(), requireSession(), requireAuthUser()
│   ├── contacts/constants.ts     # Contact relationship & outreach template category UI metadata
│   ├── ingest/bookmarklet.ts     # Client bookmarklet snippet generator
│   ├── matching/                 # Pure canonical keyword extractor & boundary-safe XSS highlight tokenizer
│   ├── profile/constants.ts      # Experience entry type & skill category/proficiency UI metadata
│   ├── templates/                # Pure whitelisted `{{variable}}` outreach template renderer (`renderOutreachTemplate`)
│   ├── workspace/constants.ts    # Status/event/doc metadata, filtering, sorting, CSV URL builders
│   └── validations/              # Shared Zod input/filter validation schemas (`analytics.schema.ts`, `profile.schema.ts`, `ingest.schema.ts`, `tailoring.schema.ts`, `contacts.schema.ts`, `watchers.schema.ts`, etc.)
└── server/
    ├── errors.ts                 # Typed domain errors (`NotFoundError`, `ValidationError`, `JobScrapeBlockedError`, `UnauthorizedError`)
    ├── storage/                  # StorageProvider interface + LocalStorageProvider
    ├── tailoring/                # Pluggable TailoringGenerator interface + offline DeterministicTailoringGenerator
    └── services/                 # Pure server-side business logic & user-scoped DB queries (`analytics`, `application`, `event`, `document`, `metrics`, `profile`, `api-key`, `job-parser`, `feed-parser`, `watcher`, `matching`, `tailoring`, `contact`)
```

**Call Flow Rule:**
`UI Components (src/components/)` -> `Server Actions (src/app/**/actions.ts)` / `Route Handlers (src/app/api/**)` (Zod validation + `requireSession()` or `requireAuthUser()`) -> `Domain Services (src/server/services/)` (`userId`-scoped Drizzle queries + `StorageProvider`).

---

## 3. Database Schema & Relationships

### Auth Tables (`src/db/schema/auth.ts`)
- `user` (`id: text PK`, `name`, `email unique`, `email_verified`, `image`, `created_at`, `updated_at`)
- `session` (`id: text PK`, `expires_at`, `token unique`, `user_id -> user.id CASCADE`, `ip_address`, `user_agent`, `created_at`, `updated_at`)
- `account` (`id: text PK`, `account_id`, `provider_id`, `user_id -> user.id CASCADE`, OAuth tokens, `password`, `created_at`, `updated_at`)
- `verification` (`id: text PK`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`)

### Domain Tables (`src/db/schema/applications.ts`, `src/db/schema/profile.ts`, `src/db/schema/api-keys.ts`, `src/db/schema/tailoring.ts`, `src/db/schema/contacts.ts`)
- `job_applications` (`id: uuid PK`, `user_id -> user.id CASCADE`, `company_name`, `role_title`, `status`, `work_mode`, `location`, `salary_min`, `salary_max`, `currency`, `job_url`, `job_description_snapshot`, `priority_rating`, `applied_date`, `next_follow_up_date`, `notes`, `board_order`, `created_at`, `updated_at`)
  - Indexes: `user_id`, `status`, composite `(user_id, status, board_order)`
- `application_events` (`id: uuid PK`, `application_id -> job_applications.id CASCADE`, `event_type`, `title`, `details`, `event_date`, `created_at`)
  - Indexes: `application_id`
- `documents` (`id: uuid PK`, `user_id -> user.id CASCADE`, `label`, `doc_type`, `language`, `original_file_name`, `storage_key unique`, `file_size_bytes`, `uploaded_at`)
  - Indexes: `user_id`
- `application_documents` (`application_id -> job_applications.id CASCADE`, `document_id -> documents.id CASCADE`, composite PK `(application_id, document_id)`)
  - Indexes: `document_id`
- `career_profiles` (`id: uuid PK`, `user_id unique -> user.id CASCADE`, `headline`, `summary`, `target_roles jsonb`, `location`, `linkedin_url`, `github_url`, `portfolio_url`, `updated_at`)
- `profile_experiences` (`id: uuid PK`, `user_id -> user.id CASCADE`, `entry_type`, `title`, `organization`, `location`, `start_date`, `end_date`, `is_current`, `bullets jsonb`, `skills_used jsonb`, `sort_order`, `created_at`)
  - Indexes: `user_id`, composite `(user_id, sort_order)`
- `profile_skills` (`id: uuid PK`, `user_id -> user.id CASCADE`, `name`, `category`, `proficiency`)
  - Indexes: `user_id`, functional unique `(user_id, lower(name))`
- `api_keys` (`id: uuid PK`, `user_id -> user.id CASCADE`, `name`, `key_prefix`, `key_hash unique`, `last_used_at`, `revoked_at`, `created_at`)
  - Indexes: `user_id`
- `application_tailoring` (`id: uuid PK`, `application_id unique -> job_applications.id CASCADE`, `user_id -> user.id CASCADE`, `match_score`, `extracted_keywords jsonb`, `matched_skills jsonb`, `missing_skills jsonb`, `recommended_bullet_ids jsonb`, `tailored_summary`, `cover_letter_draft`, `analyzed_at`, `updated_at`)
  - Indexes: unique `application_id`, `user_id`
- `contacts` (`id: uuid PK`, `user_id -> user.id CASCADE`, `full_name`, `company_name`, `job_title`, `relationship`, `email`, `linkedin_url`, `last_contacted_at`, `notes`, `created_at`, `updated_at`)
  - Indexes: `user_id`, `company_name`
- `application_contacts` (`application_id -> job_applications.id CASCADE`, `contact_id -> contacts.id CASCADE`, `role_in_process`, `linked_at`, composite PK `(application_id, contact_id)`)
  - Indexes: `contact_id`
- `outreach_templates` (`id: uuid PK`, `user_id -> user.id CASCADE`, `name`, `category`, `subject_template`, `body_template`, `created_at`, `updated_at`)
  - Indexes: `user_id`
- `job_watchers` (`id: uuid PK`, `user_id -> user.id CASCADE`, `name`, `source_type`, `feed_url`, `include_keywords jsonb`, `exclude_keywords jsonb`, `is_active`, `poll_interval_minutes`, `last_polled_at`, `last_status`, `last_error`, `created_at`, `updated_at`)
  - Indexes: `user_id`, `is_active`, composite `(is_active, last_polled_at)`
- `discovered_jobs` (`id: uuid PK`, `user_id -> user.id CASCADE`, `watcher_id -> job_watchers.id CASCADE`, `external_guid`, `title`, `company_name`, `location`, `work_mode`, `job_url`, `raw_snippet`, `match_score`, `matched_skills jsonb`, `status`, `promoted_application_id -> job_applications.id SET NULL`, `discovered_at`)
  - Indexes: `user_id`, `watcher_id`, `status`, composite `(user_id, status, match_score, discovered_at)`, unique `(user_id, external_guid)`

---

## 4. Security, Streaming & Export Boundaries

1. **Tenant Isolation:** Every service function takes `userId: string` sourced exclusively from `requireSession()` (Pages/Server Actions), `requireAuthUser()` (Session Route Handlers returning HTTP `401` JSON), or `verifyApiKey()` (Bearer token on `/api/ingest/clip`). Queries and mutations filter by `userId` in SQL `WHERE` clauses. Cross-tenant IDs return `null` on reads or throw `NotFoundError` (`404`) on mutations to avoid leaking resource existence. Cross-entity joins (`application_documents`, `application_contacts`) verify `userId` ownership of both entities inside a transaction before linking or unlinking.
2. **Proxy + Server Session Verification:** `src/proxy.ts` performs an optimistic `getSessionCookie(request)` check to redirect unauthenticated requests on `/`, `/analytics`, `/contacts`, `/documents`, `/profile`, `/settings`, and `/watchers` to `/login`. All protected Server Components, Server Actions, and session Route Handlers perform full PostgreSQL-backed validation via `auth.api.getSession()`. `/api/ingest/clip` (Bearer Personal API Key) and `/api/cron/poll-watchers` (Bearer `CRON_SECRET`) are excluded from proxy session-cookie redirects.
3. **File Upload & Streaming Security:** `document.service.ts` enforces `application/pdf` MIME type, exact `%PDF-` magic bytes at offset 0, and a strict `5 * 1024 * 1024` byte (5 MB) limit prior to writing to disk. `LocalStorageProvider` generates UUID storage keys under `STORAGE_LOCAL_DIR` (`./uploads` or `/app/uploads`, never inside `public/`) and rejects path traversal. `GET /api/documents/[id]` verifies ownership and streams with `Content-Type: application/pdf`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, and sanitized `Content-Disposition` (`inline` or `attachment` when `?download=1`).
4. **CSV Export Safety:** `GET /api/applications/export` honors active pipeline filters (`q`, `status`, `workMode`, `minPriority`, `showClosed`) and linked document labels, escaping cells per RFC 4180 and prefixing string values starting with `=`, `+`, `-`, `@`, tab, or CR with `'` (`src/lib/csv.ts`) to prevent spreadsheet formula injection.
5. **SSRF-Safe Job URL Parsing (`job-parser.service.ts`):** `POST /api/ingest/parse-url` validates URLs with `assertSafePublicUrl()` prior to every network request and redirect hop (`redirect: "manual"`, max 3 hops): only `http:`/`https:` schemes without embedded credentials are permitted, internal hostnames (`localhost`, `*.local`, `*.internal`) are rejected, and all `dns.lookup(..., { all: true })` IPv4/IPv6 results are verified against loopback, RFC 1918, CGNAT, link-local / cloud metadata (`169.254.169.254`), ULA, multicast, and IPv4-mapped IPv6 ranges. Fetches enforce an 8-second timeout and 2 MB body cap.
6. **Personal API Keys & Scoped CORS Ingestion (`api-key.service.ts`):** Raw tokens (`jtc_live_<64 hex>`) are displayed once upon creation and persisted exclusively as SHA-256 hex digests (`api_keys.key_hash`). Scoped CORS (`Access-Control-Allow-Origin: *`, `POST, OPTIONS`) is restricted solely to `/api/ingest/clip`, which authenticates Bearer tokens via `verifyApiKey()`, normalizes URLs to prevent duplicates (`findDuplicateByUrl`), and creates new roles in `SAVED`.
7. **XSS-Safe Job Snapshot & Bullet Highlighting (`src/lib/matching/highlight.ts` + `<HighlightedText />`):** Untrusted scraped `job_description_snapshot` text and experience bullets are tokenized into pure text segments and rendered strictly through React text nodes and `<mark>` elements; `dangerouslySetInnerHTML` and raw HTML string assembly are prohibited.
8. **Safe Outreach Template Substitution (`src/lib/templates/render-outreach.ts`):** `renderOutreachTemplate()` performs whitelisted `{{variableName}}` placeholder substitution using an explicit `Map` lookup (never `eval`, dynamic code execution, or plain-object prototype indexing). Unknown or prototype-like tokens such as `{{constructor}}` are left untouched as inert text, and missing optional fields apply deterministic fallbacks (`contactFirstName` -> `"there"`, `myHeadline` -> `"Software Engineer"`).
9. **SSRF/XXE-Safe Feed Watching & Fail-Closed Cron Worker (`feed-parser.service.ts`, `/api/cron/poll-watchers`):** Every watcher create/update and network poll validates URLs through `assertSafePublicUrl()` and fetches with `redirect: "error"`, 8s timeout, and 2 MB byte limit. `RSS_ATOM` strips `<!DOCTYPE>`/`<!ENTITY>` declarations without external entity expansion, and `POST /api/cron/poll-watchers` fails closed with HTTP `503` unless `CRON_SECRET` is configured (`>= 16` chars), authenticating requests via SHA-256 + `crypto.timingSafeEqual`.

---

## 5. Domain State Transition & KPI Rules

### Application Status Lifecycle
`SAVED` -> `APPLIED` -> `SCREENING` -> `TECHNICAL_INTERVIEW` -> `FINAL_ROUND` -> `OFFER` | `REJECTED` | `GHOSTED`

- **SAVED -> APPLIED Atomic Side Effect:** Whenever an application transitions from `SAVED` to `APPLIED` (via `moveApplication` or `updateApplication`), inside a single Drizzle transaction:
  1. If `appliedDate` is currently `null` (and not explicitly supplied in the update), `appliedDate` is automatically set to today's ISO date (`YYYY-MM-DD`).
  2. An `APPLIED` timeline event (`eventType: "APPLIED"`, `title: "Application submitted"`) is inserted into `application_events`.
- **Kanban Ordering:** `moveApplication` re-sequences contiguous `boardOrder` (`0..n-1`) within affected `(userId, status)` columns inside the same transaction.

### KPI Metric Formulas (`metrics.service.ts`)
- **Active Applications:** Applications with `status` in `['APPLIED', 'SCREENING', 'TECHNICAL_INTERVIEW', 'FINAL_ROUND', 'OFFER']`.
- **Interviews in Progress:** Applications with `status` in `['SCREENING', 'TECHNICAL_INTERVIEW', 'FINAL_ROUND']`.
- **Follow-Ups Due:** Applications with `nextFollowUpDate <= today` (ISO `YYYY-MM-DD`) and `status` NOT in `['REJECTED', 'GHOSTED', 'OFFER']`.
- **Response Rate %:** `totalSubmitted === 0 ? 0 : Math.round((respondedCount / totalSubmitted) * 100)`, where `totalSubmitted` excludes `SAVED` and `respondedCount` counts `['SCREENING', 'TECHNICAL_INTERVIEW', 'FINAL_ROUND', 'OFFER', 'REJECTED']`.

### Smart Follow-Up & Stale Engine (`application.service.ts`)
- **Actionable Queue (`getActionableFollowUps`):** Evaluates post-submission stages `['APPLIED', 'SCREENING', 'TECHNICAL_INTERVIEW', 'FINAL_ROUND']` (excluding `SAVED`, `OFFER`, `REJECTED`, `GHOSTED`) and surfaces:
  - `OVERDUE`: `nextFollowUpDate < today`
  - `DUE_TODAY`: `nextFollowUpDate === today`
  - `STALE`: `nextFollowUpDate IS NULL` and `APPLIED` > 14 days since `appliedDate` (fallback `updatedAt`), or `SCREENING`/`TECHNICAL_INTERVIEW`/`FINAL_ROUND` > 10 days since `updatedAt`
- **Log Follow-Up (+7d) (`logFollowUpAndSnooze`):** Atomically inserts a `FOLLOW_UP` event into `application_events` and advances `nextFollowUpDate` to `today + 7 days`.
- **Mark Ghosted (`markApplicationGhosted`):** Atomically moves status to `GHOSTED` (re-compacting `boardOrder` across source/destination columns), clears `nextFollowUpDate`, and logs a `NOTE` event (`"Marked as ghosted after no response"`).

### Master Career Profile (`profile.service.ts`)
- **Single Profile Header (`career_profiles`):** One record per `user_id` updated atomically via `ON CONFLICT (user_id)`.
- **Skill Deduplication (`profile_skills`):** Comma/newline bulk imports deduplicate case-insensitively both within the request and against PostgreSQL via `(user_id, lower(name))` unique index.
- **Experience Timeline (`profile_experiences`):** Supports `WORK`, `PROJECT`, and `EDUCATION` entries with contiguous `sort_order` maintenance on reorder and delete.

### Pluggable Tailoring & Keyword Matching Engine (`src/server/tailoring/`, `matching.service.ts`, `tailoring.service.ts`)
- **Boundary-Safe Canonical Extraction (`src/lib/matching/keyword-extractor.ts`):** Maps lowercase aliases (`postgres`, `k8s`, `asp.net`, `cpp`, `csharp`, `nodejs`, `scrum`) to canonical names (`PostgreSQL`, `Kubernetes`, `.NET`, `C++`, `C#`, `Node.js`, `Agile`) using explicit delimiter lookarounds that avoid `\b` punctuation failures and prose/substring false positives (`JavaScript` != `Java`, `MongoDB` != `Go`, `example.net` != `.NET`).
- **Strategy Boundary (`TailoringGenerator`):** Domain services (`matching.service.ts`, `tailoring.service.ts`) depend strictly on the vendor-neutral `TailoringGenerator` interface, defaulting to the offline `DeterministicTailoringGenerator` (`deterministic-v1`).
- **Deterministic Fit Scoring & Persistence (`analyzeApplicationFit`, `getTailoringForApplication`):** Combines declared `profile_skills` (`CORE` `1.0`, `FAMILIAR` `0.75`) and `profile_experiences[].skillsUsed` (`0.75`) against extracted JD keywords into a `0–100` `matchScore`, `matchedSkills`/`missingSkills` gap breakdown, and top ranked `recommendedBullets`, persisting results in `application_tailoring`. Empty `jobDescriptionSnapshot` values throw `ValidationError`; re-analysis preserves manually saved drafts.
- **Draft Persistence & Skill Promotion (`generateApplicationDrafts`, `saveTailoringDrafts`, `promoteMissingSkillToProfile`):** Synthesizes or persists role-specific `tailoredSummary` and `coverLetterDraft` edits in `application_tailoring`, and allows one-click promotion of missing keywords directly into `profile_skills` with automatic fit score recalculation.
- **Workspace Integration (`application.service.ts`):** `listApplications` and `getApplicationById` left-join `application_tailoring` and a grouped `application_contacts` + `contacts` subquery to project nullable `matchScore`, `hasReferral`, and `contactCount` onto Kanban cards, sortable Table View (`Match %` with `NULLS LAST`), and the Application Drawer header without N+1 queries.

### Recruiter & Referral CRM (`contact.service.ts`)
- **Batched Contact Directory (`listContacts`):** Filters `contacts` by `userId`, relationship, company name, or search query and fetches linked application summaries in a second batched query without N+1 queries.
- **Cross-Tenant Link Isolation:** `linkContactToApplication`, `unlinkContactFromApplication`, and `createAndLinkContact` verify `userId` ownership of both `job_applications` and `contacts` inside `db.transaction(...)` before mutating `application_contacts`.
- **Atomic Outreach Logging (`markContactReachedOut`):** Updates `contacts.lastContactedAt = now()` and, when `applicationId` is provided, verifies application ownership, inserts a `FOLLOW_UP` event into `application_events`, and refreshes `job_applications.updated_at` in one transaction.

### Search Analytics & Conversion Funnel (`analytics.service.ts`)
- **Time-Window Scoping (`getSearchAnalytics(userId, { range, now })`):** Supports `"30d"`, `"90d"` (default), `"365d"`, and `"all"` anchored to an injectable UTC `now` clock (`appliedDate`, falling back to `createdAt` when `appliedDate` is null).
- **Cumulative Funnel & Response Latency:** Orders milestones `Saved` -> `Applied` -> `Screening` -> `Technical Interview` -> `Final Round` -> `Offer`, taking `max(statusRank, eventRank)` across `application_events` (`RECRUITER_SCREEN`, `TECHNICAL_TEST`, `INTERVIEW`, `OFFER`) so monotonically decreasing stage counts yield `<= 100%` step conversions, alongside separate `Rejected` and `Ghosted` drop-off counts. `avgDaysToFirstResponse` averages whole UTC calendar days between `appliedDate` and the earliest `RECRUITER_SCREEN`, `TECHNICAL_TEST`, `INTERVIEW`, `OFFER`, or `REJECTION` event.
- **12-Week Search Velocity:** Always emits 12 chronological Monday–Sunday UTC weekly buckets ending on the week containing `now`, aggregating `appliedDate` submissions and scheduled interview events (`RECRUITER_SCREEN`, `TECHNICAL_TEST`, `INTERVIEW`).
- **Channel, Resume, Score & Bottleneck Attribution:** Computes conversion rates per `RESUME` PDF document (plus `"Unattached / No Resume"`), compares `REFERRAL`-linked applications vs. direct/cold applications (`referralLiftPoints`), groups analyzed `application_tailoring.matchScore` values into `< 50%`, `50–74%`, and `75–100%` tiers, and calculates average/max days in current active stage (`APPLIED` from `appliedDate`, later active stages from `updatedAt`).

### Job Feed Watchers & Discovery Inbox (`feed-parser.service.ts`, `watcher.service.ts`)
- **Multi-Format Ingestion & Keyword Filtering (`matchesWatcherFilters`):** Normalizes RSS 2.0/Atom XML, JSON Feed v1 / Greenhouse / Lever ATS endpoints, and HTML `JobPosting` JSON-LD / career links into candidate listings, rejecting title matches on `excludeKeywords` and requiring at least one `includeKeywords` match in title or snippet when specified.
- **Deduplicated Match Scoring & Bounded Cron Execution:** `pollSingleWatcher(userId, watcherId, now)` scores new items once via `TailoringGenerator.analyzeFit()` against the user's `getFullProfile(userId)` and inserts into `discovered_jobs` with `ON CONFLICT (user_id, external_guid) DO NOTHING`. `pollDueWatchers(now)` filters active watchers whose `pollIntervalMinutes` has elapsed and executes up to 3 concurrently.
- **Transactional Promotion (`promoteDiscoveredJob`):** Runs inside `db.transaction(...)` to verify ownership, reuse existing duplicates matched via `findDuplicateByUrl` or insert a `SAVED` `job_applications` card (preserving `rawSnippet` in `jobDescriptionSnapshot`), seed `application_tailoring`, and mark `discovered_jobs.status = "PROMOTED"`.
