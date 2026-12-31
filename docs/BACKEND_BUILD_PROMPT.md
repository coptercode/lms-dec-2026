# Build the backend for a multi-board school LMS

You are a senior backend engineer. Build the backend only (REST API plus workers) for the LMS described here and in docs/LMS_detailed_requirements.pdf (the full requirements). Boards: Tamil Nadu State Board, CBSE, ICSE, ISC. Classes 9 to 12. ICSE and ISC are separate contexts.

## 1. Stack
- Node.js 24 LTS, TypeScript (strict, ESM), Express 5
- PostgreSQL with Prisma 7. Pin `prisma@7`, `@prisma/client@7`, `@prisma/adapter-pg@7`; also `pg`, `dotenv`
- Prisma 7 needs: `prisma-client` generator with an explicit output, the datasource URL in the Prisma config file (keep the file name that `prisma init` creates), and `PrismaPg` adapter passed to `PrismaClient`
- Zod validation, argon2 passwords, JWT access token plus rotating refresh token, Helmet, CORS allow-list, rate limiting, Pino
- pg-boss for background jobs (uses PostgreSQL, so no Redis yet)
- OpenAPI 3 docs at `/api/docs`; Vitest and Supertest
- docker-compose for local PostgreSQL

## 2. Architecture
Modular monolith. `src/modules/<name>/` holds routes, controller, service, repository, schema and tests.
`src/shared/` holds config (Zod-checked env), prisma client, auth, RBAC, errors, audit, logging.
All routes under `/api/v1`, paginated lists, one error shape `{error:{code,message,details,requestId}}`.
Add `/health/live` and `/health/ready` (ready runs `SELECT 1`).

## 3. Security rules for every module
- Roles: STUDENT, PARENT, TEACHER, COORDINATOR, SCHOOL_ADMIN, CONTENT_REVIEWER, SUPER_ADMIN, SUPPORT
- Check role AND scope (school, campus, class, subject, board, own record) in the service layer
- Every school-owned table has `schoolId`; test that one school cannot read another's data
- Parents see only consented, linked learners
- Re-authentication for role changes, grade overrides, exports, refunds, deletion
- AuditEvent is append-only: grades, attendance, permissions, publishing, exports, billing, support access

## 4. Data model
Use UUID keys, createdAt/updatedAt, foreign keys, indexes, Decimal for marks.
- Identity: School, Campus, User, Role, UserRole, GuardianLink, ConsentRecord, Session
- Academic: AcademicYear, Board, SyllabusVersion, Class, Section, Stream, Subject, Unit, Chapter, Topic, LearningOutcome, Enrolment, TeacherAllocation
- Learning: Lesson, Resource, Bookmark, LearnerNote, TopicProgress, RevisionSchedule
- Assessment: Question, QuestionVersion, Assessment, AssessmentItem, Attempt, Response, Score, Rubric, RegradeRequest
- Progression: ProgressionPolicy (versioned), Evaluation, ChapterUnlock, FacultyOverride, OverrideApproval
- Later phases: Assignment, Submission, LiveClass, AttendanceSession, AttendanceRecord, Timetable, Notification, AIJob, PromptVersion, GeneratedAsset, ReviewDecision, Plan, Subscription, Payment, Invoice, SupportTicket, ExportRequest

## 5. Progression rules (most important)
- Pass only if `earned * 100 > max * threshold`, using Decimal. Threshold 70. 70.00% fails. Never round.
- `max = 0`, an invalid attempt, or ungraded subjective answers: stays locked
- Attempt policy: LATEST (default), HIGHEST or TEACHER_SELECTED; visible before the test
- States: LOCKED, ELIGIBLE, OVERRIDE_PENDING, UNLOCKED, REVOKED
- Store earned, max, attemptId, policy version, threshold, operator, attempt policy, result, time
- Unlock source: AUTO_SCORE or FACULTY_OVERRIDE
- Override: assigned teacher, reason code and written evidence required, coordinator approval if configured; the original score never changes
- Finalize, evaluate and unlock in ONE transaction; unique (studentId, chapterId) on ChapterUnlock; idempotency key on submit; notify after commit
- Regrade creates a new Evaluation; history is never overwritten
- No carry-over to another syllabus without approved equivalency
- Bulk unlock needs permission, reason, preview, confirmation and one audit event per student

Assumptions (the requirements do not settle these; keep them configurable):
1. The next chapter unlocks only when EVERY required topic assessment in the current chapter passes.
2. The first chapter of each subject starts unlocked.
3. A later lower retake does not remove an unlock.
4. A regrade that drops below the threshold flags the unlock for coordinator review.

Required tests: 70.01 unlocks; 70.00 and 69.99 stay locked; 69.995 stays locked; 40 with approved override unlocks and score stays 40; pending or rejected override stays locked; regrade 69 to 72 unlocks; duplicate submit gives one unlock; other syllabus gets no carry-over.

## 6. Phases (stop after each for my review)
1. Foundation: project setup, Docker Postgres, Prisma, migrations, seed, health checks, errors, logging, CI
2. Identity: register/invite, login, OTP, reset, refresh, session revoke, RBAC, tenant scope, audit
3. Curriculum: boards to topics, syllabus versions, import with preview and rollback, enrolment
4. Learning: topic package, progress, resume position, bookmarks, notes, uploads via signed S3 URLs with malware-scan status
5. Assessment and progression: question bank, attempts, autosave, server-side cutoff, auto and rubric grading, results, section 5 in full
6. School workflows: assignments, attendance, timetable, parent view, notifications, analytics, interventions
7. AI and video: provider interface with a mock, tutor grounded in approved content with citations, no answers during graded tests, job states (queued, running, retrying, failed, review-required, completed, published), review before publishing
8. Live classes, billing and support: provider interfaces with mocks, verified and idempotent webhooks; then security and load testing (p95 under 500 ms for ordinary reads)

## 7. Deliver per phase
Code, migration, tests, updated OpenAPI, `.env.example`, README steps. Never fake a passing test or leave silent TODOs; list what is not done.
