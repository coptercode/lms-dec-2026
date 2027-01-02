# LMS Database ER Diagram

This Mermaid ER diagram summarizes the core normalized PostgreSQL relational architecture defined in [schema.prisma](file:///C:/Users/acer/Desktop/lms-github/prisma/schema.prisma) across all 8 LMS portals, multi-board curriculum separation, strict `> 70%` progression, Treasure Hunt, academic operations, AI human-review governance, support, and billing.

## 1. Tenancy, Identity & Scoped RBAC

```mermaid
erDiagram
    School ||--o{ Campus : "has"
    School ||--o{ AcademicYear : "runs"
    School ||--o{ AuditEvent : "logs (append-only)"
    School ||--o{ User : "scopes"
    School ||--o{ Section : "operates"

    Role ||--o{ RolePermission : "grants"
    Permission ||--o{ RolePermission : "mapped via"
    User ||--o{ UserRole : "assigned"
    Role ||--o{ UserRole : "defines"

    User ||--o| UserProfile : "has"
    User ||--o| StudentProfile : "student details"
    User ||--o| TeacherProfile : "teacher details"
    User ||--o| StaffProfile : "staff details"
    User ||--o{ Session : "authenticates"
    User ||--o{ PasswordResetToken : "recovers"

    User ||--o{ GuardianLink : "guardian"
    User ||--o{ GuardianLink : "student"
    User ||--o{ ConsentRecord : "records"
```

## 2. Multi-Board Curriculum Engine (TN State, CBSE, ICSE, ISC)

```mermaid
erDiagram
    Board ||--o{ BoardClass : "supports"
    Class ||--o{ BoardClass : "mapped to"
    Board ||--o{ SyllabusVersion : "versions"
    SyllabusVersion ||--o{ Subject : "contains"
    Stream ||--o{ Subject : "groups"
    Subject ||--o{ PaperComponent : "exam structure"
    Subject ||--o{ Unit : "organizes"
    Subject ||--o{ Chapter : "contains"
    Unit ||--o{ Chapter : "groups"
    Chapter ||--o{ Chapter : "prerequisite"
    Chapter ||--o{ Topic : "contains"
    Topic ||--o{ LearningOutcome : "measures"
    Topic ||--o{ TopicEquivalency : "source"
    Topic ||--o{ TopicEquivalency : "target"

    Section ||--o{ Enrolment : "enrols"
    User ||--o{ Enrolment : "student"
    Section ||--o{ TeacherAllocation : "assigns"
    User ||--o{ TeacherAllocation : "teacher"
    Subject ||--o{ TeacherAllocation : "teaches"
```

## 3. Digital Learning, AI Tutor & Revision

```mermaid
erDiagram
    Topic ||--o{ ContentAsset : "attaches"
    Topic ||--o{ Lesson : "has"
    Topic ||--o{ VideoLesson : "streams"
    User ||--o{ TopicProgress : "tracks"
    Topic ||--o{ TopicProgress : "measured"
    User ||--o{ ChapterProgress : "summarizes"
    Chapter ||--o{ ChapterProgress : "measured"
    User ||--o{ UnitProgress : "summarizes"
    Unit ||--o{ UnitProgress : "measured"
    User ||--o{ Bookmark : "saves"
    User ||--o{ LearnerNote : "writes"
    User ||--o{ RevisionSchedule : "schedules"
    User ||--o{ LearningActivity : "logs"
    User ||--o{ MistakeNotebookEntry : "records"
    User ||--o{ AITutorSession : "asks"
    AITutorSession ||--o{ AITutorMessage : "contains"
```

## 4. Assessment, Grading & Strict >70% Progression

```mermaid
erDiagram
    Question ||--o{ QuestionVersion : "versions"
    QuestionVersion ||--o{ QuestionOption : "options"
    Assessment ||--o{ AssessmentSection : "sections"
    Assessment ||--o{ AssessmentItem : "items"
    QuestionVersion ||--o{ AssessmentItem : "pinned"
    Assessment ||--o{ Attempt : "attempts"
    Attempt ||--o{ Response : "responses"
    AssessmentItem ||--o{ Response : "answers"
    Attempt ||--o| Score : "finalized score"
    Attempt ||--o{ FacultyEvaluation : "rubric grading"
    Score ||--o{ RegradeRequest : "regrade workflow"

    ProgressionPolicy ||--o{ ProgressionEvaluation : "rules"
    Score ||--o{ ProgressionEvaluation : "evaluated"
    ProgressionEvaluation ||--o{ ChapterUnlock : "auto unlock"
    FacultyOverride ||--o{ OverrideApproval : "reviewed"
    FacultyOverride ||--o{ ChapterUnlock : "override unlock"
    Chapter ||--o{ ChapterUnlock : "target"
    SyllabusVersion ||--o{ ChapterUnlock : "isolated by"
```

## 5. Treasure Hunt Adventure Module

```mermaid
erDiagram
    TreasureKey ||--o{ TreasureCheckpoint : "assigned key"
    TreasureMap ||--o{ TreasureCheckpoint : "contains"
    TreasureMap ||--o| TreasureChestReward : "final reward"
    TreasureCheckpoint ||--o| TreasureQuiz : "hosts"
    TreasureQuiz ||--o{ TreasureQuizQuestion : "questions"

    User ||--o{ TreasureStudentProgress : "plays"
    TreasureMap ||--o{ TreasureStudentProgress : "tracks"
    User ||--o{ TreasureCheckpointProgress : "tracks"
    TreasureCheckpoint ||--o{ TreasureCheckpointProgress : "state"
    TreasureQuiz ||--o{ TreasureQuizAttempt : "attempts"
    User ||--o{ TreasureKeyInventory : "collects (unique)"
    TreasureCheckpoint ||--o{ TreasureKeyInventory : "grants once"
    TreasureKey ||--o{ TreasureKeyInventory : "gem"
    User ||--o{ TreasureRewardHistory : "claims (unique)"
    TreasureChestReward ||--o{ TreasureRewardHistory : "granted once"
```

## 6. School Operations, AI Governance, Support & Billing

```mermaid
erDiagram
    AttendanceSession ||--o{ AttendanceRecord : "marks"
    Section ||--o{ TimetableEntry : "schedules"
    Section ||--o{ LiveClass : "hosts"
    Assignment ||--o{ AssignmentSubmission : "receives"
    MessageThread ||--o{ Message : "contains"
    User ||--o{ Notification : "receives"
    User ||--o{ NotificationPreference : "configures"

    PromptVersion ||--o{ AIJob : "templates"
    AIJob ||--o{ GeneratedAsset : "produces"
    GeneratedAsset ||--o{ ReviewDecision : "human gate"
    ContentAsset ||--o{ ReviewDecision : "reviewed"
    Lesson ||--o{ ReviewDecision : "reviewed"
    VideoLesson ||--o{ ReviewDecision : "reviewed"

    SubscriptionPlan ||--o{ Subscription : "subscribes"
    Subscription ||--o{ Invoice : "bills"
    Invoice ||--o{ Payment : "settles"
    School ||--o{ SupportTicket : "raises"
    School ||--o{ ExportRequest : "exports"
```
