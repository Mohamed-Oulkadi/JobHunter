# JobHunter Architecture Specification

## 1. Stack Overview
- **Framework:** Next.js 16 (App Router, strict TypeScript, `output: "standalone"`)
- **Database:** PostgreSQL 16 + Drizzle ORM (`drizzle-orm/node-postgres` + `pg`)
- **Authentication:** Better Auth (`drizzleAdapter` for PostgreSQL + `emailAndPassword` + `nextCookies`)
- **Validation:** Zod schemas under `src/lib/validations/`
- **Storage:** `StorageProvider` abstraction under `src/server/storage/` (`LocalStorageProvider` writing to `./uploads`)
- **Testing:** Vitest integration/unit test suite under `src/server/services/__tests__/`

---

## 2. Directory Structure & Strict Layering

```text
src/
├── proxy.ts                  # Next.js 16 optimistic session cookie gate for /, /documents
├── app/                      # Route handlers, layouts, pages, Server Actions
│   ├── api/auth/[...all]/    # Better Auth HTTP handler
│   ├── (auth)/               # Public auth routes (/login, /register)
│   └── (workspace)/          # Authenticated routes (/, /documents)
├── components/               # Client & presentational UI components (NO direct DB queries)
├── db/
│   ├── index.ts              # Singleton pg.Pool + Drizzle instance
│   ├── seed.ts               # Idempotent development seed script
│   └── schema/               # Better Auth & domain Drizzle table definitions
├── lib/
│   ├── env.ts                # Zod-validated server env loader
│   ├── auth.ts               # Better Auth server instance
│   ├── auth-client.ts        # Better Auth React client SDK
│   ├── session.ts            # getOptionalSession(), requireSession(), requireAuthUser()
│   └── validations/          # Shared Zod input/filter validation schemas
└── server/
    ├── errors.ts             # Typed domain errors (NotFoundError, ValidationError, UnauthorizedError)
    ├── storage/              # StorageProvider interface + LocalStorageProvider
    └── services/             # Pure server-side business logic & user-scoped DB queries
```

**Call Flow Rule:**
`UI Components (src/components/)` -> `Server Actions (src/app/**/actions.ts) / Route Handlers` (Zod validation + `requireAuthUser()`) -> `Domain Services (src/server/services/)` (`userId`-scoped Drizzle queries + `StorageProvider`).

---

## 3. Database Schema & Relationships

### Auth Tables (`src/db/schema/auth.ts`)
- `user` (`id: text PK`, `name`, `email unique`, `email_verified`, `image`, `created_at`, `updated_at`)
- `session` (`id: text PK`, `expires_at`, `token unique`, `user_id -> user.id CASCADE`, `ip_address`, `user_agent`, `created_at`, `updated_at`)
- `account` (`id: text PK`, `account_id`, `provider_id`, `user_id -> user.id CASCADE`, OAuth tokens, `password`, `created_at`, `updated_at`)
- `verification` (`id: text PK`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`)

### Domain Tables (`src/db/schema/applications.ts`)
- `job_applications` (`id: uuid PK`, `user_id -> user.id CASCADE`, `company_name`, `role_title`, `status`, `work_mode`, `location`, `salary_min`, `salary_max`, `currency`, `job_url`, `job_description_snapshot`, `priority_rating`, `applied_date`, `next_follow_up_date`, `notes`, `board_order`, `created_at`, `updated_at`)
  - Indexes: `user_id`, `status`, composite `(user_id, status, board_order)`
- `application_events` (`id: uuid PK`, `application_id -> job_applications.id CASCADE`, `event_type`, `title`, `details`, `event_date`, `created_at`)
  - Indexes: `application_id`
- `documents` (`id: uuid PK`, `user_id -> user.id CASCADE`, `label`, `doc_type`, `language`, `original_file_name`, `storage_key unique`, `file_size_bytes`, `uploaded_at`)
  - Indexes: `user_id`
- `application_documents` (`application_id -> job_applications.id CASCADE`, `document_id -> documents.id CASCADE`, composite PK `(application_id, document_id)`)
  - Indexes: `document_id`

---

## 4. Security & Storage Boundaries

1. **Tenant Isolation:** Every service function takes `userId: string` sourced exclusively from `requireSession()` / `requireAuthUser()`. Queries and mutations filter by `userId` in SQL `WHERE` clauses. Cross-tenant IDs return `null` on reads or throw `NotFoundError` on mutations to avoid leaking resource existence.
2. **Proxy + Server Session Verification:** `src/proxy.ts` performs an optimistic `getSessionCookie(request)` check to redirect unauthenticated requests on `/` and `/documents` to `/login`. All protected Server Components, Server Actions, and Route Handlers perform full PostgreSQL-backed validation via `auth.api.getSession()`.
3. **File Upload Security:** `document.service.ts` enforces `application/pdf` MIME type, exact `%PDF-` magic bytes at offset 0, and a `5 * 1024 * 1024` byte (5 MB) limit prior to writing to disk. `LocalStorageProvider` generates UUID storage keys under `./uploads` (never raw filenames and never inside `public/`) and validates keys against path traversal.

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
