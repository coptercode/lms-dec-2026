# Multi-Board School LMS Backend

Backend REST API for a multi-board, multi-tenant school LMS (Tamil Nadu State Board, CBSE, ICSE and ISC; Classes 9–12).
ICSE (Classes 9–10) and ISC (Classes 11–12) are modeled as separate qualification contexts.

## Stack
- Node.js 24 LTS, TypeScript (strict, ESM), Express 5
- PostgreSQL 17 with Prisma 7 (`prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`)
- `pg-boss` background jobs, Zod v4 validation + OpenAPI 3 (`@asteasolutions/zod-to-openapi`)
- Helmet, CORS allow-list, `express-rate-limit`, Pino logging
- ESLint + Prettier, Vitest + Supertest

## Quick Start (Windows PowerShell)

### 1. Install dependencies
```powershell
npm install
```

### 2. Create `.env` and generate 3 separate secrets
```powershell
Copy-Item .env.example .env
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('OTP_HMAC_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('STORAGE_SIGNING_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
```
Paste those 3 distinct values into `.env` (replace the `CHANGE_ME_*` placeholders). **Never commit `.env`.**

### 3. Start the database (Docker on port 5433)
`docker-compose.yml` exposes PostgreSQL on **`localhost:5433`** so it does not clash with a natively installed PostgreSQL on `5432`, and automatically creates both `lms` and `lms_test`.
```powershell
docker compose up -d
docker compose ps
```
> **Alternative (native PostgreSQL):** If you run PostgreSQL natively on `localhost:5432`, create user `lms` and databases `lms` and `lms_test`, then update `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` to use port `5432`.

### 4. Generate the Prisma client
```powershell
npm run db:generate
```

### 5. Migrate both databases (`lms` and `lms_test`)
```powershell
# Development database (uses DATABASE_URL from .env)
npx prisma migrate deploy

# Test database (uses TEST_DATABASE_URL from .env)
$envLine = Get-Content .env | Where-Object { $_ -match '^TEST_DATABASE_URL=' } | Select-Object -First 1
$env:DATABASE_URL = $envLine.Substring('TEST_DATABASE_URL='.Length).Trim('"')
npx prisma migrate deploy
Remove-Item Env:DATABASE_URL
```

### 6. Seed reference data (and optionally create first `SUPER_ADMIN`)
```powershell
npm run db:seed
```
To create the first `SUPER_ADMIN` (no default password is ever seeded):
```powershell
$env:SUPER_ADMIN_EMAIL = "admin@example.com"
$env:SUPER_ADMIN_PASSWORD = "YourStrong!Password#2026"
npm run admin:create
Remove-Item Env:SUPER_ADMIN_EMAIL, Env:SUPER_ADMIN_PASSWORD
```

### 7. Run tests (uses `lms_test` only)
```powershell
npm test
```

### 8. Run the server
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
- `npm run start` — Run compiled server (`dist/server.js`)
- `npm run typecheck` — Strict type check without emit
- `npm run lint` — Run ESLint
- `npm run format` / `npm run format:check` — Prettier formatting
- `npm run db:generate` — Generate Prisma 7 client
- `npm run db:migrate` — Create/apply dev migrations
- `npm run db:deploy` — Apply committed migrations
- `npm run db:seed` — Seed 8 roles, 4 boards, classes 9–12, board-class mappings, and 1 demo school
- `npm run admin:create` — Create the first `SUPER_ADMIN` from env vars
- `npm test` — Run Vitest suite against `lms_test` only

## Data Retention Note
Retention periods stored on DSR `retentionSummaryJson`, `MessageChannel`, and `LiveClassRecording` are marked **`needs legal approval`** until formal legal/DPDP review is completed.

## Billing Tax, Rounding & Subscription Status Policy
- **Tax & rounding rules (`needs accountant approval`):** All amounts are stored as integer paise. `discountPaise` is capped at `subtotalPaise`. `taxPaise = Math.round(((subtotalPaise - discountPaise) * taxRateBps) / 10000)` (half-up to nearest paisa). Upgrades charge the full new-plan period (proration `needs accountant approval`).
- **Billable seat definition:** Users with `status IN ('ACTIVE', 'INVITED')` and `isAnonymized = false` count as 1 seat each. Enforced atomically on single invite, bulk import approval, and user reactivation.
- **Status access matrix** (academic history is **never** blocked):
  - `TRIAL` / `ACTIVE`: full access up to `seatLimit`.
  - `PAST_DUE`: existing users keep learning; new users/seats blocked until renewed.
  - `GRACE` / `SUSPENDED` / `CANCELLED` / `EXPIRED` / `REFUNDED`: new users/content blocked; historical grades, progression, attendance, practicals, portfolios, exports, and DSR remain readable.
- **Deferred to Phase 8C:** Individual & family plans; storage, streaming, AI, live-class, and support-tier limits.

## Production Database Security
In production, the application runtime MUST connect using a least-privilege PostgreSQL user that **does not own the tables** (and cannot run `ALTER`, `DROP`, or disable triggers). Use a separate migration role only during deployments. This ensures the append-only triggers on `AuditEvent` cannot be bypassed or dropped by the application user.

### `pg-boss` Production Database Permissions
`pg-boss` manages its own schema (default `pgboss`). In production:
- Run `pg-boss` schema initialization/upgrades with the **migration role** (requires `CREATE` on the database or pre-created `pgboss` schema).
- Grant the **runtime application user** only `USAGE` on schema `pgboss` and `SELECT, INSERT, UPDATE, DELETE` on `pgboss.*` tables (and `USAGE, SELECT` on `pgboss` sequences). Do **not** grant table ownership, `SUPERUSER`, or `CREATE`/`ALTER`/`DROP` privileges in the `public` schema to the runtime user.
