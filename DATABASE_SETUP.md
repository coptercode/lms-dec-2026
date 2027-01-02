# LMS Database Setup Guide (Windows 11 / PostgreSQL 17 / Prisma 7)

## 1. Existing Project Conventions

The repository uses:
- **ORM:** Prisma `7.10.1` (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) with config in [prisma.config.ts](file:///C:/Users/acer/Desktop/lms-github/prisma.config.ts) and generated client output in `src/generated/prisma` (gitignored).
- **PostgreSQL:** Version `17` on `localhost:5432`.
- **Database Names:**
  - Development: `lms`
  - Tests: `lms_test` *(enforced by [tests/setup.ts](file:///C:/Users/acer/Desktop/lms-github/tests/setup.ts))*
- **Application Role:** `lms` (least-privilege non-superuser role, owns `lms` and `lms_test`).

> **Note:** Although the initial prompt suggested `lms_db`, the existing codebase (`README.md`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`, `tests/setup.ts`) already standardized on `lms` and `lms_test`, so that convention is preserved.

## 2. Installing PostgreSQL 17 on Windows 11

Official EnterpriseDB Windows installer via `winget`:
```powershell
winget install --id PostgreSQL.PostgreSQL.17 --source winget --interactive --accept-package-agreements --accept-source-agreements
```
During setup:
- Approve Administrator (UAC) prompt.
- Select **PostgreSQL Server**, **pgAdmin 4**, and **Command Line Tools**.
- Choose a strong password for the `postgres` superuser (keep it private).
- Keep port **`5432`**.

Add PostgreSQL CLI tools to PATH (if not added automatically):
```powershell
# Verify psql binary location
& 'C:\Program Files\PostgreSQL\17\bin\psql.exe' --version
```
To add permanently for your machine (Admin PowerShell):
```powershell
$pgBin = 'C:\Program Files\PostgreSQL\17\bin'
$cur = [Environment]::GetEnvironmentVariable('Path', 'Machine')
if ($cur -notlike "*$pgBin*") {
  [Environment]::SetEnvironmentVariable('Path', "$cur;$pgBin", 'Machine')
}
```

## 3. Creating Dedicated Role & Databases (Least Privilege)

Run in **pgAdmin 4 Query Tool** or `psql -U postgres -h localhost -p 5432` (never commit or share the password):

```sql
-- 1. Create dedicated non-superuser application role (replace with a strong password)
CREATE ROLE lms WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE;

-- 2. Create dedicated development & test databases owned by lms
CREATE DATABASE lms OWNER lms;
CREATE DATABASE lms_test OWNER lms;

-- 3. Restrict public database access
REVOKE ALL ON DATABASE lms FROM PUBLIC;
REVOKE ALL ON DATABASE lms_test FROM PUBLIC;
GRANT ALL PRIVILEGES ON DATABASE lms TO lms;
GRANT ALL PRIVILEGES ON DATABASE lms_test TO lms;
```

## 4. Environment Configuration (`.env`)

Copy `.env.example` to `.env` (`.env` is protected by `.gitignore` and must never be committed):

```env
NODE_ENV=development
PORT=3000
LOG_LEVEL=info
CORS_ORIGINS=http://localhost:5173,http://localhost:3000
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=100
DATABASE_URL="postgresql://lms:<URL_ENCODED_PASSWORD>@localhost:5432/lms?schema=public"
TEST_DATABASE_URL="postgresql://lms:<URL_ENCODED_PASSWORD>@localhost:5432/lms_test?schema=public"
# Optional: set SEED_DEMO_PASSWORD locally if you need known passwords for synthetic seed users
```

## 5. Prisma Commands (Non-Destructive)

```powershell
# Validate schema
npm run db:validate

# Generate Prisma 7 Client into src/generated/prisma
npm run db:generate

# Create and apply a new dev migration
npm run db:migrate

# Apply committed migrations without creating new ones
npm run db:deploy

# Run repeatable synthetic seed
npm run db:seed

# Verify migration status
npx prisma migrate status

# Run database integrity & audit immutability tests (uses lms_test ONLY)
npm run db:test
```

## 6. Low-Memory Tuning Tips (Intel Core i3 / 8 GB RAM)

Recommended defaults for local dev in `postgresql.conf`:
- `shared_buffers = 256MB`
- `work_mem = 4MB`
- `maintenance_work_mem = 64MB`
- `max_connections = 50`

Keep `pgAdmin 4` closed when running heavy frontend builds or Vitest runs to free RAM.

## 7. Backup & Recovery Instructions

```powershell
# Logical backup (custom compressed format) — store outside git repo
pg_dump -U lms -h localhost -p 5432 -Fc -d lms -f "lms_backup_$(Get-Date -Format 'yyyyMMdd').dump"

# Verify backup archive table of contents
pg_restore --list lms_backup_20270101.dump

# Restore into a fresh empty database
pg_restore -U lms -h localhost -p 5432 -d lms_restore --clean --if-exists lms_backup_20270101.dump
```

> **Safety Rule:** Never commit `.dump`, `.sql` data exports, `.env`, or real student information to Git. Never run `prisma migrate reset` or `DROP DATABASE` without explicit approval.
