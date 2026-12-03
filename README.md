# JobHunter

A full-stack job search & application tracking workspace built with Next.js 16, PostgreSQL 16, Drizzle ORM, and Better Auth.

## Key Features
- **Top KPI Summary Bar:** Active applications, interviews in progress, overdue/today follow-ups, and response rate.
- **Kanban Board & Sortable Table Views:** Drag-and-drop pipeline stages (`@dnd-kit`) with optimistic updates, automatic `SAVED -> APPLIED` date + timeline logging, and URL-synced search/filters (`?q=`, `?status=`, `?workMode=`, `?minPriority=`, `?showClosed=`, `?view=`, `?appId=`).
- **Application Detail Slide-Over Drawer:** Edit metadata and archived job descriptions (View/Edit snapshot toggle), log/edit/delete timeline events, attach or upload PDFs, and take interview prep notes (`Ctrl/Cmd+S`).
- **Document Library (`/documents`):** Manage reusable PDF resumes and cover letters with `%PDF-` magic-byte & 5MB server-side validation, inline preview, download, rename, usage tracking, and cascade-safe deletion.
- **RFC 4180 CSV Export:** Filter-aware export (`GET /api/applications/export`) including linked document labels and formula-injection neutralization.

## Tech Stack
- **Frontend:** Next.js 16 (App Router, `output: "standalone"`), React 19, TypeScript, Tailwind CSS v4, Radix UI, `@dnd-kit`, `lucide-react`, `sonner`
- **Backend & Data:** PostgreSQL 16, Drizzle ORM, Better Auth, Zod
- **Testing:** Vitest

## Local Development Setup

1. **Install dependencies:**
   ```bash
   npm ci
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Update `BETTER_AUTH_SECRET` in `.env` with a strong random string (32+ characters).

3. **Start PostgreSQL 16:**
   ```bash
   docker compose up -d postgres
   ```

4. **Run database migrations and seed demo data:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   Demo credentials (development seed): `demo@example.com` / `Password123!`

5. **Start the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Docker Deployment (Full Stack)

Run both PostgreSQL 16 and the production Next.js standalone server (with persistent volumes for database data and `/app/uploads`):

```bash
cp .env.example .env
# Set a production BETTER_AUTH_SECRET (32+ chars) in .env
docker compose up -d --build
```

The container automatically runs `node scripts/migrate.mjs` on startup before booting `server.js` on port `3000`.

## Verification Commands

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

See [docs/architecture.md](docs/architecture.md) for schema, security, and KPI details.
