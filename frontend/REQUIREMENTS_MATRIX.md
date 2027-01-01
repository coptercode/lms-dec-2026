# LearnSphere • backend-to-frontend requirements and coverage matrix

**Source:** the supplied `lms-backend-karthi` snapshot (January 1, 2027). The backend's `docs/REQUIREMENTS_COMPLETION_CHECKLIST.md` describes a separate frontend; this document instead tracks the current Dharshini React frontend. The source manifest contains 350 entries. Four nested mounted AI assistant routes are additionally recorded, for **354 total operations**. `API_COVERAGE.csv` lists each method/path, permission description, source file/line, Zod-derived request fields, query fields and frontend treatment.

**Status meanings:** Dedicated = task-specific UI; Forms = searchable, role-scoped API workflow forms, often requiring IDs from list/detail records and JSON for nested fields; Provider = routes exist in source but normal server startup does not mount/configure a provider; Backend gap = cannot be supplied reliably without backend changes; Existing = prior frontend retained. Frontend compile and fixture tests are not equivalent to a live database test.

| Requirement (original checklist) | Current frontend coverage | Remaining work / verification |
|---|---|---|
| 1. Eight role portals and RBAC | Existing role dashboard + role-specific module navigation, account security, permission-filtered forms. | Backend remains sole authorization authority; test real account/tenant combinations. |
| 2. Multi-school, TN State, CBSE, ICSE, ISC, grades 9–12 | Curriculum boards, streams, classes, academic years, syllabi/versioning, sections, enrolment and teacher allocations; school management. Forms. | Load actual board seeds and test school/board isolation. |
| 3. Teacher-controlled subject management | Assigned subject/chapter/item learner view; staff forms for subjects, visibility/publish, grade mappings, assignments and chapter/item CRUD. | Staff action forms, not a full drag-and-drop curriculum editor. |
| 4. Student portal | Dedicated subject explorer, topic packages, videos, materials, course tasks, exams, assignments, tutor, calendar, messages. Forms for notifications, portfolio, intervention and regrade. | Flashcards, spaced repetition, simulations, full mistake notebook and adaptive practice not supported by source. |
| 5. Strict >70% chapter progression | Existing course/locked chapter view, chapter attempt flow and override UI, new oversight forms for decisions and bulk unlock. | Backend controls exact threshold; do not recalculate or grant local quest privileges. |
| 6. Teacher/faculty portal | Teacher dashboard, faculty roster, subjects, content, lecture and material upload, question bank, exams, assignments, practicals, attendance, timetable, messaging, grading, reports and interventions. Staff forms. | End-to-end real allocations, grading and bulk imports; dedicated timetable grid and annotation UI remain. |
| 7. Parent/guardian portal | Linked learners and dedicated child summary selector (dashboard, video, library, exams, course, attendance), guardian consent, concerns, meetings and messages. | Consent/tenant live verification; standalone parent report PDF endpoint not present. |
| 8. Academic coordinator portal | Assessment/content review, overrides and decisions, bulk unlock, attendance, timetable, interventions, school analytics and moderation. | Workflows use forms and backend review gates. |
| 9. School administrator portal | Users, roles/invites, sections/enrolments, faculty, course/subject mappings, assessments, analytics, support approvals, privacy requests and imports. | Billing provider, dedicated visual bulk-import review and timetable planner pending. |
| 10. Content reviewer portal | Curriculum author/approve/publish, import previews/approval/rollback, lessons/resources, AI asset review/edit/publish. | Board-assignment and no-self-approval checks must be tested live. |
| 11. Platform super-admin | School onboarding/suspension/activation, feature flags, audits, health, role and MFA resets, imports and support allocation. | Billing/coupon/refund routes provider-gated; school-scoped operations may require explicit school IDs. |
| 12. Support portal | Tickets, assigned masked linked-record access, own profile/security; admin assignment and approval tools. | Verify time-bound support grants, masked results and denial with live role accounts. |
| 13. AI tutor and intelligent learning | Dedicated canonical tutor using topicKey, study-plan view; report/escalate actions, assistant context/note and staff AI job/asset review forms. | Canonical backend can use mock provider. Secondary assistant chat intentionally disabled because this source lacks the active-graded-exam guard. Full RAG, translations, concept maps, flashcards and real LLM key remain backend/provider work. |
| 14. AI animated concept videos | AI jobs, run/review/publish forms; existing video classroom, file playback and content administration. | Actual animation/rendering provider, captions/transcript/licensing and real adaptive video infrastructure required. |
| 15. Assessment/examination engine | Existing chapter tests; timed examination list/start/resume, answer autosave, review flags, tab-switch reporting, submit, released results; staff question/exam generation, monitoring, grading and PDF forms. | Actual backend answer format needs live teacher-created questions; no frontend self-grading; adaptive blueprint, accommodations and some question types absent. |
| 16. Assignments/projects/practicals | Dedicated assignment submission and signed attachments; staff create/group/publish/grade/feedback, practicals and portfolio forms. Course completion task workflow and certificates. | Per-member contribution and interactive annotation not present; no fabricated grades. |
| 17. Live classes/communication | Calendar events and safe meeting links, channel messages, moderation/notice/meeting/concern forms. | WebRTC/live provider routes tracked but not mounted in normal server; no simulated video call. |
| 18. Analytics/interventions | Existing dashboard summaries, analytics and intervention forms, exports with signed download. | Chart/heatmap and trend design not implemented; no invented statistics. |
| 19. Content/digital assets | Topic resources, external and signed downloads, signed scan-aware uploads for lesson/assignment/portfolio, binary library/video upload, notes/bookmarks. | Server validates permission, file type, scan and publication; OCR/dedup/takedown not implemented in source. |
| 20. Billing/subscriptions | Provider-dependent module listed, 10 client operations tracked; webhook tracked as server transport. | Default server doesn't mount billing; payment integration intentionally not enabled, not simulated. |
| 21. Notifications/integrations | Own notifications and preferences forms; communication/calendar UI. | SMTP/SMS/WhatsApp real providers and calendar sync require backend configuration/implementation. |
| 22. Technical architecture | React 19 + TypeScript + Vite, proxy port 3000, /api/v1, shared JWT requests and binary transport. Source-derived operation catalog. | Confirm deployed origin/CORS and API docs. |
| 23. Database/backend | No modifications outside frontend. | Running PostgreSQL, migrations, seed and real backend route verification are necessary. |
| 24. Security & child safety | Bearer JWT with existing sessionStorage flow, logout/401 clear, MFA challenge/enroll/confirm/recovery/reset and recent reauth forms; backend consent/moderation and signed URLs. | Browser token storage inherited from previous frontend, differs from cookie-only production checklist. Review security with backend team; no tokens in URLs. |
| 25. Quality assurance | Build/TypeScript and frontend contract/route-catalog fixture tests. | Live sign-in, role access, exam deadlines, upload scan, real-DB test and browser E2E remain. |
| 26. Execution rules | Source manifest tracking, docs and frontend-only patch. | No claim of live integration or remote push without access. |

## Additional implemented modules beyond the checklist's original frontend evidence

- Video-learning: dashboard, lecture browsing/details, playback progress, embedded questions, bookmarks/notes/doubts; staff upload, reorder and answer doubts; parent and admin summaries.
- Digital library: material listing/detail, authorized PDF/file reading, reading progress, page bookmarks, personal notes, management and parent/admin summaries.
- Course completion: course task state and sequence, assignments, progress, notes PDFs and certificates, task/grade management and parent/admin analytics. Learner UI never accepts a self-reported passing score for graded quizzes. Backend task-to-assessment linking requires confirmation.
- Examinations: timed exam list, server sessions, save/submit, actual status and result policy, question-bank forms, automated paper generation API, monitor and print exam.
- Faculty and invitations: departments, courses, expertise, workloads, allocation history, enrolment approvals/transfers, teacher/student/parent invitations, resend/revoke and bulk invitations.
- Calendar: aggregated class schedules, exam timings and submission deadlines, create/update scheduled classes, external meeting link when valid.
- Account onboarding, invitations, reset/OTP, session controls, MFA and privacy requests.
- Treasure Quest remains the existing per-student local mini-game; there is no /api/v1/quest endpoint in this backend.

## Backend backlog (explicitly tracked, no fake endpoints)

From `docs/PHASE_8C2_BACKLOG.md`: individual/family billing plans and usage limits; cross-board equivalency; richer dedicated study-plan KPI system (assistant now has a study-plan route, not full adaptive scheduling); timed drills, flashcards, adaptive practice, mistake notebook, spaced repetition, profile device/language settings; temporary delegated access; AI translations, concept maps, flashcards, real vector retrieval, HLS/DASH transcoding, multilingual narration; extra matching/ordering questions, randomization, accommodations, per-member group contributions; OCR, full-text search, deduplication, takedown; maintenance banners/release notes/incident messaging; external SMTP/SMS/WhatsApp and calendar sync; S3 storage; backend dependency audit. The source examination module already exposes fill-blank, assertion-reason and negative marking fields, so those are tracked in the forms and basic exam renderer, not treated as entirely absent.

## API operation status key (CSV)

- **workspace (307):** mapped to role-scoped browser workflow, using a dedicated view in key learner modules or source-derived action form. Results, field types, nested JSON input and errors are supported; not 307 separately hand-designed screens or real-DB-tested flows.
- **public (12):** login/MFA verification use original sign-in; other public registration, OTP, invite and password reset actions in account access panel.
- **transport (13):** infrastructure/diagnostics and signed-token transfer, sign-out and cookie CSRF/refresh endpoints. No automatic refresh in the existing bearer workflow.
- **provider (21):** live and billing client routes in source; normal backend startup does not supply the optional providers.
- **deferred (1):** secondary AI assistant chat; safety guard gap.

The generated catalog is source-derived, not a substitute for live Swagger/OpenAPI. Regenerate with `node scripts/generate-backend-catalog.mjs <backend-directory>` and then `node scripts/catalog-report.mjs` when backend source changes. Zod cross-field refinements and service-level permissions are enforced by the backend; some complex inputs need JSON and manual record IDs.
