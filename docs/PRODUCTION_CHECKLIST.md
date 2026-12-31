# Production Setup & Operations Checklist

> **Honesty note:** CI workflow (`.github/workflows/ci.yml`), `Dockerfile` build/run, and external alerting integrations have been authored but were **not** executed in this local Windows environment (Docker daemon not running; no GitHub/monitoring provider connected).

## 1. TLS, Proxy & Secrets
- [ ] Terminate TLS 1.2/1.3 at the load balancer / reverse proxy; redirect all HTTP to HTTPS.
- [ ] Set `TRUST_PROXY` to the exact hop count (e.g. `1`) or trusted proxy CIDR list — never blindly trust spoofed `X-Forwarded-For` headers.
- [ ] Store all secrets in a managed secrets manager (AWS Secrets Manager, GCP Secret Manager, Vault):
  - `JWT_ACCESS_SECRET`, `OTP_HMAC_SECRET`, `STORAGE_SIGNING_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `MFA_ENCRYPTION_KEY` (all **separate**, >= 32 random bytes each).
- [ ] Confirm all mock providers are disabled (`NODE_ENV=production` rejects `mock` values on boot).
- [ ] Confirm `SUPER_ADMIN`, `SCHOOL_ADMIN`, and `SUPPORT` accounts have enrolled in MFA (enforced automatically in production).

## 2. Process Separation
- [ ] Run **API** (`node dist/server.js`) and **Worker** (`node dist/worker.js` with `PG_BOSS_ENABLED=true`) as separate deployments.
- [ ] Scheduled jobs run **only** in the worker process so horizontal API scaling never duplicates jobs.

## 3. PostgreSQL Least-Privilege & `pg-boss`
- [ ] Use a migration role for `prisma migrate deploy` and `pg-boss` schema upgrades.
- [ ] Use a separate runtime DB user that **does not own tables** and cannot run `ALTER`, `DROP`, or disable the append-only triggers on `AuditEvent`.
- [ ] Grant runtime user `USAGE` on schema `pgboss` and `SELECT, INSERT, UPDATE, DELETE` on `pgboss.*` tables (`USAGE, SELECT` on sequences).

## 4. Encrypted Off-Site Backups & Restore Drills
- [ ] Daily automated `pg_dump` (custom format `-Fc`) encrypted at rest (AES-256 / KMS) and copied **off-site** to a separate region/account.
- [ ] Object storage versioning + cross-region replication enabled for uploaded files, recordings, and exports.
- [ ] Enable PostgreSQL WAL archiving / point-in-time recovery (PITR).
- [ ] Run restore drills **quarterly** against an isolated restore database + temp storage folder (verify row counts and file SHA-256 checksums). Never run `scripts/backup-restore-test.ps1` against production `lms`.

## 5. Monitoring & Alert Thresholds (Configure in Prometheus / Datadog / CloudWatch)
- [ ] API 5xx error rate > 1% for 5 min (page on-call).
- [ ] Ordinary read API latency p95 > 500 ms for 10 min (warning).
- [ ] `/health/ready` failing for 2 consecutive checks (page on-call).
- [ ] `pg-boss` dead-letter / failed job count > 5 in 15 min (warning).
- [ ] Notification delivery failure rate > 5% in 15 min (warning).
- [ ] Any `WEBHOOK_AMOUNT_MISMATCH` or `DUPLICATE_PAYMENT_FLAGGED_FOR_REFUND` audit event (alert finance/ops).
- [ ] Repeated `MFA_CHALLENGE_VERIFIED` failures / `MFA_RESET_BY_ADMIN` events (alert security).
- [ ] AI daily spend approaching configured school/platform budget.

## 6. Legal & Accountant Sign-Offs Required Before Launch
- [ ] Confirm data retention periods (currently marked **`needs legal approval`** in DSR `retentionSummaryJson`, `MessageChannel`, and `LiveClassRecording`).
- [ ] Confirm Indian DPDP Act child-data & guardian consent wording with legal counsel.
- [ ] Confirm tax rates, integer-paise half-up rounding, and upgrade proration rules (currently marked **`needs accountant approval`**).
