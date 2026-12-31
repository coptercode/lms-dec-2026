# Multi-Board School LMS Backend

Backend REST API for a multi-board, multi-tenant school LMS (Tamil Nadu State Board, CBSE, ICSE and ISC; Classes 9–12).
ICSE (Classes 9–10) and ISC (Classes 11–12) are modeled as separate qualification contexts.

## Stack (Phase 1: Foundation)
- Node.js 24 LTS, TypeScript (strict, ESM), Express 5
- PostgreSQL with Prisma 7 (`prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`)
- Zod v4 validation + OpenAPI 3 generation (`@asteasolutions/zod-to-openapi`)
- Helmet, CORS allow-list, express-rate-limit, Pino logging
- ESLint + Prettier, Vitest + Supertest

## Local Setup (Native PostgreSQL)
1. Ensure PostgreSQL is running on `localhost:5432` with user `lms` and databases `lms` (dev) and `lms_test` (tests).
   *(Docker is optional; `docker-compose.yml` is provided if needed later.)*
2. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `TEST_DATABASE_URL` (never commit `.env`).
3. Install dependencies and generate Prisma client:
   ```powershell
   npm install
   npm run db:generate
   ```
4. Apply migrations to `lms` and seed:
   ```powershell
   npx prisma migrate deploy
   npm run db:seed
   ```
5. Start dev server:
   ```powershell
   npm run dev
   ```
   - Liveness: `GET http://localhost:3000/health/live`
   - Readiness: `GET http://localhost:3000/health/ready`
   - OpenAPI UI: `GET http://localhost:3000/api/docs`
   - OpenAPI JSON: `GET http://localhost:3000/api/docs.json`

## Scripts
- `npm run dev` — Run with `tsx watch`
- `npm run build` — Compile TypeScript to `dist/`
- `npm run typecheck` — Strict type check without emit
- `npm run lint` — Run ESLint
- `npm run format` / `npm run format:check` — Prettier formatting
- `npm run db:generate` — Generate Prisma 7 client
- `npm run db:migrate` — Create/apply dev migrations
- `npm run db:seed` — Seed 8 roles, 4 boards, classes 9–12, board-class mappings, and 1 demo school
- `npm test` — Run Vitest suite against `lms_test` only
