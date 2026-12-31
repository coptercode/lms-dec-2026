# Phase 4A — Complete Database Completeness Audit (All Four LMS Roles)

**Audit Date:** 2026-12-31  
**Project:** `C:\Users\kalia\OneDrive\Desktop\learning-management`  
**Audit Mode:** Strictly **read-only** (no edits to `prisma/schema.prisma`, no migrations created/executed, no SQL writes, no sample/educational data inserted).  
**Active Roles Evaluated:** `Admin` (`super_admin`), `Faculty` (`teacher`), `Student` (`student`), `Parent` (`parent`).  
*(Retired roles `school_admin` and `academic_coordinator` remain in PostgreSQL `enum Role` solely to preserve historical `AuditLog` integrity and are blocked at runtime.)*

---

## 1. Existing Database Structure & Sync Verification

### Database State Snapshot (Read-Only Verified)

| Database | Applied Migrations | Pending / Rolled Back | Base Tables | Columns | Foreign Keys | Unique Indexes | Non-Unique Indexes | Sync Status vs. `prisma/schema.prisma` |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| **`lms_dev`** (dev target) | **9** | 0 | **53** *(52 models + `_prisma_migrations`)* | **540** | **128** | **85** | **67** | **Up to date — fully synchronized** |
| **`lms_test`** (integration tests) | **9** | 0 | **53** | **540** | **128** | **85** | **67** | **Up to date — fully synchronized** |
| **`lms_db`** (protected prod-dev) | **7** | 2 pending (`120000`, `130000`) | **50** | **497** | **122** | *(untouched)* | *(untouched)* | **Intentionally untouched (awaiting separate approval)** |

> Note: Prisma models `@unique` / `@@unique` as PostgreSQL `CREATE UNIQUE INDEX` entries (`85` unique indexes + `67` non-unique indexes = `152` total indexes in `lms_dev`).

### Applied Migration History (`lms_dev` & `lms_test`)
1. `20261230060020_init`
2. `20261230101500_phase6_features`
3. `20261230111500_req4_study_materials`
4. `20261230120000_req6_ai_video_generation`
5. `20261231090000_req7_phase2_validation_grading`
6. `20261231100000_req7_phase3_lifecycle_bank_analytics`
7. `20261231110000_phaseC_curriculum_bulk_imports`
8. `20261231120000_subject_catalog_alignment` *(pending on `lms_db`)*
9. `20261231130000_phase3_user_invitations` *(pending on `lms_db`)*

### Existing Enums (26)
`AiFeature`, `AiSender`, `AiVideoJobStatus`, `AiVideoStatus`, `AssessmentType`, `AttemptStatus`, `CalendarEventType`, `DeliveryStatus`, `FilePurpose`, `ImportStatus`, `ImportType`, `InvitationStatus`, `LessonPlanStatus`, `MaterialStatus`, `MaterialType`, `NotificationChannel`, `PasswordResetPurpose`, `PaymentStatus`, `ProgressionStatus`, `QuestionDifficulty`, `QuestionType`, `Role`, `StorageDriver`, `StudentAttendanceStatus`, `SubscriptionStatus`, `TeacherAttendanceStatus`.

### Existing Tables (52 Domain Models + `_prisma_migrations`)
`AcademicYear`, `AiTutorMessage`, `AiTutorSession`, `AiUsageLog`, `AiVideo`, `Announcement`, `Assessment`, `AssessmentAttempt`, `Assignment`, `AssignmentSubmission`, `AuditLog`, `Board`, `CalendarEvent`, `Chapter`, `ChapterProgression`, `ClassRoom`, `CurriculumVersion`, `ExamPattern`, `GradeLevel`, `Holiday`, `ImportJob`, `LessonPlan`, `LiveClass`, `Message`, `Notification`, `NotificationDelivery`, `NotificationPreference`, `ParentStudent`, `PasswordResetToken`, `PaymentRecord`, `PlatformSetting`, `Question`, `QuestionBankItem`, `QuestionResponse`, `School`, `SchoolSubjectConfig`, `SchoolSubscription`, `Section`, `StoredFile`, `StudentAttendance`, `StudentProfile`, `StudyMaterial`, `Subject`, `SubjectCatalog`, `SubscriptionPlan`, `TeacherAttendance`, `TeacherProfile`, `TeacherSubjectAssignment`, `TimetableSlot`, `Topic`, `User`, `UserInvitation`.

### `lms_dev` Data State Verification
- `User`: `0` | `School`: `0` | `Board`: `0` | `Subject`: `0` | `UserInvitation`: `0` (clean empty schema; zero sample/educational records inserted).

---

## 2. Four-Role & Shared Database Requirements Matrix

Legend: **COMPLETE** | **PARTIAL** | **MISSING** | **EXTERNAL INTEGRATION**

### A. Admin (`super_admin`)

| Requirement | Status | Existing Model(s) | Notes / Gaps |
|---|---|---|---|
| Schools & institutions | **COMPLETE** | `School` | Unique `code`, encrypted `address`/`phone`, `boardId`, quotas, `isActive`. |
| Boards & curricula | **COMPLETE** | `Board`, `GradeLevel`, `CurriculumVersion`, `ExamPattern` | Full multi-board isolation, activation flag, Classes 9–12, exam blueprints. |
| Academic years | **COMPLETE** | `AcademicYear` | Unique `[schoolId, name]`, `isCurrent`, rollover APIs exist. |
| Classes & sections | **COMPLETE** | `ClassRoom`, `Section` | Unique `[schoolId, academicYearId, name]` and `[classRoomId, name]`, `classTeacherId`. |
| Subjects, chapters & topics | **COMPLETE** | `SubjectCatalog`, `Subject`, `SchoolSubjectConfig`, `Chapter`, `Topic` | Shared catalog + board/class offerings + school overrides + soft-archive + `learningObjectives`. |
| Users & invitations | **PARTIAL** | `User`, `PasswordResetToken`, `UserInvitation`, `ImportJob` | Functional end-to-end. Minor hardening: `UserInvitation.sectionId` & `academicYearId` lack optional FK relations (`SetNull`). |
| Faculty assignments | **COMPLETE** | `TeacherSubjectAssignment` | Unique `[teacherId, sectionId, subjectId, academicYearId]`. |
| Student enrolments | **COMPLETE** | `StudentProfile` | Unique `[schoolId, admissionNo]`, links `sectionId`, `academicYearId`. *(Note: no multi-year historical enrolment table — rollover updates current profile in place.)* |
| Parent-child links | **COMPLETE** | `ParentStudent` | Unique `[parentId, studentId]`, `relationship`. |
| Learning materials & videos | **PARTIAL** | `StudyMaterial`, `AiVideo`, `StoredFile` | Storage, lifecycle, approval, publish exist. **Missing** explicit assignment/scheduling (`ContentAssignment`) and video viewing progress (`ContentProgress`). `StudyMaterial.url` is non-null `String`. |
| Live classes | **PARTIAL** | `LiveClass` | Basic scheduling exists. **Missing** lifecycle `status`, `provider`, `externalMeetingId`, `recordingUrl`, `description`, `cancelledReason`, and `LiveClassAttendance`. |
| Assignments & examinations | **PARTIAL** | `Assignment`, `AssignmentSubmission`, `Assessment`, `QuestionBankItem`, `Question`, `AssessmentAttempt`, `QuestionResponse` | Examinations are **COMPLETE**. Assignments lack `type` (`homework`/`mini_assignment`/`project`), `rubric`, `topicId`/`chapterId`, milestones, and resubmission history. |
| Attendance & timetable | **PARTIAL** | `StudentAttendance`, `TeacherAttendance`, `TimetableSlot`, `Holiday`, `CalendarEvent` | Core attendance/timetable/conflict guards complete. **Missing** `LeaveRequest`, `StudentAttendance` correction history, DB unique constraint on `Holiday([academicYearId, date])`. |
| Announcements | **COMPLETE** | `Announcement` | School-wide, role-targeted, and section-targeted announcements with notification triggers. |
| Subscriptions & payments | **PARTIAL** *(+ EXTERNAL)* | `SubscriptionPlan`, `SchoolSubscription`, `PaymentRecord` | Manual ledger complete. **EXTERNAL INTEGRATION** needed for live gateway transactions/webhook idempotency. |
| Reports & audit logs | **COMPLETE** | `AuditLog`, plus aggregation queries across domain models | Full audit trails with school/user/date indexing and CSV/XLSX exports. |

### B. Faculty (`teacher`)

| Requirement | Status | Existing Model(s) | Notes / Gaps |
|---|---|---|---|
| Faculty profiles | **COMPLETE** | `TeacherProfile`, `User` | Unique `[schoolId, employeeCode]`, `qualification`. |
| School, board & class assignments | **COMPLETE** | `TeacherProfile.schoolId`, `School.boardId`, `Section.classTeacherId`, `TeacherSubjectAssignment` | Board derives cleanly via `School.boardId` (no duplicate column). |
| Subject assignments | **COMPLETE** | `TeacherSubjectAssignment` | Strictly enforced across assessments, assignments, attendance, timetable. |
| Learning materials & video uploads | **COMPLETE** | `StudyMaterial`, `AiVideo`, `StoredFile` | Local disk driver works; **EXTERNAL INTEGRATION** for S3/cloud object storage. |
| Content publishing & access control | **PARTIAL** | `StudyMaterial`, `AiVideo` | Board/grade/school & draft/published/archived work. **Missing** targeted assignment to specific sections/individual students and scheduled `availableFrom`/`availableUntil` windows. |
| Live-class scheduling & attendance | **PARTIAL** | `LiveClass` | Scheduling exists. **Missing** `LiveClass.status` (`scheduled`/`live`/`completed`/`cancelled`), `updatedAt`, `recordingUrl`, and `LiveClassAttendance`. |
| Assignments & projects | **PARTIAL** | `Assignment` | Lacks `assignmentType` (`homework`/`mini_assignment`/`project`), `chapterId`/`topicId`, `allowLate`, `maxResubmissions`, `rubric` JSON, `status`, and `ProjectMilestone`. |
| Assignment submissions & grading | **PARTIAL** | `AssignmentSubmission` | Basic single-row upsert + marks/feedback exist. Lacks `isLate`, `attemptNumber`, `storedFileId` FK, `status`, and resubmission history snapshot table. |
| Question bank & examinations | **COMPLETE** | `QuestionBankItem`, `Assessment`, `Question`, `AssessmentAttempt`, `QuestionResponse` | All 7 question types, tolerance, negative marking, partial credit, timers, autosave, manual grading, analytics, result release controls. |
| Student performance & feedback | **PARTIAL** | `AssessmentAttempt`, `QuestionResponse`, `AssignmentSubmission`, `ChapterProgression` | Per-question `graderComment` and assignment `feedback` exist. **Missing** optional overall `AssessmentAttempt.teacherFeedback` field. |

### C. Student (`student`)

| Requirement | Status | Existing Model(s) | Notes / Gaps |
|---|---|---|---|
| Student profile & enrolment | **COMPLETE** | `StudentProfile`, `User` | Admission no, roll no, encrypted guardian contact, section, academic year. |
| Board, class & section | **COMPLETE** | `StudentProfile` → `Section` → `ClassRoom` → `GradeLevel` → `Board` | Full normalized hierarchy with zero drift. |
| Subject assignments | **COMPLETE** | `Subject`, `SchoolSubjectConfig`, `SubjectCatalog` | Effective active status respects archive, catalog, school override. |
| Assigned learning materials & videos | **PARTIAL** | `StudyMaterial`, `AiVideo` | Published topic materials visible by grade/board. **Missing** explicit `ContentAssignment` (individual/section assignment + availability schedule). |
| Video viewing progress | **MISSING** | *(none)* | No model stores `watchedSeconds`, `lastPositionSeconds`, `completionPercentage`, or `completedAt` for videos/materials. |
| Live classes | **PARTIAL** | `LiveClass` | Students can view/join their section's live classes. **Missing** `status`, `recordingUrl`, and `LiveClassAttendance` join/duration records. |
| Calendar & reminders | **PARTIAL** | `CalendarEvent`, `Holiday`, `TimetableSlot` | School-wide calendar & section timetable exist. **Missing** `Reminder` table and section/subject scoping on `CalendarEvent`. |
| Assignments & submissions | **PARTIAL** | `Assignment`, `AssignmentSubmission` | Missing late detection flag (`isLate`), `storedFileId` FK, `ProjectMilestone`, and resubmission history. |
| Examinations & attempts | **COMPLETE** | `Assessment`, `AssessmentAttempt`, `QuestionResponse` | Timers, autosave, resume, auto-submit, attempt limits, shuffling all supported. |
| Marks, results & progress | **COMPLETE** | `AssessmentAttempt`, `AssignmentSubmission`, `ChapterProgression` | Strict `>70%` progression lock enforced; marks & percentages persisted. |
| Notifications | **COMPLETE** | `Notification`, `NotificationPreference`, `NotificationDelivery` | In-app notifications & per-channel delivery tracking complete. |

### D. Parent (`parent`)

| Requirement | Status | Existing Model(s) | Notes / Gaps |
|---|---|---|---|
| Parent profile | **COMPLETE** | `User` (`role = 'parent'`) | Encrypted phone, activation status, preferences. |
| Parent-child relationships | **COMPLETE** | `ParentStudent` | Unique `[parentId, studentId]`, `relationship`, Admin list/create/delete APIs. |
| Multiple children | **COMPLETE** | `ParentStudent` (1-to-many) | Supported across dashboards, assessments, live classes, timetable, attendance. |
| Child-specific school & academic info | **COMPLETE** | `StudentProfile` → `Section` → `ClassRoom` → `GradeLevel` → `Board`, `School` | Scoped per child via `ParentStudent`. |
| Attendance monitoring | **PARTIAL** | `StudentAttendance` | Daily status & summary work. **Missing** `LeaveRequest` (parent-submitted leave requests + approval status). |
| Learning & video progress | **MISSING** | *(none)* | Depends on missing `ContentProgress` (video/material completion tracking). |
| Assignment & examination tracking | **PARTIAL** | `Assignment`, `AssignmentSubmission`, `Assessment`, `AssessmentAttempt` | Examinations complete; assignments lack `isLate` / project milestones. |
| Marks & academic reports | **COMPLETE** | `AssessmentAttempt`, `AssignmentSubmission`, `ChapterProgression` | Parent dashboard exposes marks, feedback (timestamp-sorted), max marks, alerts. |
| Notifications | **COMPLETE** | `Notification`, `NotificationPreference`, `NotificationDelivery` | Automatic triggers for attendance, results, assignments, live classes, exams, announcements. |

### E. Shared Systems

| System | Status | Existing Model(s) | Notes / Gaps |
|---|---|---|---|
| Notifications & delivery status | **COMPLETE** *(+ EXTERNAL)* | `Notification`, `NotificationPreference`, `NotificationDelivery` | Schema complete. **EXTERNAL INTEGRATION**: SMTP/email & SMS providers currently no-op (`skipped`). |
| Calendar & events | **PARTIAL** | `CalendarEvent`, `Holiday`, `TimetableSlot` | School-wide events & holidays exist. **Missing** optional `sectionId`/`subjectId`/`createdById` on `CalendarEvent` and `@@unique([academicYearId, date])` on `Holiday`. |
| Reminder scheduling | **MISSING** | *(none)* | No `Reminder` model for scheduled live-class, deadline, exam, or custom reminders. |
| File & media metadata | **COMPLETE** *(+ EXTERNAL)* | `StoredFile` | SHA-256, mimeType, sizeBytes, opaque storageKey, purpose. **EXTERNAL INTEGRATION**: S3/cloud storage driver stubbed (`501`). |
| AI tutor usage & conversations | **PARTIAL** *(+ EXTERNAL)* | `AiTutorSession`, `AiTutorMessage`, `AiUsageLog` | Sessions/messages work. `AiUsageLog` lacks optional `provider`, `model`, `promptTokens`, `completionTokens`, `estimatedCostUsd`. **EXTERNAL INTEGRATION**: Gemini/OpenAI API keys unconfigured. |
| AI-generated video workflow | **COMPLETE** *(+ EXTERNAL)* | `AiVideo` | Script, storyboard, approval, rejection, job status, retries, thumbnail, manifest URL all modeled. **EXTERNAL INTEGRATION**: Video rendering/transcoding provider unconfigured. |
| Audit logs | **COMPLETE** | `AuditLog` | School/user/action/entity/metadata/IP/timestamp indexed. |
| Role-based access relationships | **COMPLETE** | `User.role`, `School`, `TeacherSubjectAssignment`, `ParentStudent`, `Section.classTeacherId` | 4 active roles enforced centrally via `src/constants/roles.js`. |

### F. External Integrations Requiring Real Providers (Not Schema Gaps)
1. **Email Provider** (SMTP / Resend / AWS SES) — invitations, activations, password resets, email notifications.
2. **SMS Provider** (Twilio / AWS SNS) — SMS notification channel.
3. **AI Tutor LLM & Embeddings** (Gemini / OpenAI) — real doubt-solving & vector RAG.
4. **AI Video Rendering & HLS/DASH Transcoding** — concept video generation jobs.
5. **Cloud Object Storage** (S3 / R2 / GCS) — scalable storage beyond local disk.
6. **Live-Class Meeting Provider API** (LiveKit / Zoom / Google Meet / Jitsi) — automatic room provisioning & webhook attendance sync.
7. **Payment Gateway** (Razorpay / Stripe) — live checkout/webhooks beyond manual `PaymentRecord` ledger.

---

## 3. Summary of Missing & Partial Database Requirements

| Priority | Item | Classification | Migration Needed? | Why It Matters |
|---|---|---|---|---|
| **P1 (Core LMS)** | `ContentAssignment` (assign videos/materials to sections or students with schedule window) | **MISSING** | **Yes** (new table) | Required for Admin/Faculty video assignment & Student "Assigned Videos" dashboard. |
| **P1 (Core LMS)** | `ContentProgress` (video viewing seconds, percentage, completion, last position) | **MISSING** | **Yes** (new table) | Required for Student resume playback, Faculty/Admin completion reports, Parent progress monitoring. |
| **P1 (Core LMS)** | `LiveClass` lifecycle columns + `LiveClassAttendance` | **PARTIAL / MISSING** | **Yes** (alter + new table) | Required for live-class cancel/reschedule/recording status and live-class attendance reports. |
| **P1 (Core LMS)** | `Reminder` table | **MISSING** | **Yes** (new table) | Required for Faculty/Student/Parent upcoming live-class, assignment, exam & custom reminders. |
| **P2 (Workflow Depth)** | `Assignment` & `AssignmentSubmission` enhancements + `ProjectMilestone` + `SubmissionRevision` | **PARTIAL / MISSING** | **Yes** (alter + 2 new tables) | Supports mini-assignments vs. projects, rubrics, late flags, file FK attachments, milestone tracking, and resubmission history. |
| **P2 (Attendance)** | `LeaveRequest` + `AttendanceCorrectionLog` (and `StudentAttendance.updatedAt`) | **PARTIAL / MISSING** | **Yes** (alter + 2 new tables) | Required for parent leave requests, Faculty/Admin approval, and immutable attendance correction audit history. |
| **P2 (Calendar)** | `CalendarEvent` scoping (`sectionId`, `subjectId`, `targetRole`, `createdById`) + `Holiday` `@@unique([academicYearId, date])` | **PARTIAL** | **Yes** (alter + unique index) | Enables section/role-specific calendar events and DB-level holiday deduplication. |
| **P3 (Hardening)** | `UserInvitation` optional FKs (`sectionId`, `academicYearId` `SetNull`), `StudyMaterial.url` nullable, `AssessmentAttempt.teacherFeedback`, `AiUsageLog` cost/token breakdown | **PARTIAL** | **Yes** (additive alters) | Referential integrity, cleaner file-only materials, attempt summary feedback, detailed AI cost observability. |
| **P3 (Optional Future)** | `StudentEnrollmentHistory` (multi-year enrollment snapshots) | **MISSING** | Optional | Preserves historical section/class placement across academic-year rollovers (currently only current `StudentProfile` is stored). |

---

## 4. Proposed Final Database Design (Zero Duplication, Fully Additive)

All proposed additions reuse existing `School`, `User`, `StudentProfile`, `TeacherProfile`, `Section`, `Subject`, `Chapter`, `Topic`, `StudyMaterial`, `AiVideo`, `LiveClass`, `Assignment`, `AssignmentSubmission`, `StoredFile`, and `AcademicYear` models — **no duplicate models**.

### 4.1 New Enums
- `ContentTargetType`: `section`, `student`
- `ContentKind`: `study_material`, `ai_video`
- `ContentProgressStatus`: `not_started`, `in_progress`, `completed`
- `LiveClassStatus`: `scheduled`, `live`, `completed`, `cancelled`
- `LiveAttendanceStatus`: `present`, `absent`, `late`, `excused`
- `AssignmentType`: `homework`, `mini_assignment`, `project`
- `AssignmentStatus`: `draft`, `published`, `closed`
- `SubmissionStatus`: `submitted`, `late`, `graded`, `returned`
- `LeaveStatus`: `pending`, `approved`, `rejected`, `cancelled`
- `ReminderEntityType`: `live_class`, `assignment`, `assessment`, `calendar_event`, `custom`

### 4.2 New Tables (with Key Relationships, Indexes & Tenant Isolation)

1. **`ContentAssignment`** *(replaces separate video/material assignment tables — zero duplication)*
   - Fields: `id`, `schoolId`, `contentKind` (`study_material`|`ai_video`), `studyMaterialId?`, `aiVideoId?`, `targetType` (`section`|`student`), `sectionId?`, `studentId?`, `assignedById`, `isRequired` (default `true`), `availableFrom?`, `availableUntil?`, `notes?`, `createdAt`, `updatedAt`.
   - FKs: `school` (Cascade), `studyMaterial?` (Cascade), `aiVideo?` (Cascade), `section?` (Cascade), `student?` (Cascade), `assignedBy` (`User`).
   - Indexes: `@@index([schoolId, sectionId, availableFrom])`, `@@index([schoolId, studentId])`, `@@index([studyMaterialId])`, `@@index([aiVideoId])`.
   - Isolation: Service validates `studyMaterial.schoolId === schoolId` / `aiVideo.schoolId === schoolId` and target `section`/`student` belongs to `schoolId`.

2. **`ContentProgress`** *(tracks both `AiVideo` playback and `StudyMaterial` completion)*
   - Fields: `id`, `schoolId`, `studentId`, `contentKind`, `studyMaterialId?`, `aiVideoId?`, `status` (`ContentProgressStatus`), `watchedSeconds` (default `0`), `durationSeconds?`, `lastPositionSeconds` (default `0`), `completionPercentage` (Float default `0`), `completedAt?`, `lastViewedAt`, `createdAt`, `updatedAt`.
   - Unique/Indexes: Partial unique indexes in SQL (`(studentId, studyMaterialId) WHERE studyMaterialId IS NOT NULL` and `(studentId, aiVideoId) WHERE aiVideoId IS NOT NULL`), plus `@@index([schoolId, studentId, status])`, `@@index([aiVideoId, status])`, `@@index([studyMaterialId, status])`.
   - Isolation: `schoolId` matches `student.schoolId` and content's `schoolId`.

3. **`LiveClassAttendance`**
   - Fields: `id`, `schoolId`, `liveClassId`, `studentId`, `status` (`LiveAttendanceStatus`), `joinedAt?`, `leftAt?`, `durationMinutes?`, `markedById?`, `remarks?`, `createdAt`, `updatedAt`.
   - Unique/Indexes: `@@unique([liveClassId, studentId])`, `@@index([schoolId, studentId])`, `@@index([liveClassId, status])`.

4. **`Reminder`**
   - Fields: `id`, `schoolId?`, `userId` (recipient), `createdById`, `title`, `message?`, `remindAt`, `entityType` (`ReminderEntityType`), `entityId?`, `isSent` (default `false`), `sentAt?`, `isDismissed` (default `false`), `createdAt`, `updatedAt`.
   - Indexes: `@@index([userId, isDismissed, remindAt])`, `@@index([isSent, remindAt])`, `@@index([schoolId, remindAt])`.

5. **`ProjectMilestone`**
   - Fields: `id`, `assignmentId`, `title`, `description?`, `orderIndex`, `dueDate`, `maxMarks?`, `createdAt`, `updatedAt`.
   - Unique/Indexes: `@@unique([assignmentId, orderIndex])`, `@@index([assignmentId, dueDate])`.

6. **`SubmissionRevision`** *(preserves resubmission history without breaking existing `AssignmentSubmission` unique constraint)*
   - Fields: `id`, `submissionId`, `revisionNumber`, `submissionText?`, `submissionUrl?`, `storedFileId?`, `isLate`, `submittedAt`.
   - Unique/Indexes: `@@unique([submissionId, revisionNumber])`, `@@index([submissionId, submittedAt])`.

7. **`LeaveRequest`**
   - Fields: `id`, `schoolId`, `studentId`, `requestedById` (`User` — parent or student), `startDate` (`@db.Date`), `endDate` (`@db.Date`), `reason`, `status` (`LeaveStatus` default `pending`), `reviewedById?`, `reviewNotes?`, `reviewedAt?`, `createdAt`, `updatedAt`.
   - Indexes: `@@index([schoolId, status, startDate])`, `@@index([studentId, startDate])`.

8. **`AttendanceCorrectionLog`**
   - Fields: `id`, `schoolId`, `attendanceId`, `previousStatus` (`StudentAttendanceStatus`), `newStatus` (`StudentAttendanceStatus`), `reason`, `correctedById`, `createdAt`.
   - Indexes: `@@index([schoolId, attendanceId, createdAt])`, `@@index([correctedById, createdAt])`.

9. **`StudentEnrollmentHistory`** *(optional P3)*
   - Fields: `id`, `schoolId`, `studentId`, `academicYearId`, `sectionId`, `rollNumber?`, `promotedAt`, `notes?`.
   - Unique: `@@unique([studentId, academicYearId])`.

### 4.3 Additive Column Additions to Existing Models
- **`LiveClass`**: add `description String?`, `status LiveClassStatus @default(scheduled)`, `provider String?`, `externalMeetingId String?`, `recordingUrl String?`, `cancelledReason String?`, `updatedAt DateTime @updatedAt`, `@@index([schoolId, status, scheduledStart])`.
- **`Assignment`**: add `assignmentType AssignmentType @default(homework)`, `status AssignmentStatus @default(published)`, `chapterId String?`, `topicId String?`, `storedFileId String?`, `allowLate Boolean @default(true)`, `maxResubmissions Int?`, `rubric Json?`.
- **`AssignmentSubmission`**: add `status SubmissionStatus @default(submitted)`, `isLate Boolean @default(false)`, `attemptNumber Int @default(1)`, `storedFileId String?`.
- **`StudentAttendance`**: add `updatedAt DateTime @updatedAt`.
- **`CalendarEvent`**: add `sectionId String?`, `subjectId String?`, `targetRole Role?`, `createdById String?`.
- **`Holiday`**: add `@@unique([academicYearId, date])` *(safe only after verifying no duplicate rows exist in target DB)*.
- **`StudyMaterial`**: relax `url String?` (for pure uploaded files without external URL).
- **`AssessmentAttempt`**: add `teacherFeedback String?`.
- **`AiUsageLog`**: add `provider String?`, `model String?`, `promptTokens Int?`, `completionTokens Int?`, `estimatedCostUsd Float?`, `referenceId String?`.
- **`UserInvitation`**: add optional FKs `section` (`onDelete: SetNull`) and `academicYear` (`onDelete: SetNull`).

---

## 5. Proposed Migration Plan (Additive & Reversible-Safe)

Never bundle everything into one huge unreviewable migration. Split into 3 small, additive, backward-compatible migrations tested sequentially on `lms_dev` & `lms_test` first:

1. **Migration 4B-1 — Content Assignment, Video Progress, Live Class Lifecycle & Reminders**
   - Adds `ContentAssignment`, `ContentProgress`, `LiveClassAttendance`, `Reminder`.
   - Adds nullable/defaulted columns on `LiveClass`, relaxes `StudyMaterial.url` to nullable.
   - Zero impact on existing APIs or existing rows.
2. **Migration 4B-2 — Assignments/Projects, Milestones, Revisions, Leave & Attendance History**
   - Adds `ProjectMilestone`, `SubmissionRevision`, `LeaveRequest`, `AttendanceCorrectionLog`.
   - Adds nullable/defaulted columns on `Assignment`, `AssignmentSubmission`, `StudentAttendance`, `AssessmentAttempt`.
3. **Migration 4B-3 — Calendar Scoping, Holiday Uniqueness & Observability Hardening**
   - Adds optional scoping columns on `CalendarEvent`, optional FKs on `UserInvitation`, observability columns on `AiUsageLog`, optional `StudentEnrollmentHistory`.
   - Adds `@@unique([academicYearId, date])` on `Holiday` **after** a preflight duplicate check query against target DBs.

**Deployment rule for `lms_db`:** `lms_db` currently has 2 pending migrations (`120000`, `130000`). Do **not** apply any Phase 4 migration to `lms_db` until those are reviewed/deployed with fresh verified backups and separate explicit approval.

---

## 6. Risks & Dependencies

| Risk / Dependency | Mitigation |
|---|---|
| `StudyMaterial.url` changing from `NOT NULL` to nullable | Additive relax only; existing rows remain intact. |
| `Holiday` unique index `[academicYearId, date]` could fail if duplicates exist | Run read-only `GROUP BY "academicYearId", date HAVING count(*) > 1` check before applying to any DB with data. |
| `ContentAssignment` / `ContentProgress` polymorphic references (`studyMaterialId` vs `aiVideoId`) | Enforce exactly-one-non-null via PostgreSQL `CHECK` constraint in migration SQL + service Zod validation + partial unique indexes. |
| `StudentAttendance` correction logs & `LeaveRequest` require backend service updates | Add log writes inside existing `markStudentAttendance` upsert transaction without changing API response shape. |
| Existing `lms_db` lag (7 migrations vs 9 on `lms_dev`/`lms_test`) | Keep `lms_db` isolated; never point `prisma migrate dev` or `dev:local` at `lms_db`. |
| Unconfigured external providers (Email, SMS, AI, Video, S3, Meetings, Payments) | Schema supports all of them cleanly; UI/APIs continue reporting honest `skipped`/`503` statuses until credentials are supplied. |

---

## 7. Recommended Implementation Order

1. **Review & approve Phase 4A audit** (this document).
2. **Phase 4B (Additive Schema & Migrations on `lms_dev` & `lms_test` only):** Apply Migrations 4B-1, 4B-2, and 4B-3 incrementally, regenerate Prisma Client, update table-count test, keep `lms_db` untouched.
3. **Phase 4C (Faculty Portal Backend + Frontend):** Content/video assignment & progress APIs, live-class lifecycle & attendance, assignments/projects/milestones/rubrics, reminders, calendar events, pending grading & student performance views.
4. **Phase 4D (Student Portal Backend + Frontend):** Assigned videos with resume/progress tracking, live classes & reminders, calendar, assignments/submissions with late/revision tracking, AI tutor chat (honest unconfigured state), exams & chapter progression.
5. **Phase 4E (Parent Portal Backend + Frontend):** Multi-child video/learning progress, leave requests, live-class attendance, assignment/project tracking, marks/reports/alerts & teacher messaging.
6. **Optional Separate Approval:** Real external provider integration (Email/SMTP first, then S3/AI/Video/Meetings/Payments) and deploying approved pending migrations to `lms_db`.

---

## 8. Safety Verification Checklist

- [x] `lms_dev` inspected read-only only (`9` migrations, `53` tables, `0` users/schools/boards/subjects) — **unchanged**.
- [x] `lms_db` inspected read-only only (`7` migrations, `50` tables) — **untouched**.
- [x] `lms_test` inspected read-only only (`9` migrations, `53` tables) — **untouched**.
- [x] `prisma/schema.prisma` — **not edited**.
- [x] No migration created or executed.
- [x] No mutating SQL executed.
- [x] No real or sample educational/institutional data inserted.
- [x] No database credentials or secrets exposed.
