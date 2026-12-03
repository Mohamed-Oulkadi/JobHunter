---
name: feature-slice
description: Standard vertical-slice workflow for adding new database tables, services, Server Actions, UI, and tests.
---

# Vertical Slice Execution Protocol

Whenever adding a new domain capability to this repository:
1. **Additive Migrations Only:** Modify or add Drizzle schema files in `src/db/schema/`, then generate a SQL migration via `npm run db:generate` and apply it with `npm run db:migrate`. Never drop existing columns or reset user data.
2. **Service-First Implementation:** Implement business logic in `src/server/services/<domain>.service.ts` with `userId` as the first parameter on every function.
3. **Typed Boundary Contracts:** Define input/output schemas in `src/lib/validations/<domain>.schema.ts` and return `{ success: true, data } | { success: false, error }` from all Server Actions.
4. **Tests Before UI:** Write Vitest tests in `src/server/services/__tests__/<domain>.service.test.ts` covering tenant isolation and edge cases, and pass `npm test` before building React components.
5. **Sync Architecture Docs:** Update `docs/architecture.md` with new tables, routes, and services before finishing.