# Project Engineering Standards

## Stack & Architecture
- Framework: Next.js 16 (App Router, strict TypeScript, `output: "standalone"`), PostgreSQL 16, Drizzle ORM, Better Auth.
- Layering: Never put database queries or business logic inside React components (`src/components/`) or page/layout files.
  - UI Components (`src/components/`) -> call Server Actions (`src/app/**/actions.ts`) or authenticated API Route Handlers.
  - Server Actions (`src/app/**/actions.ts`) & Route Handlers (`src/app/**/route.ts`) -> validate input with Zod (`src/lib/validations/`), verify the Better Auth session on the server (`src/lib/session.ts`), and delegate to Domain Services (`src/server/services/`).
  - Domain Services (`src/server/services/`) -> own all business rules, execute Drizzle queries (`src/db/`), and call `StorageProvider` (`src/server/storage/`).
- Architecture Sync: Keep `docs/architecture.md` synchronized with any schema, directory structure, KPI formula, or state transition changes.

## Security Rules (Non-Negotiable)
- Every function in `src/server/services/` MUST accept `userId` from the verified server session and enforce `userId` ownership in every `WHERE` clause. Never trust a `userId` passed from the client.
- Validate all uploaded files server-side using MIME type (`application/pdf`), PDF magic bytes (`%PDF-`), and a strict 5MB ceiling (`5 * 1024 * 1024` bytes). Never serve uploaded files from `public/`.
- Never hardcode credentials, tokens, or connection strings; read exclusively from validated environment variables (`src/lib/env.ts`).

## Verification & Definition of Done
- A task is NOT complete until:
  1. `npx tsc --noEmit` passes with zero errors.
  2. `npm run lint` passes.
  3. Unit/integration tests (`npm test`) pass for all modified services.
  4. UI changes are verified via `/browser` with zero console or network errors.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

