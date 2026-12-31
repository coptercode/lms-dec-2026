# Multi-Board Learning Management System (LMS)

A full-stack, multi-tenant, AI-ready **Learning Management System** built with Node.js, Express, PostgreSQL, Prisma, React, TypeScript, and Tailwind CSS for **Classes 9–12** across multiple educational boards (**Tamil Nadu State Board**, **CBSE**, **ICSE**, and **ISC**).

> **Educational Data Policy:** This repository contains application code, schema definitions, migrations, and automated tests only. No real institutional, syllabus, student, or faculty data is bundled or auto-populated.

---

## Table of Contents

- [Project Overview](#project-overview)
- [User Roles](#user-roles)
- [Core LMS Features](#core-lms-features)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Configuration](#environment-configuration)
- [Database Setup](#database-setup)
- [Running the Application](#running-the-application)
- [Local Application URLs](#local-application-urls)
- [Testing & Quality Checks](#testing--quality-checks)
- [Security Architecture](#security-architecture)
- [Current Development Status](#current-development-status)
- [External Integrations (Optional)](#external-integrations-optional)
- [Future Improvements](#future-improvements)
- [License](#license)

---

## Project Overview

This LMS supports multiple schools/institutions with strict tenant isolation, configurable multi-board curricula, digital learning materials, live online classes, assignments and projects, question banks, timed examinations with automatic and manual grading, strict chapter progression rules, attendance and timetables, reminders, parent monitoring, billing/subscriptions, privacy and consent workflows, and optional AI Tutor / AI Concept Video integrations.

---

## User Roles

The active application enforces **four** role-based accounts (legacy `school_admin` and `academic_coordinator` roles are retired from active login, registration, and routing while preserving historical records):

| Role Name | Internal Enum | Scope & Capabilities |
| :--- | :--- | :--- |
| **Admin** | `super_admin` | Platform-wide administration across schools: boards, grades, canonical subject catalog, school configuration, users, invitations, parent-child links, curriculum, bulk imports, rollover, reports, billing/invoices/refunds, file quarantine status, privacy requests, progression policies, faculty overrides, audit logs, and platform settings. |
| **Faculty** | `teacher` | Scoped strictly to assigned sections and subjects: lesson plans, study materials, AI video workflow, content assignments, live classes/participants/attendance/consent-gated recordings, assignments & project milestones, question bank, assessments, grading, regrade reviews, leave reviews, student attendance, and analytics. |
| **Student** | `student` | Scoped strictly to own records: dashboard, subjects/chapters/progression, assigned materials and video progress, live class participation & attendance, assignments/revisions, timed exams, attempt scores, regrade disputes, leave requests, calendar & reminders, AI Tutor (when configured), and notifications. |
| **Parent** | `parent` | Scoped strictly to **approved** linked children: child monitoring dashboard, attendance, assessments & marks, assigned content & progress, live class attendance & available recordings, leave requests, parental consent records, calendar, reminders, and notifications. |

---

## Core LMS Features

- **Multi-Board Curriculum & Subject Catalog:** Independent boards, grade levels (Classes 9–12), shared canonical `SubjectCatalog` with board/class offerings, school-specific subject activation/deactivation, chapters, topics, learning objectives, curriculum versioning, soft archive/restore, and academic-year rollover with immutable `StudentEnrollmentHistory`.
- **Bulk Data Imports & Exports:** Header-only CSV/XLSX templates, zero-write dry-run preview, validation & duplicate detection, atomic commit transactions, formula-injection escaping on CSV/XLSX exports, and import history.
- **Invitations & Account Lifecycle:** Single and bulk user invitations (Faculty, Student, Parent) with SHA-256-hashed single-use expiring tokens, resend/cancel, account activation, password reset, and `StudentSubjectSelection` for electives.
- **Learning Materials & Content Progress:** Study materials (file uploads or external URLs), publish/archive workflows, section-level and student-level `ContentAssignment` with availability windows, and non-regressing `ContentProgress` tracking (`not_started` / `in_progress` / `completed`).
- **Live Classes & Consent-Gated Recordings:** Scheduling, start/end/lock lifecycle, participant tracking, attendance with duplicate/time validation, and recording controls gated by active parental `live_class_recording` consent (automatic withdrawal blocking when consent is revoked).
- **Assignments & Projects:** Draft/published/closed lifecycle, hierarchy validation, late-submission rules (`allowLate`), `maxResubmissions` limits, ordered `SubmissionRevision` history, and `ProjectMilestone` management.
- **Assessments, Question Bank & Grading:** 7 question types (MCQ, multiple-select, fill-in-the-blanks, matching, numerical with tolerance/units, short-answer, long-answer), strict Zod validation, negative marking, partial credit, server-enforced exam timers, autosave, `submitIdempotencyKey`, draft/publish/result-release workflows, reusable question bank, analytics & CSV export, `Score` revision history, and `RegradeRequest` workflow.
- **Chapter Progression:** Versioned school-configurable `ProgressionPolicy` (default: **strictly greater than 70%** — `70.00%` stays locked, `70.01%` unlocks), immutable `Evaluation` snapshots, and auditable `FacultyOverride` approval workflow.
- **Attendance, Timetable, Calendar & Leave:** Section-scoped student attendance with `AttendanceCorrectionLog`, teacher attendance, conflict-checked timetable slots (section, teacher, and room advisory locks), holidays with academic-year uniqueness, role/section-scoped calendar events, unified calendar endpoint, and `LeaveRequest` approval workflow.
- **Governance, Privacy & Notifications:** `GuardianLink` approval lifecycle (`pending` / `approved` / `revoked`), `ConsentRecord`, `DataRequest` (`export` / `correction` / `deletion`), user `Reminder` scheduling, and `Notification` preferences with timezone-aware quiet hours.
- **Billing & Subscriptions:** Subscription plans, school subscriptions with lifecycle states (`trial`, `active`, `past_due`, `grace`, `cancelled`, `expired`, `refunded`), coupons, itemized tax invoices, void/coupon release, payment idempotency & duplicate-capture flagging, refunds, and HMAC-verified webhook ledger.
- **AI Tutor & AI Video Workflow:** RAG-based tutor sessions and AI video storyboard/approval/render job workflow with usage/quota logging (honestly returning `503 Service Unavailable` when external providers are not configured).

---

## Technology Stack

### Backend
- **Runtime:** Node.js (CommonJS)
- **Framework:** Express 4
- **Database:** PostgreSQL 17
- **ORM:** Prisma 6 (`@prisma/client`, `prisma`)
- **Validation:** Zod 3
- **Security:** `helmet`, `cors`, `express-rate-limit`, `jsonwebtoken` (HS256), `bcryptjs`, AES-256-GCM field encryption, RFC 6238 TOTP MFA (Node `crypto`)
- **Import/Export:** `exceljs`
- **Testing:** Built-in Node.js test runner (`node --test`) + `supertest`

### Frontend (`frontend/`)
- **Framework:** React 19 + TypeScript
- **Build Tool:** Vite 8
- **Styling:** Tailwind CSS 4 (`@tailwindcss/vite`)
- **Routing:** React Router 7
- **HTTP Client:** Axios
- **Icons:** Lucide React
- **Linting:** `oxlint`

---

## Project Structure

```text
learning-management/
├── docs/                                # Documentation & requirement status
├── frontend/                            # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── components/                  # Shared UI components (DataTable, Modal, etc.)
│   │   ├── config/                      # Active role & routing config
│   │   ├── context/                     # Auth context
│   │   ├── layouts/                     # Role-based portal layouts
│   │   ├── pages/                       # Login, Activate, Dashboards, Admin & Catalog pages
│   │   └── services/                    # Axios API service modules
│   ├── .env.example
│   ├── package.json
│   └── vite.config.ts
├── postman/                             # Postman workspace globals
├── prisma/
│   ├── migrations/                      # 15 additive Prisma migrations
│   ├── schema.prisma                    # Authoritative DB schema (77 models, 55 enums)
│   └── seed.js                          # Optional seed script (requires SEED_PASSWORD)
├── scripts/
│   └── start-dev-local.js               # Safe local dev launcher pinned to lms_dev
├── src/
│   ├── config/                          # Env validation & Prisma singleton
│   ├── constants/                       # Active role policy
│   ├── middleware/                      # auth, validate, rateLimit, requestId, errorHandler
│   ├── modules/                         # 30 domain modules (routes, controller, service, schema)
│   │   ├── academics/
│   │   ├── ai-tutor/
│   │   ├── ai-videos/
│   │   ├── analytics/
│   │   ├── assessments/
│   │   ├── assignments/
│   │   ├── attempts/
│   │   ├── attendance/
│   │   ├── auth/
│   │   ├── billing/
│   │   ├── boards/
│   │   ├── communication/
│   │   ├── content-assignments/
│   │   ├── content-progress/
│   │   ├── curriculum/
│   │   ├── files/
│   │   ├── imports/
│   │   ├── invitations/
│   │   ├── leave-requests/
│   │   ├── lesson-plans/
│   │   ├── notifications/
│   │   ├── privacy/
│   │   ├── progression/
│   │   ├── question-bank/
│   │   ├── reminders/
│   │   ├── scheduling/
│   │   ├── schools/
│   │   ├── study-materials/
│   │   ├── subject-catalog/
│   │   └── users/
│   ├── utils/                           # audit, crypto, csv, errors, ownership, pagination, totp
│   ├── app.js
│   └── server.js
├── tests/                               # 12 unit test suites (58 tests)
├── tests-integration/                   # 29 PostgreSQL integration suites (136 tests)
├── DATABASE_COMPLETENESS_AUDIT.md
├── LMS_COMPLETION_AUDIT.md
├── MASTER_DATABASE_BACKEND_GAP_REPORT.md
├── .env.example
├── .env.test.example
├── .gitignore
├── package.json
└── package-lock.json
```

---

## Prerequisites

- **Node.js** (LTS / v20+ recommended; tested on Node 26)
- **npm**
- **PostgreSQL 17** running locally or remotely
- Separate databases recommended for safety:
  - `lms_dev` — local development
  - `lms_test` — automated integration testing
  - `lms_db` — protected primary database (do **not** reset or point tests at it)

---

## Installation

1. Clone the repository and check out the branch:
   ```bash
   git clone https://github.com/coptercode/lms-dec-2026.git
   cd lms-dec-2026
   git checkout Kaleeswari
   ```

2. Install backend dependencies:
   ```bash
   npm install
   ```

3. Install frontend dependencies:
   ```bash
   cd frontend
   npm install
   cd ..
   ```

---

## Environment Configuration

Never commit `.env`, `.env.dev`, `.env.test`, or `frontend/.env` files. Copy the provided templates and fill in your own local values:

```bash
# Backend environment (or create .env.dev for safe `npm run dev:local`)
cp .env.example .env

# Integration test environment (must point to a dedicated lms_test database)
cp .env.test.example .env.test

# Frontend environment
cp frontend/.env.example frontend/.env
```

Key environment variables (see `.env.example` and `.env.test.example`):

- `DATABASE_URL` / `TEST_DATABASE_URL` — PostgreSQL connection strings
- `JWT_SECRET` — strong random secret for HS256 JWT signing
- `JWT_EXPIRES_IN` — access token TTL (default `7d`)
- `REFRESH_TOKEN_TTL_DAYS` — optional refresh-token session TTL (default `30`)
- `ENCRYPTION_KEY` — 64-character hex string (32 bytes) for AES-256-GCM encryption:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `CORS_ORIGIN` — explicit allowed origins in production (never `*` in production)
- `SEED_PASSWORD` — required only if running `prisma/seed.js`
- `PAYMENT_WEBHOOK_SECRET` — optional; webhook endpoint returns `503` when unset
- `AI_TUTOR_PROVIDER`, `GEMINI_API_KEY` / `OPENAI_API_KEY` — optional; returns `503` when unset
- `AI_VIDEO_PROVIDER`, `AI_VIDEO_API_BASE_URL`, `AI_VIDEO_API_KEY` — optional; returns `503` when unset
- `VITE_API_BASE_URL` — frontend API base URL (default `http://localhost:3000/api/v1`)

---

## Database Setup

1. Create empty PostgreSQL databases (`lms_dev` and `lms_test`).
2. Apply migrations to the target database:
   ```bash
   npx prisma migrate deploy
   ```
3. Generate the Prisma Client:
   ```bash
   npm run prisma:generate
   ```

> **Database Safety:** Automated integration tests enforce `current_database() === 'lms_test'` before running and clean up only tracked test fixtures. Never run `prisma migrate reset` or `prisma db push` against a database containing real records.

---

## Running the Application

### Backend

- **Safe local development (recommended — verifies `.env.dev` targets `lms_dev`):**
  ```bash
  npm run dev:local
  ```
- **Standard development watch mode (uses `.env`):**
  ```bash
  npm run dev
  ```
- **Production start:**
  ```bash
  npm start
  ```

### Frontend

```bash
cd frontend
npm run dev
```

To build the frontend for production:
```bash
cd frontend
npm run build
```

---

## Local Application URLs

| Service | Default URL | Notes |
| :--- | :--- | :--- |
| Frontend (Vite dev server) | `http://localhost:5173` | Strict port `5173` |
| Backend API Base | `http://localhost:3000/api/v1` | Express REST API |
| Backend Health Check | `http://localhost:3000/api/v1/health` | Returns DB connectivity status |

---

## Testing & Quality Checks

### Backend
```bash
# Unit tests (no database required) — 58/58 passing
npm test

# Full integration suite (requires lms_test configured in .env.test) — 136/136 passing
npm run test:integration
```

### Frontend
```bash
cd frontend
npm run typecheck
npm run lint
npm run build
```

---

## Security Architecture

- **Authentication & Sessions:** HS256 JWT access tokens paired with database-backed `Session` records, SHA-256-hashed rotating refresh tokens, atomic reuse detection (revoking the entire session family), logout, single/all session revocation, and `tokenVersion` invalidation on password change/reset.
- **Opt-In TOTP MFA:** RFC 6238 6-digit TOTP using Node.js `crypto`, encrypted secrets at rest, `timingSafeEqual` verification, step-based replay protection (`lastTotpStep`), single-use `MfaChallenge` (max 5 attempts, 5-minute expiry), and 8 hashed one-time recovery codes.
- **Authorization & Tenant Isolation:** Centralized 4-role RBAC middleware, school-level scoping on every query and mutation, section/subject ownership enforcement for Faculty, strict self-access for Students, and `status: 'approved'` guardian-link enforcement for Parents.
- **Append-Only Audit Logging:** PostgreSQL triggers (`prevent_audit_log_mutation`) block `UPDATE`, `DELETE`, and `TRUNCATE` on `AuditLog`, with `actorRole`, `reason`, `requestId` (`X-Request-Id`), `ipAddress`, and `userAgent` metadata.
- **Data Protection:** `bcrypt` password hashing, AES-256-GCM encryption for sensitive fields (phone, guardian contact, MFA secret), magic-byte & extension validation on uploads, `scanStatus` quarantine blocking downloads of `infected` files, CSV/XLSX formula-injection escaping, and security headers via `helmet` + rate limiting.

---

## Current Development Status

| Area | Status |
| :--- | :--- |
| **Backend Modules** | 30 Express modules implemented |
| **Database Schema (`lms_dev` / `lms_test`)** | 15 migrations applied · 78 base tables (77 models + `_prisma_migrations`) · 55 enums · 218 foreign keys · 12 CHECK constraints · 2 append-only triggers |
| **Protected Primary DB (`lms_db`)** | Untouched at 7 migrations / 50 tables (pending explicit deployment approval) |
| **Automated Tests** | 58/58 unit tests passing · 136/136 integration tests passing |
| **Frontend Checks** | TypeScript `typecheck`, `oxlint` (0 errors), and Vite production `build` passing |
| **Frontend Coverage** | Login, account activation, role dashboards, Subject Catalog, School Subjects, Super Admin & Admin management portals implemented; newer Phase 4C/5A–5C backend workflows awaiting UI integration |

See [MASTER_DATABASE_BACKEND_GAP_REPORT.md](MASTER_DATABASE_BACKEND_GAP_REPORT.md) and [docs/LMS_REQUIREMENT_IMPLEMENTATION_STATUS.md](docs/LMS_REQUIREMENT_IMPLEMENTATION_STATUS.md) for detailed implementation status and roadmap.

---

## External Integrations (Optional)

The following external services are abstracted cleanly and **not yet configured** with live credentials:

- Email delivery (SMTP / Resend / AWS SES)
- SMS & Push notifications (Twilio / MSG91 / FCM)
- AI Tutor LLM provider (OpenAI / Google Gemini)
- AI Concept Video rendering service
- Cloud object storage (AWS S3 / R2 / MinIO — local disk active)
- Antivirus scanning daemon (ClamAV or cloud scanner)
- Live-class video conferencing API (Zoom / Google Meet / LiveKit)
- Payment gateway webhooks (Razorpay / Stripe via `PAYMENT_WEBHOOK_SECRET`)

---

## Future Improvements

- **Phase 5D Backend:** Interactive video checkpoints (`InteractiveQuestion`, `LectureBookmark`, `LectureNote`, `LectureDoubt`), reusable `Rubric`, group assignments (`AssignmentGroup`), lab `PracticalRecord`, `Intervention` tracking, moderated messaging (`MessageChannel`, `ModerationAction`, `NoticeAcknowledgment`, `MeetingRequest`, `ParentConcern`), `AttendanceSession` register locks, and `TimetableSubstitution`.
- **Phase 5E Backend:** Curriculum enrichment (`Stream`, `Unit`, `PaperComponent`, `LearningOutcome`), `FacultyExpertise`, immutable `QuestionVersion` & `Assessment` lineage, `PromptVersion` / `AIJob` / `GeneratedAsset`, and background job processing (e.g., `pg-boss`) for deferred notifications, due reminders, and async `ExportRequest` generation.
- **Frontend Expansion:** Dedicated Student, Faculty, and Parent workflow screens for content assignment, video progress players, live-class attendance & recording consent, reminders, leave requests, MFA enrollment, active session management, and billing invoices/refunds.
- **Deployment:** Final review and approved deployment of pending migrations to `lms_db`, plus live external provider configuration and CI/CD automation.

---

## License

No `LICENSE` file is currently present in this repository. All rights are reserved by the repository owners until a license is explicitly added.
