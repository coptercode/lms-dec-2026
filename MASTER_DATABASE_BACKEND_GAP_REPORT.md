# Master Database & Backend Gap Report

**Project:** `C:\Users\kalia\OneDrive\Desktop\learning-management`  
**Reference:** `lms-db-export.zip` → `lms_database.sql` (PostgreSQL 19.0 dump, 12,259 lines, 472,781 bytes)  
**Date:** 2026-12-31  
**Mode:** Read-only analysis (no code, schema, migration, or database changes made)

---

## 1. Executive Summary & Architectural Guardrails

The reference SQL export (`lms_database.sql`) models a broad, enterprise multi-tenant K-12 LMS with **120 public tables** (+ 11 `pgboss` queue tables), **79 public enums**, **325 foreign keys**, **320 indexes** (93 unique, 20 partial unique), **5 CHECK constraints**, and **2 append-only immutability triggers** on `AuditEvent`.

Our existing LMS (after Phases 1–4C) has **61 Prisma models (62 base tables)**, **36 enums**, **168 foreign keys**, **190 indexes**, **5 CHECK constraints**, **29 Express modules** (~230 routes), **52/52 passing unit tests**, and **123/123 passing integration tests** against `lms_test`.

### Critical Design Decisions (Do Not Violate)
1. **Enhance, do not replace:** Preserve all Phase 1–4C models, APIs, tests, and working workflows.
2. **Avoid reference-export duplication:** The reference SQL actually contains **two overlapping curriculum/LMS stacks** (a formal versioned `SyllabusVersion/Unit/Lesson/Resource/Assessment/Attempt` stack *and* a parallel `Course/CourseTask/ManagedSubject/VideoLecture/Examination/ExamSession` stack). We must **not** duplicate those models in Prisma — keep our single authoritative hierarchy (`Board → GradeLevel → SubjectCatalog/Subject → Chapter → Topic → StudyMaterial / AiVideo / Assessment`).
3. **Keep exactly 4 active roles:** Our project enforces **Admin (`super_admin`)**, **Faculty (`teacher`)**, **Student (`student`)**, and **Parent (`parent`)**. Reference roles (`SCHOOL_ADMIN`, `COORDINATOR`, `CONTENT_REVIEWER`, `SUPPORT`) must **not** be re-introduced into active RBAC.
4. **Database protection:** Work exclusively on `lms_dev` and `lms_test`. **Never** modify `lms_db` (currently at 7 migrations / 50 tables / 6 users / 1 subject `MATH-10`) without separate explicit approval.
5. **No fake data or fake integrations:** No fabricated syllabus, school, or user records; unconfigured external providers stay honestly reported as unconfigured.

---

## 2. Quantitative Schema Comparison

| Metric | Reference (`lms_database.sql`, PG 19.0) | Current LMS (`lms_dev` / `lms_test`, PG 17) | Current `lms_db` (Untouched) |
| :--- | :---: | :---: | :---: |
| Public base tables (incl. `_prisma_migrations`) | **120** (+11 `pgboss` = 131) | **62** (61 models) | **50** |
| Public enums | **79** (+1 `pgboss.job_state`) | **36** | **25** |
| Foreign keys | **325** | **168** | **122** |
| Indexes (unique / non-unique) | **320** (93 unique, 20 partial) | **190** | **138** |
| CHECK constraints | **5** | **5** | **0** |
| DB triggers / functions | **2 triggers** (`AuditEvent` append-only), 7 funcs | **0** | **0** |
| Backend modules / routes | Reference SQL only | **29 modules** (~230 routes) | — |
| Automated tests passing | — | **52 unit / 123 integration** | — |

---

## 3. Audit of All 25 Backend Functional Areas

Legend: **COMPLETE** (production-ready DB + API + validation + RBAC + isolation + tests), **PARTIAL** (core works, meaningful reference features/hardening missing), **MISSING** (not yet implemented), **EXT** (requires real external provider).

| # | Area | DB Model(s) | Validation | Routes / Service | RBAC / Isolation | Tx / Error | Tests | Status | Priority | Key Gaps vs. Reference |
| :-: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :-: | :--- |
| 1 | **Auth & User Profiles** | `User`, `PasswordResetToken`, `UserInvitation` | Good (Zod) | `auth`, `users`, `invitations` | Strict 4-role + `tokenVersion` | Good | Strong | **PARTIAL** | **P0** | Missing `Session` (refresh-token rotation/family revocation, `lastReauthAt`, IP/UA tracking), `MfaChallenge` (TOTP + recovery codes), `emailVerifiedAt`/`phoneVerifiedAt`, `lastLoginAt`, `deletedAt`/`isAnonymized`, `PENDING_EMAIL` change verification, and `ConsentRecord`/`DataRequest`. |
| 2 | **Admin & Institution Mgmt** | `School`, `AcademicYear`, `ClassRoom`, `Section`, `PlatformSetting` | Good | `schools`, `academics` | Admin-only + tenant isolation | Good | Strong | **PARTIAL** | **P2** | Missing `Campus`, `Department`, `Room` (normalized instead of string), `School.status`/`suspendReason`/`suspendedAt`, `TenantFeatureFlag` (per-school toggles), `SupportTicket`. |
| 3 | **Faculty Mgmt** | `TeacherProfile`, `TeacherSubjectAssignment` | Good | `users`, `curriculum`, `invitations` | Strict | Good | Good | **PARTIAL** | **P2** | Missing `FacultyProfile` fields (`designation`, `qualification`, `specialization`, `experienceYears`, `employmentStatus`, `profileCompletedAt`), `FacultyExpertise`, allocation lifecycle (`status`, `endedAt`, `endedReason`, `responsibility`, `assignedById`), `TimetableSubstitution`. |
| 4 | **Student Enrolment** | `StudentProfile`, `StudentEnrollmentHistory` | Good | `academics`, `users`, `invitations` | Strict | Atomic rollover tx | Good | **PARTIAL** | **P1** | Missing `Enrolment` status (`ACTIVE`/`WITHDRAWN`/`TRANSFERRED`) & `approvalStatus`, `StudentSubjectSelection` (electives for Classes 11–12), `profileCompletedAt`, `invitedByFacultyId`. |
| 5 | **Parent & Guardian Links** | `ParentStudent` | Good | `users/parent-links`, `invitations` | Strict | Good | Good | **PARTIAL** | **P1** | Missing `GuardianLink.status` (`PENDING`/`APPROVED`/`REVOKED`), `approvedById`/`approvedAt`/`revokedAt`, `ConsentRecord` (minor data/recording consent evidence & method), `ParentConcern`, `MeetingRequest` (PTM booking). |
| 6 | **Curriculum & Subjects** | `Board`, `GradeLevel`, `SubjectCatalog`, `Subject`, `SchoolSubjectConfig`, `Chapter`, `Topic`, `CurriculumVersion`, `ExamPattern` | Strong | `boards`, `curriculum`, `subject-catalog`, `imports` | Strict | Atomic import tx | Strong | **PARTIAL** | **P2** | Missing `Stream` (Science/Commerce/Arts for Classes 11–12), `Medium` (English/Tamil/Hindi), `PaperComponent` (Theory/Practical/Project/Internal), `Unit` grouping, `LearningOutcome` (code, statement, Bloom level), `Topic.prerequisites`/`difficulty`/`estimatedMinutes`, `Subject.subjectType` (Compulsory/Elective/Language/Practical), curriculum import rollback (`ROLLED_BACK`). |
| 7 | **Learning Materials** | `StudyMaterial`, `StoredFile` | Good | `study-materials`, `files` | Strict | Good | Good | **PARTIAL** | **P2** | Missing `StudyMaterial` rich metadata (expanded categories like `FORMULA_SHEET`, `PREVIOUS_PAPERS`, `PRACTICAL_MANUAL`; `author`, `publisher`, `edition`, `pageCount`, `allowDownload`, `copyrightOwner`, `license`), `MaterialBookmark`, `LearnerNote`/`PersonalStudyNote`, content review/version lineage (`versionNumber`, `previousVersionId`). |
| 8 | **Video Lectures & Progress** | `AiVideo`, `ContentProgress` | Strong (Phase 4C) | `content-progress`, `ai-videos` | Strict | Good (`P2002` retry) | Good | **PARTIAL** | **P1** | Missing dedicated interactive video features: `InteractiveQuestion` (in-video quizzes at timestamps), `LectureBookmark`, `LectureNote`, `LectureDoubt` (timestamped Q&A answered by faculty), `replayCount`, `subtitleUrl`, `keyConcepts[]`/`formulas[]`/`markersJson`. |
| 9 | **Content Assignment** | `ContentAssignment` | Strong (Phase 4C) | `content-assignments` | Strict | Good | Good | **COMPLETE** (Backend) | — | Backend complete; optional future enhancement for group/batch targets (`STUDENT_GROUP`). |
| 10 | **Live Classes & Recordings** | `LiveClass`, `LiveClassAttendance` | Good (Phase 4C) | `communication` | Strict on attendance; **check `create/update/delete` live-class teacher ownership** | Good | Good | **PARTIAL** | **P1** | Missing `isLocked`, `recordingEnabled`, `recordingConsentCheckedAt`, `startedAt`/`endedAt`, `LiveClassParticipant` (`isMuted`, `removedAt`, `recordingConsentSnapshot`, join/leave audit), `LiveClassChatMessage` (moderated chat), `LiveClassRecording` (`status`, consent-withdrawal blocking, `retentionPeriod`). **Security gap:** verify `updateLiveClass` / `deleteLiveClass` enforce teacher ownership/assignment (currently only school-scoped!). |
| 11 | **Attendance** | `StudentAttendance`, `TeacherAttendance`, `AttendanceCorrectionLog`, `LeaveRequest` | Strong (D1 + 4C) | `attendance`, `leave-requests` | Strict | Good | Strong | **PARTIAL** | **P2** | Missing `AttendanceSession` header (`timetableSlotId`, `lockedAt` to freeze finalized registers). Core marking, bulk duplicate rejection, correction audit log, and leave workflow are solid. |
| 12 | **Assignments & Projects** | `Assignment`, `AssignmentSubmission`, `ProjectMilestone`, `SubmissionRevision` | Strong (4C) | `assignments` | Strict | Good | Strong | **PARTIAL** | **P2** | Missing `Rubric` (normalized reusable criteria + `rubricScoresJson` on submission), `AssignmentGroup` & `AssignmentGroupMember` (group projects), `feedbackPublished`/`feedbackPublishedAt` control, `PracticalRecord` (lab experiment records + viva marks + verification), `PortfolioItem` (student project/artifact showcase). |
| 13 | **Question Bank** | `QuestionBankItem` | Strong (Req 7 P2/P3) | `question-bank` | Strict | Good | Strong | **PARTIAL** | **P2** | Missing immutable `QuestionVersion` lineage (`versionNumber`, `isLocked`) so editing a bank item never breaks historical references, `Rubric` link, `imageUrl`, and `ASSERTION_REASON` question type (if needed for CBSE/ISC). |
| 14 | **Examinations & Assessments** | `Assessment`, `Question`, `ExamPattern` | Strong (Req 7 P1–P3) | `assessments` | Strict | Good | Strong | **PARTIAL** | **P2** | Missing `Assessment` version lineage (`lineageId`, `versionNumber`, `previousVersionId`), `category` (`UNIT_TEST`/`QUARTERLY`/`HALF_YEARLY`/`ANNUAL`/`MOCK_EXAM`/`PREVIOUS_PAPER`), `mode` (`PRACTICE`/`EXAM`/`CHALLENGE`), `isRequiredForProgression`, `ProgressionPolicy` (school-versioned threshold/operator/policy instead of hardcoded `>70%`!). |
| 15 | **Attempts & Grading** | `AssessmentAttempt`, `QuestionResponse`, `ChapterProgression` | Strong (Req 7 P1–P3) | `attempts`, `progression` | Strict | Good | Strong | **PARTIAL** | **P1** | Missing `Score` versioning (`earnedMarks`, `maxMarks`, `isFinal`, `reason` for re-grading history), `RegradeRequest` (student dispute/review workflow), `tabSwitchCount` & `reviewFlagsJson` (exam integrity/flagging), `submitIdempotencyKey` (explicit idempotency token), `FacultyOverride` + `OverrideApproval` (two-step override workflow vs. direct override), `Evaluation` audit snapshot record. |
| 16 | **Performance & Analytics** | Computed via queries | Good | `analytics` | Strict | Read-only | Good | **PARTIAL** | **P2** | Missing `Intervention` (at-risk student action plan with owner, evidence, due date, outcome), `weakTopics[]` persistence on attempts, `CourseCompletionRecord` / certificate numbers. |
| 17 | **Calendar & Reminders** | `Holiday`, `CalendarEvent`, `Reminder` | Strong (D1 + 4C) | `scheduling`, `reminders` | Strict | Good | Strong | **COMPLETE** (Backend) | — | Backend complete; missing **background scheduler** (`pgboss`/cron) to dispatch due reminders automatically and `TimetableSubstitution` for teacher absences. |
| 18 | **Notifications & Delivery** | `Notification`, `NotificationPreference`, `NotificationDelivery` | Good | `notifications` | Strict | Good | Good | **PARTIAL / EXT** | **P1** | Missing `idempotencyKey`, `scheduledFor`, `attemptCount`, `maxRetries`, `isCritical`, `templateKey`, `quietHoursStartMinute`/`quietHoursEndMinute`/`timezone`, and `DEFERRED_QUIET_HOURS` status. **External SMTP/SMS/Push providers unconfigured.** |
| 19 | **Communication & Messaging** | `Announcement`, `Message`, `LiveClass` | Good | `communication` | Strict on announcements/messages | Good | Good | **PARTIAL** | **P2** | Missing `NoticeAcknowledgment` (read/confirm receipts for critical notices), `MessageChannel` (`CLASS_ANNOUNCEMENT`/`SUBJECT_QA`/`TEACHER_PARENT`), `MessageChannelMute`, `ModerationAction` + `ModeratedMessageStatus` (report/hide/remove/mute/lock for safe school messaging), `ParentConcern`, `MeetingRequest`. |
| 20 | **AI Tutor** | `AiTutorSession`, `AiTutorMessage`, `AiUsageLog` | Good | `ai-tutor` | Strict (student-only + quota) | Honest 503 | Good | **PARTIAL / EXT** | **P2** | Missing `PromptVersion` (versioned system prompts), `uncertain` & `blockedReason` flags, `citationsJson` persistence, `reportedAt`/`reportReason`/`escalatedAt` (student flag & teacher escalation workflow). **LLM provider key unconfigured.** |
| 21 | **AI Educational Videos** | `AiVideo`, `AiUsageLog` | Good | `ai-videos` | Strict workflow | Good | Good | **PARTIAL / EXT** | **P2** | Missing generic `AIJob` queue table (idempotencyKey, `promptVersionId`, `maxAttempts`, `PAUSED` state), `GeneratedAsset` + `ReviewDecision` (multi-asset provenance, citations, duplicate detection). **External render provider unconfigured.** |
| 22 | **File Storage** | `StoredFile` | Good (magic bytes + quota) | `files` | Strict | Good | Good | **PARTIAL / EXT** | **P1** | Missing `ScanStatus` (`PENDING_UPLOAD`/`PENDING_SCAN`/`CLEAN`/`INFECTED`/`SCAN_FAILED`), `scanReport`/`scannedAt`, presigned upload tokens (`uploadTokenHash`/`uploadTokenExpiresAt`/`uploadTokenConsumedAt`), `declaredMimeType`/`expectedSizeBytes` verification. **S3 & antivirus scanner unconfigured.** |
| 23 | **Payments & Subscriptions** | `SubscriptionPlan`, `SchoolSubscription`, `PaymentRecord` | Basic | `billing` | Admin-only | Basic | Basic | **PARTIAL / EXT** | **P1** | Missing `Invoice` (`invoiceNumber`, `subtotalPaise`, `taxRateBps`, `taxPaise`, `totalPaise`, `kind`), `Coupon` (`discountType`, `maxRedemptions`, `redemptionCount`), `Refund` workflow (`REQUESTED`/`APPROVED`/`PROCESSED`/`REJECTED`), `Payment` idempotency (`providerOrderId`, `providerPaymentId`, `idempotencyKey`, `flaggedDuplicateForRefund`, `flaggedLateCapture`), `WebhookEvent` (replay/stale/hash protection), `Subscription` lifecycle (`TRIAL`/`PAST_DUE`/`GRACE`/`CANCELLED`, `cancelAtPeriodEnd`, `pendingPlanId`). **Payment gateway unconfigured.** |
| 24 | **Reports & Exports** | On-demand CSV/XLSX (`schoolReports`, `assessmentsAnalytics`) | Good (formula escape) | `schools/:id/reports`, `assessments/:id/analytics/export` | Strict | Good | Good | **PARTIAL** | **P2** | Missing `ExportRequest` (async persisted export jobs for large datasets with `storageKey`, `expiresAt`, `downloadCount`, `PDF` format, report types `ATTENDANCE`/`PROGRESSION`/`INTERVENTIONS`/`PRACTICAL_RECORDS`/`USERS`). |
| 25 | **Audit Logs & Security** | `AuditLog` | Good | `notifications/auditLogsRouter` | Admin-only | **Missing DB trigger!** | Good | **PARTIAL** | **P0** | **Critical P0:** `AuditLog` has **no PostgreSQL append-only immutability trigger** (reference has `prevent_audit_event_mutation()` blocking `UPDATE`, `DELETE`, `TRUNCATE`). Missing `actorRole`, `reason`, `requestId`, `userAgent` columns. Also missing `DataRequest` (privacy export/correction/deletion requests with retention summary) and `ModerationAction`. |

---

## 4. Complete Reference Table Mapping (All 120 Public Tables)

| Reference Table | Current LMS Equivalent | Gap Status | Notes |
| :--- | :--- | :--- | :--- |
| `AcademicYear` | `AcademicYear` | EXISTS | Minor: `updatedAt`, `@db.Date` optional |
| `AIJob` | `AiVideo` job fields | PARTIAL / ADD (P2) | Generic idempotent AI job tracking |
| `Assessment` | `Assessment` | EXISTS / EXTEND (P2) | Add version lineage, `category`, `mode`, `isRequiredForProgression` |
| `AssessmentItem` | `Question` (+ `questionBankItemId`) | EXISTS | OK |
| `Assignment` | `Assignment` | EXISTS / EXTEND (P2) | Add `rubricId`, `isGroupProject` |
| `AssignmentGroup` | — | MISSING (P2) | Group project teams |
| `AssignmentGroupMember` | — | MISSING (P2) | Group project membership |
| `Attempt` | `AssessmentAttempt` | EXISTS / EXTEND (P1) | Add `submitIdempotencyKey`, `selectedByTeacher`, policy snapshot |
| `AttendanceRecord` | `StudentAttendance` | EXISTS | OK |
| `AttendanceSession` | — | MISSING (P2) | Register header + `lockedAt` freeze |
| `AuditEvent` | `AuditLog` | **PARTIAL (P0)** | **Add DB append-only trigger** + `actorRole`, `reason`, `requestId`, `userAgent` |
| `AuthToken` | `PasswordResetToken` | PARTIAL (P1) | Generalize/add `EMAIL_CHANGE` & `OTP_VERIFY` purposes |
| `Board` | `Board` | EXISTS | OK |
| `BoardClass` | `GradeLevel` (has `boardId`) | EXISTS | Equivalent design |
| `Bookmark` | — | MISSING (P3) | Student topic/lesson/material bookmarks |
| `Campus` | — | MISSING (P3) | Multi-campus support per school |
| `Chapter` | `Chapter` | EXISTS | Minor: `estimatedHours` |
| `ChapterUnlock` | `ChapterProgression` | EXISTS / EXTEND (P1) | Link to `Evaluation` & `FacultyOverride` |
| `Class` | `GradeLevel` | EXISTS | Equivalent |
| `ConsentRecord` | — | MISSING (P1) | Parental consent evidence (recording/minor data) |
| `Coupon` | — | MISSING (P2) | Billing discount codes |
| `Course` | `Subject` / `ClassRoom` | EXCLUDED | Duplicate paradigm in reference |
| `CourseCompletionRecord` | — | MISSING (P3) | Optional certificate issuance |
| `CourseTask` | `ContentAssignment` / `Assignment` | EXCLUDED | Duplicate paradigm in reference |
| `CurriculumImport` | `ImportJob` | PARTIAL (P2) | Add rollback (`ROLLED_BACK`) & approval metadata |
| `DataRequest` | — | MISSING (P1) | Privacy EXPORT / CORRECTION / DELETION workflow |
| `Department` | — | MISSING (P3) | Optional school department taxonomy |
| `Enrolment` | `StudentProfile` + `StudentEnrollmentHistory` | PARTIAL (P1) | Add `status` (`WITHDRAWN`/`TRANSFERRED`), `approvalStatus` |
| `Evaluation` | Computed in `attempts.service.js` | MISSING (P1) | Immutable progression evaluation snapshot |
| `ExamQuestionItem` | `QuestionBankItem` | EXCLUDED (dup) | Already covered by `QuestionBankItem` |
| `ExamSession` | `AssessmentAttempt` | EXCLUDED (dup) | Already covered by `AssessmentAttempt` |
| `Examination` | `Assessment` | EXCLUDED (dup) | Already covered by `Assessment` |
| `ExportRequest` | — | MISSING (P2) | Persisted async export jobs + expiry + PDF |
| `FacultyExpertise` | — | MISSING (P2) | Subject/proficiency mapping for faculty |
| `FacultyOverride` | `ChapterProgression` override fields | PARTIAL (P1) | Explicit override record + reason code + evidence |
| `FacultyProfile` | `TeacherProfile` | PARTIAL (P2) | Add qualification, designation, specialization, employmentStatus |
| `GeneratedAsset` | `AiVideo` fields | MISSING (P2) | Provenance, citations, duplicate flag |
| `GradeSubjectMapping` | `SchoolSubjectConfig` + `SubjectCatalog` | EXISTS | Already covered cleanly |
| `GuardianLink` | `ParentStudent` | PARTIAL (P1) | Add `status` (`PENDING`/`APPROVED`/`REVOKED`) + approver |
| `InteractiveQuestion` | — | MISSING (P2) | In-video timestamped quiz checkpoints |
| `Intervention` | — | MISSING (P2) | At-risk student intervention plans |
| `Invitation` | `UserInvitation` | EXISTS | Aligned in Phase 3 |
| `InvitationEvent` | `AuditLog` entries | MISSING (P3) | Optional dedicated lifecycle timeline |
| `Invoice` | — | MISSING (P1) | Tax/coupon/subtotal invoice ledger |
| `LearnerNote` | — | MISSING (P3) | Student personal topic notes |
| `LearningOutcome` | `Topic.learningObjectives` | PARTIAL (P2) | Structured table (`code`, `statement`, `bloomLevel`) |
| `LectureBookmark` | — | MISSING (P2) | Timestamped video bookmarks |
| `LectureDoubt` | — | MISSING (P1) | Timestamped video doubts + teacher Q&A |
| `LectureNote` | — | MISSING (P2) | Timestamped video notes |
| `Lesson` | `LessonPlan` / `StudyMaterial` | EXCLUDED (dup) | Avoid duplicate content model |
| `LiveClass` | `LiveClass` | EXISTS / EXTEND (P1) | Add `isLocked`, `recordingEnabled`, consent timestamp, `startedAt`/`endedAt` |
| `LiveClassChatMessage` | — | MISSING (P2) | Moderated live class chat |
| `LiveClassParticipant` | `LiveClassAttendance` | PARTIAL (P1) | Add mute/remove/consent snapshot |
| `LiveClassRecording` | `LiveClass.recordingUrl` | MISSING (P1) | Recording lifecycle & consent withdrawal blocking |
| `ManagedChapter` | `Chapter` | EXCLUDED (dup) | Duplicate paradigm in reference |
| `ManagedChapterItem` | `Topic` / `Assignment` | EXCLUDED (dup) | Duplicate paradigm in reference |
| `ManagedSubject` | `Subject` | EXCLUDED (dup) | Duplicate paradigm in reference |
| `ManagedSubjectAssignment` | `ContentAssignment` | EXCLUDED (dup) | Duplicate paradigm in reference |
| `MaterialBookmark` | — | MISSING (P3) | Page-level PDF/notes bookmarks |
| `MaterialReadingProgress` | `ContentProgress` | EXISTS | Covered by `ContentProgress` |
| `MeetingRequest` | — | MISSING (P2) | Parent–teacher meeting scheduling |
| `Message` | `Message` | PARTIAL (P2) | Add channel link + moderation status |
| `MessageChannel` | — | MISSING (P2) | Class/Subject Q&A/Teacher-Parent channels |
| `MessageChannelMute` | — | MISSING (P2) | Channel moderation mute |
| `MfaChallenge` | — | MISSING (P1) | TOTP / 2FA login challenge |
| `ModerationAction` | — | MISSING (P2) | Message moderation audit trail |
| `NoticeAcknowledgment` | — | MISSING (P2) | Notice read/confirm receipts |
| `Notification` | `Notification` | PARTIAL (P1) | Add `idempotencyKey`, `scheduledFor`, retries, `isCritical`, `templateKey` |
| `NotificationDelivery` | `NotificationDelivery` | EXISTS | OK |
| `NotificationPreference` | `NotificationPreference` | PARTIAL (P1) | Add quiet hours & `timezone` |
| `OverrideApproval` | — | MISSING (P2) | Optional second-approver record |
| `PaperComponent` | — | MISSING (P2) | Theory / Practical / Project / Internal |
| `ParentConcern` | — | MISSING (P2) | Parent ticket/concern workflow |
| `Payment` | `PaymentRecord` | PARTIAL (P1) | Add order/payment IDs, idempotencyKey, duplicate/late flags |
| `PersonalStudyNote` | — | MISSING (P3) | Student study notes |
| `Plan` | `SubscriptionPlan` | PARTIAL (P1) | Add `billingCycle`, `taxRateBps`, `trialDays` |
| `PortfolioItem` | — | MISSING (P3) | Student project/artifact showcase |
| `PracticalRecord` | — | MISSING (P2) | Lab records, observations, viva marks |
| `ProgressionPolicy` | Hardcoded `>70%` | **MISSING (P1)** | Versioned school-configurable pass threshold/policy |
| `PromptVersion` | — | MISSING (P2) | Versioned AI system prompts |
| `Question` | `QuestionBankItem` | EXISTS | Covered |
| `QuestionVersion` | — | MISSING (P2) | Immutable question snapshots |
| `Refund` | — | MISSING (P1) | Refund request/approval/process workflow |
| `RegradeRequest` | — | MISSING (P1) | Student regrade dispute workflow |
| `Resource` | `StudyMaterial` + `StoredFile` | PARTIAL (P2) | Copyright/license + scan status |
| `Response` | `QuestionResponse` | EXISTS | Minor: `rubricScoresJson` |
| `ReviewDecision` | `AiVideo` review fields | MISSING (P2) | Multi-reviewer decision history |
| `ReviewerBoardAssignment` | — | EXCLUDED | Active model has only 4 roles (Admin handles review) |
| `Role` | `Role` enum | EXCLUDED | Fixed 4-role enum is simpler & safer |
| `Room` | `TimetableSlot.room` (string) | MISSING (P3) | Optional normalized Room table |
| `Rubric` | `Assignment.rubric` (Json) | MISSING (P2) | Reusable rubric criteria |
| `School` | `School` | PARTIAL (P2) | Add `status`, `suspendReason`, `suspendedAt` |
| `SchoolNotice` | `Announcement` | EXISTS | Covered |
| `Score` | `AssessmentAttempt` score fields | MISSING (P1) | Immutable score revision history |
| `Section` | `Section` | EXISTS | Minor: `medium`, `streamId`, `campusId` |
| `Session` | Stateless JWT + `tokenVersion` | **MISSING (P0)** | DB-backed refresh-token rotation, family revocation, IP/UA audit |
| `Stream` | — | MISSING (P2) | Classes 11–12 streams (Science, Commerce, Arts) |
| `StudentProfile` | `StudentProfile` | EXISTS | OK |
| `StudentSubjectSelection` | — | MISSING (P1) | Classes 11–12 elective choices |
| `StudentTaskProgress` | `ContentProgress` / `AssignmentSubmission` | EXCLUDED (dup) | Already covered |
| `StudyMaterial` | `StudyMaterial` | EXISTS / EXTEND (P2) | Richer metadata & categories |
| `Subject` | `Subject` | EXISTS | Minor: `subjectType` enum |
| `Submission` | `AssignmentSubmission` | EXISTS / EXTEND (P2) | Add `groupId`, `feedbackPublished`, `rubricScoresJson` |
| `Subscription` | `SchoolSubscription` | PARTIAL (P1) | Add `pendingPlanId`, `cancelAtPeriodEnd`, `trialEndsAt`, `pastDueAt`, `graceEndsAt` |
| `SupportTicket` | — | MISSING (P3) | Optional support ticketing |
| `SyllabusVersion` | `CurriculumVersion` | EXISTS | OK |
| `TeacherAllocation` | `TeacherSubjectAssignment` | PARTIAL (P2) | Add `status`, `endedAt`, `endedReason`, `responsibility` |
| `TenantFeatureFlag` | — | MISSING (P2) | Per-school feature flags |
| `TimetableSlot` | `TimetableSlot` | EXISTS | OK |
| `TimetableSubstitution` | — | MISSING (P2) | Substitute teacher assignments |
| `Topic` | `Topic` | EXISTS | Minor: `prerequisites`, `difficulty`, `estimatedMinutes` |
| `TopicProgress` | `ContentProgress` | EXISTS | Covered |
| `TutorMessage` | `AiTutorMessage` | PARTIAL (P2) | Add `uncertain`, `blockedReason`, `citationsJson`, report/escalation |
| `Unit` | — | MISSING (P2) | Optional chapter grouping above `Chapter` |
| `User` | `User` | PARTIAL (P0) | Add `emailVerifiedAt`, `phoneVerifiedAt`, `lastLoginAt`, `deletedAt`, `isAnonymized`, MFA cols |
| `UserImportJob` | `ImportJob` | PARTIAL (P2) | Add `rolledBackAt`/`rolledBackById`, `dataExpiresAt` |
| `UserRole` | `User.role` enum | EXCLUDED | 4-role single-role policy |
| `VideoLecture` | `AiVideo` / `StudyMaterial` | EXCLUDED (dup) | Use existing video + `ContentAssignment` |
| `VideoProgress` | `ContentProgress` | EXISTS | Minor: `replayCount` |
| `WebhookEvent` | — | MISSING (P1) | Idempotent payment webhook ledger |

---

## 5. Security & Integrity Findings (Code-Level Verification)

| Severity | Finding | Location | Required Fix |
| :---: | :--- | :--- | :--- |
| **P0** | **`AuditLog` lacks DB-level immutability triggers** (UPDATE/DELETE/TRUNCATE are allowed at PG level) and lacks `actorRole`, `reason`, `requestId`, `userAgent`. | `prisma/schema.prisma` / migrations | Add PostgreSQL trigger `prevent_audit_log_mutation()` blocking `UPDATE`, `DELETE`, `TRUNCATE`, plus forensic metadata columns. |
| **P0** | **Stateless JWT only (no refresh-token rotation / `Session` table).** Revoking a single compromised device requires bumping `tokenVersion` for *all* devices; no IP/UA/session listing UI possible. | `src/modules/auth/*` | Add `Session` model with `familyId`, `refreshTokenHash`, `revokedAt`, `revokedReason`, `lastReauthAt`, `ipAddress`, `userAgent`, and rotation/reuse detection. |
| **P0** | **`updateLiveClass` and `deleteLiveClass` do not enforce teacher ownership/assignment** (any teacher in the same school can edit/delete another teacher's live class!). | `src/modules/communication/communication.service.js` & `communication.controller.js` | Pass `req.user` and enforce `assertTeacherCanManageLiveClass(actor, schoolId, liveClass)` on both `updateLiveClass` and `deleteLiveClass`. |
| **P1** | **No `MfaChallenge` / TOTP support** for privileged Admin/Faculty accounts. | `src/modules/auth/*` | Add optional opt-in TOTP MFA (`mfaEnabled`, `mfaSecretEncrypted`, recovery codes hash, `MfaChallenge`). |
| **P1** | **No `ScanStatus` gate on uploaded files** (`StoredFile` relies on magic-byte + size validation only). | `src/modules/files/*` | Add `scanStatus` lifecycle (`PENDING_SCAN`, `CLEAN`, `INFECTED`, `SCAN_FAILED`) + hook for ClamAV/external scanner. |
| **P1** | **Hardcoded `>70%` progression rule** with no versioned `ProgressionPolicy` or immutable `Evaluation`/`Score` history. | `src/modules/progression/*`, `attempts/*` | Add `ProgressionPolicy`, `Evaluation`, `Score`, `RegradeRequest`, `FacultyOverride`. |
| **P1** | **Billing has manual ledger only** (no `Invoice`, `Refund`, `Coupon`, `WebhookEvent`, idempotency keys, or grace/past-due lifecycle). | `src/modules/billing/*` | Add schema + state machine (external gateway stays stubbed/honest until credentials provided). |
| **P1** | **No `DataRequest` or `ConsentRecord`** for minor-data / live-recording consent compliance. | New module `privacy` / `users` | Add `GuardianLink` status workflow + `ConsentRecord` + `DataRequest` (export/correction/deletion). |
| **P2** | **No `ModerationAction` / `MessageChannel` / `NoticeAcknowledgment`** for safe classroom messaging and critical notices. | `src/modules/communication/*` | Add moderated channels, mute/lock, reporting, and notice acknowledgments. |
| **P2** | **No background job queue** for async exports, due-reminder dispatch, notification retries, and AI jobs. | Infrastructure | Evaluate `pg-boss` (PostgreSQL-backed queue, zero Redis needed) — matches reference architecture cleanly. |

---

## 6. External Provider Dependencies (Honest Status)

| Capability | Current State | Required External Dependency |
| :--- | :--- | :--- |
| Email (invites, resets, notices) | No-op (`skipped`) | SMTP / Resend / AWS SES |
| SMS / Push notifications | No-op (`skipped`) | Twilio / MSG91 / FCM |
| AI Tutor LLM & embeddings | Honest `503` when unconfigured | OpenAI / Gemini API key |
| AI Video rendering | Workflow only | External render API endpoint/key |
| Cloud object storage | Local disk active; S3 throws `501` | AWS S3 / R2 / MinIO |
| Antivirus file scanning | Magic-byte check only | ClamAV daemon or cloud scanner |
| Live-class video conferencing | Manual `meetingUrl` | Zoom / Google Meet / LiveKit API |
| Payment gateway & webhooks | Manual ledger only | Razorpay / Stripe credentials & webhook secret |

---

## 7. Prioritized Implementation Roadmap (Backend & Database Only)

All migrations below must be **additive**, tested on **`lms_dev` and `lms_test` only**, with **zero changes to `lms_db`** until separate explicit approval. No frontend development in these phases.

### **Phase 5A — P0 Security & Audit Hardening** *(Highest Priority)*
- Fix `updateLiveClass` / `deleteLiveClass` teacher ownership/assignment check (`communication.service.js`).
- Add `AuditLog` append-only PostgreSQL trigger (`UPDATE`/`DELETE`/`TRUNCATE` blocked) + `actorRole`, `reason`, `requestId`, `userAgent`.
- Add `Session` table + refresh-token rotation, family-based reuse revocation, session list/revoke endpoints, and `User` profile timestamps (`emailVerifiedAt`, `phoneVerifiedAt`, `lastLoginAt`, `deletedAt`, `isAnonymized`).
- Add comprehensive unit + integration tests for session rotation, reuse detection, audit immutability, and live-class RBAC.

### **Phase 5B — P1 Governance, Consent, Enrolment & Assessment Integrity**
- Add `GuardianLink` status workflow (`PENDING`/`APPROVED`/`REVOKED`) + `ConsentRecord` (recording/minor consent) + `DataRequest` (export/correction/deletion).
- Add `Enrolment` status/approval fields on `StudentProfile` + `StudentSubjectSelection` (Classes 11–12 electives).
- Add `ProgressionPolicy` (school-versioned threshold/operator/attempt policy replacing hardcoded `>70%`), `Evaluation` snapshot, `Score` revision history, `RegradeRequest`, `FacultyOverride`, and `AssessmentAttempt` (`submitIdempotencyKey`, `tabSwitchCount`, `reviewFlagsJson`).
- Add `MfaChallenge` + optional TOTP MFA (opt-in) for Admin/Faculty.

### **Phase 5C — P1 Billing Ledger, Notifications, Storage Safety & Live Classes**
- Extend `SubscriptionPlan`/`SchoolSubscription`/`PaymentRecord` and add `Invoice`, `Coupon`, `Refund`, `WebhookEvent` (full idempotency & state machine; gateway stays honestly unconfigured until keys exist).
- Extend `Notification` (`idempotencyKey`, `scheduledFor`, retries, `isCritical`, `templateKey`) and `NotificationPreference` (quiet hours + timezone).
- Add `StoredFile` scan lifecycle (`scanStatus`, `scannedAt`, `scanReport`, upload-token metadata).
- Extend `LiveClass` (`isLocked`, `recordingEnabled`, `recordingConsentCheckedAt`, `startedAt`/`endedAt`) + add `LiveClassParticipant` and `LiveClassRecording` (consent-withdrawal blocking).

### **Phase 5D — P2 Teaching Depth, Interactive Video, Projects & Communication**
- Add interactive video engagement: `InteractiveQuestion`, `LectureBookmark`, `LectureNote`, `LectureDoubt` (+ `ContentProgress.replayCount`).
- Add `Rubric`, `AssignmentGroup`/`AssignmentGroupMember`, `PracticalRecord` (lab experiments + viva), `Intervention` (at-risk student plans).
- Add `MessageChannel`, `MessageChannelMute`, `ModerationAction`, `NoticeAcknowledgment`, `MeetingRequest` (PTM), `ParentConcern`.
- Add `AttendanceSession` (`lockedAt` freeze) + `TimetableSubstitution`.

### **Phase 5E — P2 Curriculum Enrichment, AI Provenance & Async Jobs**
- Add `Stream`, `Unit`, `PaperComponent`, `LearningOutcome`, `Subject.subjectType`, `Topic` metadata (`prerequisites`, `difficulty`, `estimatedMinutes`), `CurriculumImport` rollback metadata.
- Add `FacultyExpertise`, `TeacherProfile` enrichment, `TeacherSubjectAssignment` end/status metadata.
- Add `QuestionVersion` immutable snapshots + `Assessment` lineage (`lineageId`, `versionNumber`, `category`, `mode`).
- Add `PromptVersion`, `AIJob`, `GeneratedAsset`, `ReviewDecision`, `AiTutorMessage` flag/escalation fields.
- Integrate PostgreSQL-backed `pg-boss` worker (optional toggle) for due-reminder dispatch, notification retries, and async `ExportRequest` (CSV/XLSX/PDF).

### **Phase 5F — P3 Optional Enterprise Extensions** *(Defer Until Requested)*
- `Campus`, `Department`, `Room`, `TenantFeatureFlag`, `School.status`/`suspendedAt`, `SupportTicket`, `PortfolioItem`, `Bookmark`/`MaterialBookmark`/`LearnerNote`/`PersonalStudyNote`, `CourseCompletionRecord`.

---

## 8. Safety Verification
- `src/` code: **unmodified**
- `prisma/schema.prisma`: **unmodified**
- Migrations: **none created, none applied**
- Databases (`lms_db`, `lms_dev`, `lms_test`): **no SQL executed**
- Reference zip extracted only to conversation scratch folder (outside repo)

**STOP:** Ready for your review and explicit approval before starting Phase 5A.
