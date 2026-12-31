# Multi-Board LMS — Master Requirement Implementation Status & Roadmap

**Audit Date:** 2026-12-31  
**Scope:** Comprehensive read-only audit of the existing `learning-management` repository (`src/`, `prisma/`, `tests/`, `tests-integration/`, `frontend/`, and read-only `lms_db` inspection).  
**Target Boards & Grades:** Tamil Nadu State Board (`TN_STATE`), `CBSE`, `ICSE`, `ISC` — Classes 9–12.

---

## Verified System Baseline

- **Databases:**
  - `lms_db` (PostgreSQL `17.12`): **`7`** migrations applied, **`50`** tables, **`497`** columns — **`20261231120000_subject_catalog_alignment` is pending on `lms_db`**.
  - `lms_test` (PostgreSQL `17.12`): **`8`** migrations applied, **`52`** tables (isolated integration testing DB).
  - Applied migrations:
    1. `20261230060020_init`
    2. `20261230101500_phase6_features`
    3. `20261230111500_req4_study_materials`
    4. `20261230120000_req6_ai_video_generation`
    5. `20261231090000_req7_phase2_validation_grading`
    6. `20261231100000_req7_phase3_lifecycle_bank_analytics` *(deployed to both `lms_test` and `lms_db`)*
    7. `20261231110000_phaseC_curriculum_bulk_imports` *(deployed to both `lms_test` and `lms_db`)*
    8. `20261231120000_subject_catalog_alignment` *(applied to `lms_test` only; **pending on `lms_db`**)*
- **Verified backups in `database_backups/`:**
  - `lms_db_backup_2026-12-30_15-41-22.dump` (`129,843` bytes, pre-Phase-6)
  - `lms_db_backup_2026-12-30_16-56-02.dump` (`139,343` bytes, pre-Req-4)
  - `lms_db_backup_2026-12-31_08-15-51.dump` (`141,253` bytes, pre-Req-6)
  - `lms_db_backup_2026-12-31_08-40-43.dump` (`145,477` bytes, pre-Req-7-Phase-2)
  - `lms_db_backup_2026-12-31_09-07-46.dump` (`145,993` bytes, pre-Phase-B)
  - `lms_db_backup_2026-12-31_09-39-11.dump` (`153,963` bytes, pre-Phase-C)
- **Automated tests (last verified full run):**
  - Backend unit tests (`npm test`): **48 / 48 passing** *(updated after Option A)*
  - Full PostgreSQL integration suite (`npm run test:integration` on `lms_test`, 23 files): **107 / 107 passing** *(updated after Option A)*
  - Frontend build verification (`typecheck`, `lint`, `build`): verified after Option A frontend implementation *(no separate frontend unit test runner configured in `frontend/package.json`)*.
- **Current `lms_db` record inventory (read-only):**
  - `Board`: `4`, `GradeLevel`: `16`, `Subject`: `1` (sample `MATH-10`), `Chapter`: `2`, `Topic`: `2`, `ExamPattern`: `0`
  - `School`: `1`, `User`: `6`, `SubscriptionPlan`: `1`, `SchoolSubscription`: `1`, `PaymentRecord`: `0`
  - `StudyMaterial`: `0`, `StoredFile`: `0`, `AiVideo`: `0`, `AiTutorSession`: `0`, `Assessment`: `0`, `Assignment`: `0`, `LiveClass`: `0`, `Announcement`: `0`, `Message`: `0`, `Notification`: `0`
- **Backend environment configuration (key presence only; no values logged):**
  - Present: `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `ENCRYPTION_KEY`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX`, `SEED_PASSWORD`
  - **Not configured yet (external services):** AI Tutor LLM (`AI_TUTOR_PROVIDER`, `GEMINI_API_KEY`, `OPENAI_API_KEY`), AI Video (`AI_VIDEO_PROVIDER`, `AI_VIDEO_API_BASE_URL`, `AI_VIDEO_API_KEY`), Email/SMS providers, S3 object storage, Video Meeting provider, Payment Gateway, Redis.
- **Backend runtime:** Dev server stopped safely prior to Option A Prisma Client regeneration so it does not run against `lms_db` before `20261231120000_subject_catalog_alignment` is approved, backed up, and deployed.
- **Dependency security notes (`npm audit --omit=dev`):** `exceljs` added transitive advisories for `unzipper <=0.12.4` (high, Zip Slip when extracting to disk — mitigated because `src/utils/csv.js` calls `workbook.xlsx.load(buffer)` strictly in memory with 5 MB cap, ZIP magic-byte verification, and 5000-row cap, never extracting to disk) and `uuid <11.1.1` (moderate, buffer bounds check when `buf` passed). Pre-existing advisories: `zod <4.6.6` (high) and `deepmerge-ts`/`effect` via `@prisma/config`/`prisma` (high). Do not run `npm audit fix --force`.
- **Frontend (`frontend/`):** React 19 + TypeScript 7 + Vite 8 + Tailwind 4 + React Router 7 + Axios. Shared UI primitives (`StatCard`, `StatusBadge`, `DataTable`, `Modal`, `Pagination`, `StateViews`, `ToastProvider`), upgraded `PortalLayout` with real `NotificationBell` & profile menu, **live Overview Dashboards for all 6 portals** (SA-1), and **complete Super Admin Portal UI** (13 pages across Option A, SA-1, SA-2, SA-3, SA-4: Dashboard, Schools, Boards & Grades, Subject Catalog, School Subjects, Users, Subscriptions, Payments, AI Usage, Storage, Audit Logs, Reports, Platform Settings). Domain pages for School Admin, Academic Coordinator, Teacher, Student, and Parent portals are next.

---

## Status Classification Key

- **Fully implemented and tested** — backend/scope complete and verified with automated tests.
- **Partially implemented** — core backend or workflow exists, with specific missing features/hardening noted.
- **Not implemented** — feature layer has not been built yet.
- **External provider required** — code abstraction exists (or is needed), awaiting real third-party service credentials/integration.
- **Waiting for configuration** — implemented in code, needs `.env` keys/credentials to operate live.
- **Waiting for frontend integration** — backend APIs exist, React portal UI pages not built yet.

---

## 18-Requirement Status Matrix

| # | Official LMS Requirement | Backend Status | Frontend Status | External Provider / Config | DB Migration Needed? |
|---|---|---|---|---|---|
| 1 | Multi-board curriculum & shared subject catalog | **Fully implemented and tested** *(Phase C deployed; Option A `lms_test` only)* | **Partially implemented** *(Subject Catalog & School Subjects UI complete; chapters/topics/exams UI pending)* | None | **Pending on `lms_db`** (`20261231120000_subject_catalog_alignment`) |
| 2 | Six roles & strict access control | **Fully implemented and tested** *(Phase A + Phase C deployed)* | Partially implemented *(auth shell + guards only)* | Optional (email provider for reset/activation delivery) | None |
| 3 | Student dashboard | **Fully implemented and tested** | Waiting for frontend integration | None | None |
| 4 | Digital learning materials & downloads | **Partially implemented** | Waiting for frontend integration | Optional (S3 object storage) | None for core |
| 5 | AI-powered personal tutor | **Partially implemented** | Waiting for frontend integration | **Waiting for configuration** (LLM API key); optional vector DB & PDF parser | Optional (`MaterialChunk`/vector, message `sources`/`mode`) |
| 6 | AI animated concept video generation | **Partially implemented** | Waiting for frontend integration | **External provider required** (video renderer, HLS/DASH, queue) + **Waiting for configuration** (LLM key) | None for current workflow |
| 7 | Assessments & examination management | **Fully implemented and tested** *(deployed to both `lms_test` and `lms_db`)* | Waiting for frontend integration | None | None |
| 8 | Chapter progression & unlocking (`> 70%`) | **Fully implemented and tested** | Waiting for frontend integration | None | None |
| 9 | Teacher dashboard | **Partially implemented** | Waiting for frontend integration | None | None |
| 10 | Parent dashboard | **Fully implemented and tested** *(Phase A feedback fixes applied)* | Waiting for frontend integration | None | None |
| 11 | School administration | **Fully implemented and tested** *(Phase C deployed to `lms_db`)* | **Partially implemented** *(School Subjects UI complete; users/imports/reports UI pending)* | None | None |
| 12 | AI analytics & performance prediction | **Not implemented** | Waiting for frontend integration | Optional (LLM for narrative plans) | Yes (`RiskScore`, `LearningGap`, `ImprovementPlan`) |
| 13 | Assignments & project management | **Partially implemented** | Waiting for frontend integration | Optional (S3 object storage) | Yes (`isLate`, `storedFileId`, rubrics, resubmission/projects) |
| 14 | Live classes & communication | **Partially implemented** | Waiting for frontend integration | **External provider required** (video meetings + WebSocket/SSE) | Yes (`DoubtThread`/`DoubtReply`, `LiveClassAttendance`, message `replyToId`) |
| 15 | Attendance & timetable management | **Partially implemented** | Waiting for frontend integration | Optional (cron/email for auto reports) | Optional (`LeaveRequest`, `GeneratedReport`) |
| 16 | Notifications (in-app, email, SMS) | **Partially implemented** *(in-app fully wired & tested)* | Waiting for frontend integration | **External provider required** (SMTP/SES/SendGrid + Twilio/SNS/MSG91) | Optional (`scheduledFor` reminders, retry metadata) |
| 17 | Security, scalability & data protection | **Partially implemented** *(core controls tested; ops/scale pending)* | Partially implemented *(no password-change/session UI)* | Optional (Redis, KMS, off-site backups) | Optional (`keyVersion` for rotation) |
| 18 | Super administrator portal & billing | **Partially implemented** *(core APIs complete; payment gateway external)* | **Fully implemented (UI complete for all existing APIs)** *(SA-1–SA-4 + Option A done)* | **External provider required** (Razorpay/Stripe + webhooks) | Yes (`Invoice`, gateway/webhook idempotency fields) |

---

## Known Bugs & Security Issues Found (Audit Findings)

1. ~~`communication.service.js` — `listLiveClasses` missing parent scoping~~ — **FIXED in Phase A** (verified in `19-phaseA-security-bugfixes.test.js`).
2. ~~`assignments.service.js` — incomplete teacher assignment scoping~~ — **FIXED in Phase A** (`listAssignments`, `createAssignment`, `updateAssignment`, `deleteAssignment`, `listSubmissions` enforce `assertTeacherAssignedToSectionSubject`/`getTeacherAssignedScopes`; verified in `19-phaseA-security-bugfixes.test.js`).
3. ~~`files.service.js` — teacher access to `assignment_submission` files~~ — **FIXED in Phase A** (`listFiles` and `assertCanReadFile` restrict teachers to assigned sections and, when linked via `submissionUrl`, to the assignment's `(sectionId, subjectId)`; verified in `19-phaseA-security-bugfixes.test.js`).
4. ~~`analytics/parentDashboard.service.js` — feedback sort & `maxMarks`~~ — **FIXED in Phase A** (ordered by `gradedAt`/`attempt.gradedAt`/`submittedAt`, returns `question.marks`, filtered to `status: 'graded'`, and merged feedback sorted chronologically; verified in `19-phaseA-security-bugfixes.test.js`).
5. **Credential hygiene note:** Earlier in the session, a connection string contained an unescaped special character (`@`). Rotating the local dev password and URL-encoding special characters in `.env` is recommended.
6. **Data gap (user-supplied content pending):** 15 of 16 board × grade slots have `0` subjects/chapters/topics; all 4 boards have `0` exam patterns; `StudyMaterial`, `Assessment`, `Assignment`, and `AiVideo` tables are empty (as required — awaiting user-uploaded content).

---

## Requirement-by-Requirement Detailed Audit

### 1. Multi-board curriculum management — *Fully implemented and tested (backend on `lms_test`; Phase C migration pending on `lms_db`)*
- **Completed:** `Board` (`isActive` guard on school creation), `GradeLevel`, `Subject` (`curriculumVersion`, soft archive/restore), `Chapter` (soft archive/restore), `Topic` (`learningObjectives`, soft archive/restore), `CurriculumVersion` CRUD (`/api/v1/curriculum/versions`), `ExamPattern` models; board/grade/school isolation; role-scoped `listTeacherAssignments`; duplicate code guards; exam pattern marks-sum validation; idempotent JSON `POST /api/v1/curriculum/import` (`super_admin`); unified CSV/Excel (`.xlsx`)/JSON import workflows (`/api/v1/imports`) with header-only empty templates, zero-write preview, duplicate/validation error reports, atomic commit, and school-isolated `ImportJob` history.
- **Pending / Missing:** Apply additive migration `20261231110000_phaseC_curriculum_bulk_imports` to `lms_db` (after backup & explicit approval); frontend builder/browser/import UI.
- **DB changes:** **Pending on `lms_db`** (`20261231110000_phaseC_curriculum_bulk_imports`).
- **External providers:** None.

### 2. Multiple user roles & access control — *Fully implemented and tested (backend) / Partially implemented (frontend)*
- **Completed:** 6 roles (`student`, `teacher`, `parent`, `school_admin`, `academic_coordinator`, `super_admin`), bcrypt password hashing, HS256 JWT + `tokenVersion` revocation (including on deactivation and password reset), inactive user/school blocking, parent-child linking, tenant isolation via `resolveSchoolId`, audit logging, anti-enumeration password-reset & single-use activation token workflow (`POST /api/v1/auth/password-reset/request|confirm`, `POST /api/v1/users/:id/issue-activation`), frontend `ProtectedRoute` + 6 role layouts.
- **Missing:** Real email provider to deliver reset/activation tokens (`deliveryStatus: 'skipped'` until configured), password-change & account-management UI, granular custom permissions if needed.
- **DB changes:** **Pending on `lms_db`** (`PasswordResetToken` in `20261231110000_phaseC_curriculum_bulk_imports`).

### 3. Student dashboard — *Fully implemented and tested (backend) / Waiting for frontend*
- **Completed:** `GET /api/v1/analytics/student-dashboard` returning 12 live-data sections (`profile`, `academics`, `subjects`, `progress`, `upcomingExams`, `assignments`, `attendance`, `assessmentResults`, `chapterLocks`, `recommendations`, `announcements`, `notifications`), strictly student-scoped.
- **Missing:** React Student Portal pages consuming the endpoint.
- **DB changes:** None.

### 4. Digital learning materials — *Partially implemented*
- **Completed:** 11 `MaterialType` values, `draft`/`published`/`archived` lifecycle, `storedFileId` link, board/grade/school/published-only enforcement, magic-byte & extension validation, SHA-256 integrity, storage quota advisory locks, safe local download proxy (`X-Content-Type-Options: nosniff`).
- **Missing:** `multipart/form-data` streaming uploads (currently base64 JSON), real S3 object storage driver (currently `501` stub), video streaming/transcoding, dedicated worked-solutions / practice-question tagging, frontend upload/viewer/library UI.
- **External providers:** Optional S3-compatible object storage (AWS S3 / R2 / MinIO).

### 5. AI-powered personal tutor — *Partially implemented / Waiting for configuration*
- **Completed:** Pluggable real LLM adapters (`geminiProvider.js`, `openaiProvider.js`), honest `503` when unconfigured (no fake replies), lexical RAG strictly scoped to published school/board/grade materials, performance-aware prompt builder, prompt-injection delimiters, conversation history, rate limiting (`aiTutorLimiter`), AI quota tracking, audit logging.
- **Missing:** Configured LLM API key in `.env`, PDF/DOCX/PPTX/XLSX text extraction (currently `text/plain` & `text/csv` only), embeddings + vector DB (`pgvector`/Qdrant), SSE token streaming, frontend chat UI.
- **DB changes (optional):** `sources`/`mode` on `AiTutorMessage`, `provider`/`model` breakdown on `AiUsageLog`, `MaterialChunk` + `pgvector`.

### 6. AI animated concept video generation — *Partially implemented / External provider required*
- **Completed:** `AiVideo` schema & migration deployed to both `lms_test` and `lms_db`; real-LLM script/storyboard generator, pluggable `externalHttpProvider.js`, honest `503` when unconfigured, `draft -> approved -> published` / `rejected -> reopen` workflow, retry limits, `StudyMaterial` & `StoredFile` linking, HLS/DASH-ready metadata, audit logs.
- **Missing:** Video rendering provider credentials/pipeline, LLM key for script generation, background worker queue (BullMQ + Redis) & signed webhooks, FFmpeg HLS/DASH transcoder/CDN, thumbnail generator, frontend creator/reviewer/player UI.

### 7. Assessments & examination management — *Fully implemented and tested (backend deployed to both `lms_test` and `lms_db`)*
- **Completed:**
  - All 7 `QuestionType` values (`mcq`, `multiple_select`, `fill_in_the_blank`, `matching`, `numerical`, `short_answer`, `long_answer`).
  - Server-side `durationMinutes` + `endsAt` timer enforcement (`expiresAt`, `remainingSeconds`, `isExpired`, `403` + audit log), atomic concurrent/duplicate submit guard, publish marks-sum validation.
  - **Phase 1 P0 fixes:** hierarchy & school/board/grade validation on `updateAssessment`, post-publish & post-attempt structural edit locks (`409 Conflict`), student section & grade-level enforcement, consistent teacher assignment scoping across assessments & attempts, strict numerical/matching parsing, unknown & duplicate `questionId` rejection.
  - **Phase 2 validation & grading:** deployed on both `lms_test` and `lms_db`; strict validation for all 7 types, backward-compatible dual `matching` formats, configurable `numericTolerance` & `numericUnit`, `partialCredit`, `negativeMarks` (blank-safe, total clamped `>= 0`), `maxWords`/`maxChars` limits, `gradedAt`, incremental subjective grading (`status = 'submitted'`, `pendingGradingCount`, `pendingQuestionIds`).
  - **Phase 3 (Phase B) lifecycle, bank, autosave, results control & analytics:** `QuestionBankItem` CRUD (`/api/v1/question-bank`) with subject/chapter/topic/difficulty/tag/search filters, archive/restore, and `POST /api/v1/assessments/:id/questions/from-bank`; `@@unique([assessmentId, orderIndex])`; `scheduledAt`/`endsAt` exam window & advisory-locked `maxAttempts`; `DELETE` & `unpublish` assessment (blocked when attempts exist); `POST /attempts/:id/autosave`, resume via `GET /attempts/:id`, and `POST /attempts/:id/auto-submit` for expired attempts; `isResultPublished` toggle + `POST /assessments/:id/publish-results` (strictly masking scores & notifications & dashboards until released); post-grade `explanation` review (answer keys always hidden from students/parents); configurable `passPercentage` preserving strict `> 70%` chapter progression; deterministic shuffling (`shuffleQuestions`, `shuffleOptions`); `GET /api/v1/assessments/:id/analytics` (summary, median, stddev, histogram, section breakdown, item & distractor analysis) & CSV export with formula-injection neutralization.
- **Pending / Remaining:**
  - Background cron sweeper for unattended expired attempts (manual/client/staff `POST /attempts/:id/auto-submit` endpoint is ready).
  - Frontend builder, question bank, exam-taker UI with live countdown & autosave, grading queue, and analytics screens.

### 8. Chapter progression & unlocking — *Fully implemented and tested (backend) / Waiting for frontend*
- **Completed:** Strict `> 70%` unlock rule (`70.00%` stays locked, `70.01%` unlocks), teacher override restricted by teaching assignment with mandatory `overrideReason` + `CHAPTER_PROGRESSION_OVERRIDDEN` audit log.
- **Missing:** Student notification specifically on chapter unlock/override event (optional enhancement), unlock history log table (currently only latest `overriddenAt` stored), frontend roadmap & override UI.

### 9. Teacher dashboard — *Partially implemented / Waiting for frontend*
- **Completed:** `GET /api/v1/analytics/teacher-overview` scoped to active teaching assignments; full backend modules for lesson plans, materials, assessments, attempts (`pendingGradingCount`), assignments, attendance, AI videos, and messaging.
- **Missing:** Aggregated pending-grading queue summary endpoint (combining subjective attempts + ungraded assignment submissions), assignment/live-class teacher-assignment scoping fixes (#2–#3), frontend Teacher Portal UI.

### 10. Parent dashboard — *Fully implemented and tested (backend) / Waiting for frontend*
- **Completed:** `GET /api/v1/analytics/parent-dashboard` with multi-child support, strict `assertParentOwnsStudent`, attendance, results, chapter locks, assignments, feedback, alerts, recommendations, announcements, and notifications.
- **Missing:** Fix `assessmentFeedbackRaw` ordering (`id: 'desc'` → timestamp) and `maxMarks` (#4); fix `listLiveClasses` parent filtering (#1); frontend Parent Portal UI with child switcher.

### 11. School administration — *Fully implemented and tested (backend on `lms_test`; Phase C migration pending on `lms_db`) / Waiting for frontend*
- **Completed:** School profile, user CRUD & parent-student links, academic years, classrooms, sections, teacher-subject assignments, timetable/holiday/calendar management, attendance, audit logs, school overview analytics, bulk student/teacher/parent CSV/XLSX/JSON imports with zero-write preview, duplicate/conflict detection, advisory-locked seat-limit enforcement, no-password-leak activation queueing, idempotent academic-year rollover (`preview` & `execute`), and school summary/CSV/XLSX reports (`students`, `teachers`, `enrollments`, `teacher-assignments`, `curriculum`) with formula-injection neutralization and `nosniff`.
- **Pending / Missing:** Apply additive migration `20261231110000_phaseC_curriculum_bulk_imports` to `lms_db` (after backup & explicit approval); PDF report format (CSV/XLSX implemented); dedicated school settings API beyond existing profile fields; frontend School Admin Portal UI.

### 12. AI analytics & performance prediction — *Not implemented*
- **Completed:** Only underlying raw tables (`AssessmentAttempt`, `QuestionResponse`, `ChapterProgression`, `AssignmentSubmission`, `StudentAttendance`) and basic descriptive rollups exist.
- **Missing:** Entire intelligence layer — explainable weak-student risk detection, topic/chapter learning-gap identification, trend analysis (improvement/decline), score/pass predictions (clearly marked distinct from actual scores, gated on minimum data sufficiency), personalized improvement plans, revision & material recommendations, frontend dashboards.
- **DB changes:** New tables for `StudentRiskScore`/`RiskAlert`, `LearningGap`, and `ImprovementPlan`.

### 13. Assignments & project management — *Partially implemented*
- **Completed:** CRUD, section/school isolation, upsert submission, `maxMarks` guard, assignment-scoped teacher grading, feedback, audit logs, creation notifications.
- **Missing:** Teacher assignment scoping on create/update/delete/list/listSubmissions + `assignment_submission` file scoping (#2–#3), `storedFileId` FK link on `AssignmentSubmission`, `isLate` flag & late policy, resubmission history (currently overwrites via upsert), project milestones/groups/rubrics, assignment analytics, frontend UI.

### 14. Live classes & communication — *Partially implemented / External provider required*
- **Completed:** Announcements (role & section scoped), direct teacher-parent messaging with notification dispatch, live-class CRUD with time validation.
- **Missing:** Fix `listLiveClasses` parent scoping (#1), real video meeting provider (Zoom/Meet/LiveKit/Daily/Jitsi) & join tokens, WebSocket/SSE real-time chat & presence, classroom chat & structured doubt-clearing threads, threaded message replies, live-class attendance & recordings, frontend UI.

### 15. Attendance & timetable management — *Partially implemented*
- **Completed:** Student & teacher bulk attendance with summaries & absence/late notifications; timetable CRUD with section, teacher, and case-insensitive trimmed room overlap prevention (advisory locks) + full audit logs; holidays & calendar events.
- **Missing:** Attendance correction audit trail (previous vs new status), leave request/approval workflow, holiday conflict checks, automated periodic attendance reports (CSV/PDF + scheduled email), substitute teacher assignment, frontend register/grid/calendar UI.

### 16. Notifications — *Partially implemented / External provider required*
- **Completed:** All 6 automatic internal in-app triggers (exams, assignments, absences/lates, live classes, graded results, announcements), deduplication (`metadata.dedupeKey`), per-channel preferences (`NotificationPreference`), `NotificationDelivery` tracking, `NoopEmailProvider` / `NoopSmsProvider`.
- **Missing:** Real email provider (SMTP/SES/SendGrid/Resend), real SMS provider (Twilio/SNS/MSG91), background retry queue & dead-letter handling, advance reminder jobs (e.g., 24h before exams/deadlines), notification triggers for teacher feedback & chapter unlocks, frontend notification center & preferences UI.

### 17. Security, scalability & data protection — *Partially implemented*
- **Completed:** Helmet, CORS, rate limiters, body limits, AES-256-GCM field encryption, HS256 JWT + `tokenVersion` revocation, RBAC, multi-tenant isolation, magic-byte file checks, audit logging, verified PostgreSQL 17 custom-format backups (`database_backups/`).
- **Missing:** Automated scheduled backups + tested restore drill runbook, Redis-backed distributed rate limiting/caching, refresh token / `HttpOnly` cookie session option, encryption key rotation versioning, DPDP/GDPR data export & retention workflows, monitoring/structured logging, frontend password-change & session UI.

### 18. Super administrator portal — *Partially implemented / External provider required*
- **Completed:** School CRUD & active/inactive toggle, platform settings, subscription plans & subscriptions (seat/storage/AI limit sync + advisory-locked seat enforcement), manual `PaymentRecord` ledger, platform overview, audit log explorer.
- **Missing:** Real payment gateway (Razorpay/Stripe) + signed webhook idempotency, automated subscription expiry / `past_due` enforcement, invoice generation, downloadable platform reports (CSV/PDF), system health metrics dashboard, global cross-school user search, frontend Super Admin Portal UI.

---

## Prioritized Development Roadmap (One Phase at a Time — Awaiting Approval)

Each phase preserves existing functionality, adds unit + `lms_test` integration tests, requires approval before applying any `lms_db` migration (with fresh backup), and avoids inserting fake educational data.

### 1. Phase A — Cross-Module Security & Bug Fix Pack *(Completed 2026-12-31 — No DB migration)*
- Fixed `listLiveClasses` parent scoping (`communication.service.js`).
- Enforced `assertTeacherAssignedToSectionSubject` / `getTeacherAssignedScopes` across `assignments.service.js` (`list`, `create`, `update`, `delete`, `listSubmissions`, `grade`).
- Restricted `assignment_submission` file listing and reads/downloads for teachers in `files.service.js`.
- Fixed `parentDashboard.service.js` feedback ordering (timestamp), `status: 'graded'` filter, and `maxMarks`.
- Verified with `tests-integration/19-phaseA-security-bugfixes.test.js` (`36 / 36` unit, `87 / 87` integration).

### Stage 1 — Completed & Deployed to `lms_db`
1. **Phase B — Requirement 7 Phase 3: Exam Lifecycle, Autosave, Results Control & Analytics *(Deployed to `lms_test` and `lms_db`)*:**
   - Verified with `tests-integration/20-req7-phase3-lifecycle-bank-analytics.test.js` (`37 / 37` unit, `91 / 91` integration).

### Stage 2 — Remaining Core Backend Features *(No paid external APIs)*
3. **Phase C — Curriculum & School Admin Bulk Import/Export (Req 1 & Req 11) *(Completed 2026-12-31 on `lms_test`; migration `20261231110000_phaseC_curriculum_bulk_imports` pending on `lms_db`)*:**
   - CSV/Excel (`.xlsx`)/JSON import workflows, header-only templates, zero-write preview, duplicate/conflict detection, advisory-locked seat limits, atomic commits, and `ImportJob` history for curriculum, students, teachers, and parents.
   - `Board.isActive`, `Topic.learningObjectives`, `Subject`/`Chapter`/`Topic` soft archive/restore, `CurriculumVersion` API, role-scoped `listTeacherAssignments`, idempotent academic-year rollover, school summary & CSV/XLSX report exports, and anti-enumeration password-reset/activation workflow.
   - Verified with `tests/phaseC.test.js` and `tests-integration/21-phaseC-curriculum-bulk-imports.test.js` (`44 / 44` unit, `100 / 100` integration).
4. **Phase D — Assignments & Attendance Enhancements (Req 13 & Req 15):**
   - `isLate` flag, `storedFileId` FK on `AssignmentSubmission`, resubmission history, rubrics, project milestones.
   - Attendance correction audit diff, holiday conflict warning, leave-request workflow, automatic summary exports.
5. **Phase E — Explainable AI Analytics & Improvement Plans (Req 12):**
   - Deterministic weak-student risk scoring, topic/chapter gap detection, trend tracking, data-sufficiency-gated predictions, persisted `ImprovementPlan` + revision/material recommendations.
6. **Phase F — Teacher Queue, Doubt Threads & Operational Hardening (Req 9, Req 14, Req 17):**
   - Unified teacher pending-grading queue endpoint; threaded `DoubtThread`/`DoubtReply` & message replies; backup verification script + restore drill on `lms_test`; DPDP data-export endpoint.

### Stage 3 — Frontend Portals (All 6 Roles, Connected to Live APIs)
7. **Phase G — Shared UI System & Core Auth/Profile/Notifications:**
   - Shared tables, filters, pagination, file uploader, modals, loading/empty/error states, password change, notification bell & preferences.
8. **Phase H — Student Portal (Req 3, 4, 5, 6, 7, 8, 13, 14, 15):**
   - Dashboard, syllabus & chapter unlock roadmap, materials viewer, AI tutor chat, AI video library, exam-taking UI with live countdown & autosave, results, assignments, timetable/attendance, messages.
9. **Phase I — Teacher Portal (Req 4, 6, 7, 8, 9, 12, 13, 14, 15):**
   - Overview, classes/subjects, lesson plans, material upload, assessment builder + question bank + grading queue + analytics, AI video creator/editor, assignments, attendance register, progression override, weak-student alerts, messaging.
10. **Phase J — Parent Portal (Req 10, 13, 14, 15, 16):**
    - Multi-child switcher, dashboard, published results, chapter progress, assignments, attendance, exam/live-class schedules, teacher feedback, messaging.
11. **Phase K — School Admin & Academic Coordinator Portals (Req 1, 2, 6, 11, 15):**
    - School profile, bulk student/teacher CSV import preview, classes/sections/assignments, timetable conflict editor, attendance & reports, curriculum manager, AI video approval queue, audit logs.
12. **Phase L — Super Admin Portal (Req 1, 17, 18):**
    - Multi-board curriculum import/versioning, school lifecycle, plans/subscriptions/payments, AI & storage quotas, platform settings, security/audit logs, system health & reports.

### Stage 4 — External Provider Integrations *(When Credentials Are Ready)*
13. **Phase M — External Services Wiring:**
    - AI Tutor LLM key (`GEMINI_API_KEY` or `OPENAI_API_KEY`) + PDF parser + optional `pgvector`.
    - AI Video rendering provider + BullMQ/Redis queue + HLS/DASH transcoder + S3 storage driver.
    - Email (SMTP/SES/SendGrid) & SMS (Twilio/SNS/MSG91) adapters + retry queue.
    - Video meeting provider (LiveKit/Zoom/Meet/Jitsi) + WebSocket real-time chat.
    - Payment gateway (Razorpay/Stripe) + webhook verification + subscription expiry job.

---

**Next step:** Review this audit and approve which phase to begin (recommended: **Phase A — Cross-Module Security & Bug Fix Pack**). No application code or database changes have been made during this audit.
