# LMS Database Schema Reference

Source of truth: [schema.prisma](file:///C:/Users/acer/Desktop/lms-github/prisma/schema.prisma) — **98 Prisma models** (tables), **61 enums**, PostgreSQL 17, Prisma 7.10.1 (`prisma-client` generator + `@prisma/adapter-pg`).

## Design Standards
- **Primary keys:** UUID (`@id @default(uuid()) @db.Uuid`) on every table.
- **Timestamps:** `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` on mutable entities.
- **Tenant isolation:** Every school-owned table carries `schoolId` (`UUID`, FK → `School.id`, indexed). Nullable `schoolId` is strictly limited to platform-global records (`SUPER_ADMIN`, `CONTENT_REVIEWER`, `SUPPORT`, global boards/classes/roles/feature flags, platform `AuditEvent`).
- **Marks & Progression precision:** `Decimal` columns (`Decimal(10, 4)` for marks, `Decimal(10, 6)` for raw percentage) — never floating-point rounding.
- **Safe referential actions:** `Restrict` for academic, audit, financial, and progression history; `Cascade` only for owned child items (options, responses, sessions, progress); `SetNull` for optional references.
- **Immutability:** `AuditEvent` enforces append-only via PostgreSQL triggers (`trg_audit_event_no_update_delete`, `trg_audit_event_no_truncate`). `ProgressionEvaluation` appends a new row per evaluation/regrade.

## Modules & Models (98 total)

### 1. Foundation & Tenancy (8 — preserved from initial foundation)
- `School` (tenant root, unique `code`)
- `Campus` (unique `[schoolId, code]`)
- `Role` (8 global `RoleCode` values)
- `Board` (4 global `BoardCode`: `TN_STATE`, `CBSE`, `ICSE`, `ISC` — ICSE & ISC strictly separate)
- `Class` (levels 9–12)
- `BoardClass` (explicit mapping: TN_STATE & CBSE → 9–12; ICSE → 9–10; ISC → 11–12)
- `AcademicYear` (unique `[schoolId, label]`)
- `AuditEvent` (append-only via PostgreSQL trigger)

### 2. User Management, RBAC, Profiles & Auth (11)
- `Permission`, `RolePermission` (unique `[roleId, permissionId]`)
- `User` (unique `email`, salted `scrypt` / `argon2` hash slot), `UserRole` (scoped by tenant/campus/board/class/subject + optional `expiresAt`)
- `UserProfile` (1:1), `StudentProfile` (1:1, unique `[schoolId, admissionNumber]`), `TeacherProfile` (1:1, unique `[schoolId, employeeCode]`), `StaffProfile` (1:1, unique `staffCode`)
- `GuardianLink` (unique `[guardianUserId, studentUserId]`, verification & consent status), `ConsentRecord`
- `Session` (rotating `refreshTokenHash`, revocation), `PasswordResetToken` (unique `tokenHash`)

### 3. Academic & Multi-Board Curriculum Engine (10)
- `Stream`, `SyllabusVersion` (unique `[boardId, versionCode]`), `Section`
- `Subject` (unique `[syllabusVersionId, classId, code]`), `PaperComponent`
- `Unit`, `Chapter` (self-referencing `prerequisiteChapterId`, `isFirstUnlocked`), `Topic`, `LearningOutcome`, `TopicEquivalency` (cross-board concept mapping without merging syllabi)
- `Enrolment` (unique `[academicYearId, studentUserId]`), `TeacherAllocation` (unique `[academicYearId, teacherUserId, sectionId, subjectId]`)

### 4. Digital Learning, Progress, Revision & AI Tutor (12)
- `ContentAsset` (checksum, `scanStatus`, licensing, lifecycle), `Lesson`, `VideoLesson` (adaptive stream, low-bandwidth, audio-only, captions, transcript)
- `TopicProgress` (`videoProgressPct` strictly separate from `masteryPct` & `assessmentPassed`), `ChapterProgress`, `UnitProgress`
- `Bookmark` (unique `[studentUserId, topicId]`), `LearnerNote`, `RevisionSchedule` (spaced repetition), `LearningActivity`, `MistakeNotebookEntry`
- `AITutorSession` (`isBlockedForExam`), `AITutorMessage` (citations, safety flag, teacher escalation)

### 5. Assessment, Grading & Strict `> 70%` Progression (14)
- `Rubric`, `Question`, `QuestionVersion` (immutable snapshots), `QuestionOption`
- `Assessment` (`passThresholdPct` default `70.00`, `attemptPolicy`, `isProgressionGate`, `aiRestricted`), `AssessmentSection`, `AssessmentItem`
- `Attempt` (unique `idempotencyKey`, `serverCutoffAt`), `Response` (unique `[attemptId, assessmentItemId]`, autosave)
- `Score` (1:1 with `Attempt`, exact `Decimal`, **never mutated by override**), `FacultyEvaluation`, `RegradeRequest`
- `ProgressionPolicy` (versioned, default `comparisonOperator = 'GT'`, `thresholdPct = 70.00`)
- `ProgressionEvaluation` (append-only evaluation inputs & result)
- `ChapterUnlock` (unique `[studentUserId, chapterId, syllabusVersionId]`, prevents duplicates & cross-syllabus carry-over)
- `FacultyOverride` (preserves `originalScorePct`, requires reason & evidence), `OverrideApproval`

### 6. Treasure Hunt (9 — preserves existing frontend)
- `TreasureKey` (5 gems: `RUBY`, `SAPPHIRE`, `EMERALD`, `AMETHYST`, `TOPAZ`)
- `TreasureMap` (unique `mapKey`, 7 subjects)
- `TreasureCheckpoint` (unique `checkpointCode`, unique `[mapId, unitNumber]`)
- `TreasureQuiz`, `TreasureQuizQuestion` (unique `externalKey`)
- `TreasureStudentProgress` (unique `[studentUserId, mapId]`)
- `TreasureCheckpointProgress` (unique `[studentUserId, checkpointId]`)
- `TreasureQuizAttempt` (unique `idempotencyKey`, unique `[studentUserId, quizId, attemptNumber]`)
- `TreasureKeyInventory` (**unique `[studentUserId, checkpointId]`** prevents duplicate key awards)
- `TreasureChestReward` (1:1 with `TreasureMap`), `TreasureRewardHistory` (**unique `[studentUserId, rewardId]`** prevents duplicate chest rewards)

### 7. Teacher & Academic Operations (8)
- `AttendanceSession` (unique `[schoolId, sectionId, sessionDate, periodNumber]`), `AttendanceRecord` (unique `[sessionId, studentUserId]`)
- `TimetableEntry` (unique `[schoolId, academicYearId, sectionId, dayOfWeek, periodNumber]`), `CalendarEvent`
- `Assignment`, `AssignmentSubmission` (unique `[assignmentId, studentUserId]`)
- `StudentPerformanceSnapshot` (video completion kept separate from mastery), `InterventionRecord`

### 8. Live Classes, Communication, Notifications, AI Governance, Support & Billing (17)
- `LiveClass` (unique `roomCode`), `Announcement`, `MessageThread`, `Message`
- `Notification`, `NotificationPreference` (unique `[userId, category]`)
- `PromptVersion`, `AIJob`, `GeneratedAsset` (default `REVIEW_REQUIRED`), `ReviewDecision` (mandatory human gate before publish)
- `SupportTicket` (masked email/phone, `accessApproval`), `ExportRequest` (expiring)
- `SubscriptionPlan`, `Subscription`, `Invoice`, `Payment` (unique `externalPaymentId`, unique `idempotencyKey`), `FeatureFlag`

## Note on Exact Model Count
The `prisma/schema.prisma` file contains **98 models** across the 8 sections above (including `Enrolment`, `TeacherAllocation`, `TreasureKey`, `TreasureChestReward`, `FeatureFlag`, etc.) and **61 enums**.

## Key Backend Integration Rules (January 3)
1. **Strict progression formula:** Check `earnedMarks * 100 > maxMarks * thresholdPct` using `Decimal` arithmetic (`70.00%` MUST fail; `70.01%` passes). Never round.
2. **Atomic unlock transaction:** Finalize `Score`, append `ProgressionEvaluation`, and upsert `ChapterUnlock` inside a single `prisma.$transaction`.
3. **Human review gate:** Reject publishing any `Lesson`, `VideoLesson`, `ContentAsset`, or `GeneratedAsset` with `isAiGenerated = true` unless an `APPROVED` `ReviewDecision` exists.
4. **Tenant scoping:** Always filter queries by authenticated `schoolId` (except global roles with audited access).
5. **Treasure Hunt backend verification:** Verify `TreasureKeyInventory` count >= `TreasureChestReward.requiredKeysCount` inside a transaction before creating `TreasureRewardHistory`.
