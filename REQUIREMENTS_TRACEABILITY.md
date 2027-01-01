# LMS requirements traceability
Desktop originals only. Physical PDF pages are used. R refers to the short document and D to the detailed specification. The previous optional roadmap is superseded. Preserve Treasure Hunt without extending it.
## Implementation order
1. Verify source and record gaps.
2. Visual system, navigation and student dashboard.
3. Authentication and learning UI.
4. Academic workflows.
5. Remaining portals.
6. Integrate existing services and approved models.
7. Responsive, accessibility, security and release tests.
## Original requirements
|ID|Requirement|Detailed work records|
|---|---|---|
|R1|Multi-Board Curriculum Management|D3|
|R2|Multiple User Roles and Access Control|D2, D22|
|R3|Student Dashboard|D4|
|R4|Digital Learning and Study Materials|D4, D16|
|R5|AI-Powered Personal Tutor|D10|
|R6|AI Animated Concept Video Generation|D11|
|R7|Online Assessment and Examination System|D12|
|R8|Automatic Chapter Progression|D5|
|R9|Teacher and Faculty Dashboard|D6|
|R10|Parent Dashboard|D7|
|R11|School Administration Management|D8|
|R12|AI-Based Student Performance Analytics|D15|
|R13|Assignments and Project Management|D13|
|R14|Live Classes and Communication|D14|
|R15|Attendance and Timetable Management|D4, D6, D14|
|R16|Notifications and Reminders|D18|
|R17|Security, Database and Technical Architecture|D20, D21, D22|
|R18|Super Admin and Complete Platform Control|D9, D17|
## Detailed work records
The active workspace has no server. Desktop/lms-github has Express health endpoints only. Models below are related Prisma declarations there, not evidence of connected storage. A dash means no corresponding domain model found. No database changes. UI evidence is partial and does not establish acceptance.
|ID|Requirement|Physical pages|Existing status|Frontend|Backend API|Database model|Pending work|Testing|
|---|---|---|---|---|---|---|---|
|D1|Product vision and scope|3|UI only|App|Missing|—|Confirm school scoping and feature availability|Open|
|D2|Roles, access and permissions|3–4|UI only|App, AppShell, roles|Missing|Role|Server permissions, guardian links, scoped access for all eight portals|Open|
|D3|Multi-board curriculum engine|5|UI only|boards, curriculum|Missing|Board, Class, BoardClass|Separate syllabus versions, subject data, mapping and transfers|Open|
|D4|Student portal|5–7|UI only|StudentDashboard, StudentExtras, TopicLearningPage|Missing|—|Replace sample data, persist notebook, spaced review, simulations and study records|Open|
|D5|Topic assessment and chapter progression policy|7–9|Local grading and progression only|AssessmentEngine, LMSContext, FacultyOverridePage|Missing|AuditEvent|Finalize teacher marking, attempt policy, overrides, regrades and event history|7 helper tests pass. Workflow untested|
|D6|Teacher/faculty portal|9–10|UI only|TeacherDashboard, FacultyOverridePage|Missing|—|Rosters, authoring, grading and remediation|Open|
|D7|Parent portal|10|UI only|ParentPortal|Missing|—|Verified guardian access, progress and messaging|Open|
|D8|School administration|10–11|UI only|SchoolAdminPortal, CoordinatorPortal|Missing|School, Campus, AcademicYear|School configuration, allocation and policy enforcement|Open|
|D9|Platform super-admin|11|UI only|SuperAdminSupport|Missing|School|Distinct tenant, monitoring, service, flag and support workflows|Open|
|D10|AI tutor and intelligent learning|11–12|Sample study material only. Free text offline|AITutorPage|Missing|—|Grounding, moderation, escalation and graded exam control|Open|
|D11|Animated concept-video generation|12–13|UI only|AIVideoStudio, ReviewerPortal|Missing|—|Generation jobs, review, captions and publication|Open|
|D12|Assessment and examination engine|13|Session-only marking queue|AssessmentEngine, TeacherDashboard|Missing|—|Autosave, timing, accommodations, question bank and results|Open|
|D13|Assignments, projects and practicals|13–14|UI only|AssignmentsPage|Missing|—|File transfer, projects, rubrics and feedback|Open|
|D14|Live classes and communications|14|UI only|LiveClassPage, PortalPages, StudentExtras|Missing|—|Conferencing, communication, attendance and scheduling|Open|
|D15|Analytics and interventions|14–15|UI only|AnalyticsPage, DashboardWidgets|Missing|—|Verified metrics, predictions and interventions|Open|
|D16|Content and media management|15|UI only|MediaLibraryPage, ReviewerPortal|Missing|—|Storage, versioning, approvals and rights|Open|
|D17|Payments and subscriptions|15|UI only|BillingNotificationsSettings|Missing|—|Subscriptions, payments and receipts|Open|
|D18|Notifications and integrations|15–16|UI only|BillingNotificationsSettings|Missing|—|Delivery, reminders and integrations|Open|
|D19|UX/UI and button catalogue|16–17|Student cover, course tiles and mobile dialog updated|AppShell, Primitives, AuthScreens|Missing|—|Action audit, translations, Lite Mode and accessible layouts|Open|
|D20|Technical architecture|17–18|Unverified|App, LMSContext|Missing|—|Connect existing Express service and real infrastructure|Open|
|D21|Database and API requirements|18–19|Unverified|LMSContext, types/lms|Missing|School, Campus, Role, Board, Class, BoardClass, AcademicYear, AuditEvent|Verify contracts and approved persistence|Open|
|D22|Security, privacy and child safety|19–20|Unverified|AuthScreens, App|Missing|Role, AuditEvent|Identity, tenant isolation, consent, retention and safeguarding|Open|
|D23|Non-functional requirements|21|Unverified|index.css, AppShell|Missing|—|Performance, reliability and accessibility checks|Open|
|D24|QA, acceptance and release gates|21–22|Unverified|All portals|Missing|—|Run acceptance matrix and release gates|Open|
|D25|Roadmap and team responsibilities|23–25|Unverified|All portals|Missing|—|Verify dependencies, ownership and launch readiness|Open|
## Verification record

- Node 24, `node --test tests/progression.test.mjs` passed 7/7. Tests cover raw ratios of 69.995%, 70%, 70.4%, 71%, 100%, invalid marks, provisional status and assessment type. They do not test server authorization or an entire exam.
- `npm.cmd run build -- --outDir dist-verification` passed TypeScript and Vite production bundling. Existing dist preserved.
- D5 and D12 use src/progression.ts, AssessmentEngine and LMSContext. Subjective answers wait for local teacher marking. Refresh discards the queue. Authorization, school isolation and persistence remain open. Sample Chemistry and Mathematics question totals differ from declared marks. Reconcile with approved papers before enabling progression for them.
- D19 browser, mobile, keyboard, Tamil coverage and bandwidth measurements remain open. No complete role regression run. Treasure Hunt source unchanged.
- No service created or database changed. Desktop/lms-github is separate from the current folder. Confirm team integration target before modifying that repository.

## Acceptance checklist by source page
Extracted clauses retain the original order. Tables may be flattened. Check the PDF for column relationships. Each unchecked clause inherits its section’s open status.
### Short p. 1
- [ ] 18 ADVANCED LMS REQUIREMENTS Simple Explanation | State Board
- [ ] CBSE
- [ ] ICSE
- [ ] ISC | Classes 9–12
- [ ] 1. Multi-Board Curriculum Management The LMS must support Tamil Nadu State Board, CBSE, ICSE and ISC for Classes 9–12. Each board should have its own syllabus, subjects, chapters and examination patterns.
- [ ] 2. Multiple User Roles and Access Control Provide separate portals for students, teachers, parents, school administrators, academic coordinators and super-admins. Each role should access only its permitted features.
- [ ] 3. Student Dashboard Students should see their subjects, chapters, learning progress, upcoming exams, assignments, attendance, marks and recommended learning activities in one place.
- [ ] 4. Digital Learning and Study Materials Provide chapter-wise and topic-wise videos, notes, PDFs, presentations, diagrams, examples, practice questions and downloadable materials.
- [ ] 5. AI-Powered Personal Tutor An AI chatbot should answer students’ doubts, explain difficult concepts, generate examples, summarize lessons and provide personalized study guidance.
- [ ] 6. AI Animated Concept Video Generation The system should generate animated educational videos for every subject and topic using AI. Teachers should be able to review, edit and approve videos before publishing them.
- [ ] 7. Online Assessment and Examination System Support MCQs, multiple-select questions, fill-in-the-blanks, matching, numerical problems, short answers and long answers. Include timers, automatic evaluation, manual grading and result analysis.
- [ ] 8. Automatic Chapter Progression Students can unlock the next chapter only when they score more than 70% in the required topic assessment. A score of 70.01% or above unlocks automatically. A score of 70% or below keeps the next chapter locked and recommends revision and reassessment. Teachers may manually unlock it after reviewing overall performance. Record the teacher’s reason for every override.
- [ ] 9. Teacher and Faculty Dashboard Teachers should be able to upload study materials, create lessons, conduct assessments, manage assignments, monitor student performance, mark attendance and provide feedback.
- [ ] 10. Parent Dashboard Parents should be able to monitor their children’s attendance, marks, academic progress, assignments, examination schedules and teacher feedback.
- [ ] 11. School Administration Management School administrators should manage students, teachers, classes, sections, subjects, academic years, timetables, attendance, accounts and school-level reports.
- [ ] 12. AI-Based Student Performance Analytics Use AI and analytics to identify weak students, detect learning gaps, predict academic performance and recommend personalized improvement plans.
- [ ] 13. Assignments and Project Management Teachers should create homework, practical assignments, projects and activities. Students should submit their work online and receive marks, corrections and feedback.
### Short p. 2
- [ ] 14. Live Classes and Communication Provide live online classes, video meetings, chat, doubt-clearing sessions, announcements and teacher-parent communication.
- [ ] 15. Attendance and Timetable Management Maintain student and teacher attendance, daily schedules, class timetables, holidays and academic calendars. Generate attendance reports automatically.
- [ ] 16. Notifications and Reminders Send notifications about examinations, assignments, attendance, live classes, results, announcements and important academic activities through the app, email or SMS.
- [ ] 17. Security, Database and Technical Architecture Use secure login, role-based access, encrypted data, backups and proper data protection. The system should support multiple schools and large numbers of users. Suggested stack: React + TypeScript (frontend); Node.js + Express (backend); PostgreSQL (database); LLM APIs, RAG and Hugging Face models (AI); S3-compatible storage; HLS/DASH (video streaming); WebSocket and WebRTC (real-time communication).
- [ ] 18. Super Admin and Complete Platform Control The super-admin should have complete platform-level control, including school registration, user management, subscription plans, payment monitoring, AI usage, storage limits, system settings, security logs and platform reports. Final Objective: Develop a complete AI-powered LMS that supports multiple education boards, provides personalized learning, generates animated educational content, evaluates students and manages the entire academic process from Class 9 to Class 12.
### Detailed p. 3
- [ ] 1. Product vision and scope Build a unified digital learning platform for secondary and higher-secondary students. Support multiple education boards without mixing syllabi. Provide complete teaching, learning, assessment, communication and school-administration workflows. AI should improve explanation, practice, revision and content production while educators retain academic control.
- [ ] Curriculum-first: every asset and assessment maps to board, academic year, class, subject, chapter, topic and learning outcome.
- [ ] Mastery-based progression: students advance through transparent learning gates; faculty decisions are auditable.
- [ ] Teacher-in-control: AI assists but does not autonomously publish official academic content or make high-stakes progression decisions.
- [ ] Accessible and responsive: desktop, tablet and mobile; captions, transcripts, keyboard navigation and low-bandwidth support.
- [ ] Safe by design: age-appropriate AI, privacy protection, moderated communication and guardian access controls.
- [ ] Scalable operations: multi-school tenancy, secure media, background jobs, auditability, monitoring and disaster recovery. Included modules
- [ ] Student, parent/guardian, teacher, coordinator, school-admin and platform super-admin portals.
- [ ] State Board, CBSE, ICSE and ISC configurations for Classes 9–12.
- [ ] Curriculum, topic learning, animated videos, AI tutor, practice, assessments, assignments, examinations, live classes, attendance and analytics.
- [ ] School operations, timetable, notifications, subscriptions, reporting, content governance and support. Configurable policies
- [ ] Academic year, language, grading scale, pass marks, exam pattern, subject combinations, streams and school calendar.
- [ ] Topic completion requirements such as video, notes, practice and assessment.
- [ ] Progression threshold, attempt policy and faculty override approval rules. Out of scope unless separately approved
- [ ] Physical hardware, biometric devices, CCTV, transport tracking and payroll.
- [ ] AI-only high-stakes academic decisions or autonomous publication of official exam content.
- [ ] Unauthorized copying of copyrighted textbooks, videos, papers or third-party content.
- [ ] 2. Roles, access and permissions Role Purpose Permission boundary Student Learn, practise, submit and track Own account, assigned curriculum, permitted assessments, own results. progress.
### Detailed p. 4
- [ ] Parent/guardian Support linked learner. Only consent-authorized linked learner data. Teacher/faculty Teach, assess, grade and support. Assigned classes/subjects, content, assessments and permitted overrides. Academic coordinator Coordinate academic delivery. Assigned grade/department, teacher allocation and oversight. School admin Operate institution. Tenant-scoped users, sections, timetable, enrolment and reports. Content reviewer Quality-check assets. Assigned subject/board queues, approval and version history. Platform super-admin Operate SaaS platform. Global tenants, plans, configuration, audit and service health. Support agent Resolve support tickets. Ticket-scoped access with sensitive fields masked.
- [ ] Implement role-based access plus tenant, school, campus, class, subject, board and resource scopes.
- [ ] Enforce authorization on every backend operation; hiding a button is not security.
- [ ] Temporary delegated access requires expiry, reason and approver.
- [ ] Step-up authentication for role changes, grade overrides, exports, refunds and deletion.
- [ ] Audit grade, attendance, permission, publication, export, billing and support-access changes.
### Detailed p. 5
- [ ] 3. Multi-board curriculum engine The curriculum service must represent each board's official structure independently. ICSE and ISC must be stored as distinct council/qualification contexts even if the user interface groups them under one selector. Hierarchy: Board/Council → Academic Year → Class → Stream/Group → Subject → Paper/Component → Unit → Chapter → Topic → Subtopic/Learning Outcome → Lesson/Asset/Activity.
- [ ] Board configuration: code, jurisdiction, academic session, medium, grading, exam model and official reference.
- [ ] Classes 9, 10, 11 and 12; support senior-secondary streams and configurable subject combinations.
- [ ] Subjects may be compulsory, elective, optional, language, practical or project-based.
- [ ] Topic metadata: learning objectives, prerequisites, estimated time, difficulty, concepts, misconceptions and assessment blueprint.
- [ ] Syllabus versioning: preserve historical versions; map renamed or changed topics across sessions without overwriting history.
- [ ] Cross-board mapping may identify equivalent concepts but must not merge official syllabus content or assessment patterns.
- [ ] Curriculum import requires template, validation, duplicate detection, preview, approval and rollback. Board Required configuration Tamil Nadu State Board State syllabus/session versions; Tamil and English medium; class/subject/group combinations; public exam pattern and practical/internal components. CBSE Session-specific curriculum, NCERT mapping where applicable, competency outcomes, internal assessment and board-style patterns. ICSE ICSE Classes 9–10 syllabus and subject components; practical/project/internal requirements where applicable. ISC ISC Classes 11–12 subject/paper structure, stream combinations and practical/project/internal components. Academic administrators must validate every curriculum against current official board publications before release. Board-specific differences must be preserved.
- [ ] 4. Student portal Dashboard
- [ ] Show profile, school, board, class, academic year, stream, subjects and personalized study plan.
- [ ] KPI cards: subject mastery, chapter completion, attendance, assignments, assessment average, study consistency and revision due.
- [ ] Today panel: timetable, next live class, due assignment, upcoming assessment, announcements and recommended task.
- [ ] Continue Learning resumes exact topic and saved playback position.
- [ ] Quick actions: My Subjects, Continue Learning, Ask AI Tutor, Practice, Take Assessment, Join Live Class, Timetable, Assignments, Notes and Progress Report.
### Detailed p. 6
- [ ] Subject and chapter explorer
- [ ] Subject cards show teacher, syllabus coverage, mastery, next class and pending work.
- [ ] Chapter list shows sequence, topics, completion, prerequisite status and lock reason.
- [ ] Topic list shows objectives, animated video, notes, practice, assessment and mastery status.
- [ ] Search by subject, chapter, topic, keyword, formula or glossary; filter weak, incomplete, bookmarked and revision-due topics.
- [ ] Actions: Open Subject, Expand Chapter, Start Topic, Resume, Bookmark, Add to Revision, View Prerequisites, Ask Doubt, Report Content. Topic learning room
- [ ] Tabs: Overview, Animated Concept, Lesson Video, Interactive Simulation, Notes, Worked Examples, Practice, Topic Assessment, Assignment, Doubts and Resources.
- [ ] Player: play/pause, seek, speed, captions, transcript, quality, fullscreen, picture-in-picture and resume.
- [ ] Notes: highlight, annotate, glossary, formula card, bookmark and permitted download/print.
- [ ] Worked examples: step reveal, hints, alternate solutions and common mistakes.
- [ ] Topic completion checklist displays all unmet requirements. Revision and profile
- [ ] Practice modes: topic, chapter, subject, mixed, timed drill, flashcards, weak-area and adaptive practice.
### Detailed p. 7
- [ ] Mistake notebook records incorrect answers, misconception, explanation, learner note and retry schedule.
- [ ] Spaced repetition schedules review from recall performance.
- [ ] Profile settings: language, accessibility, notification schedule, guardian links, devices and account security.
- [ ] 5. Topic assessment and chapter progression policy MANDATORY RULE: A student may proceed to the next chapter when the student scores strictly MORE THAN 70% in the required topic assessment OR when an authorized faculty member manually enables progression after reviewing overall performance. Exactly 70.00% does NOT satisfy automatic progression. 5.1 Automatic rule
- [ ] Each topic has a designated required assessment or assessment set that controls progression.
- [ ] Calculate percentage as earned marks divided by maximum possible marks multiplied by 100, applying the published marking rules.
- [ ] If the finalized score is greater than 70.00%, the system grants automatic progression eligibility and unlocks the next configured chapter.
- [ ] If the score is 70.00% or lower, the next chapter remains locked; show score, threshold, revision guidance and reassessment option.
- [ ] Default threshold is 70%; comparison is strictly greater-than. Policy changes require authorized academic configuration and versioning.
- [ ] Default multi-attempt policy is latest valid finalized attempt. School may configure highest valid attempt or teacher-selected attempt, but the rule must be visible before the assessment.
- [ ] Record the exact attempt and policy version used for every decision. 5.2 Faculty override
- [ ] Authorized teacher/faculty may unlock the next chapter below or at 70% after reviewing overall performance.
- [ ] Override evidence may include class participation, oral questioning, practical performance, assignment quality, improvement trend, observed competency or approved accommodation.
- [ ] Teacher actions: Unlock Next Chapter, Keep Locked and Assign Remediation, Request Coordinator Approval, or Reassess Student.
- [ ] Override requires a reason code and written evidence. Record teacher, student, subject/topic, assessment, original score, target chapter, timestamp and approval state.
- [ ] Override never changes or deletes the original assessment score.
- [ ] School may require coordinator approval for selected override cases or bulk unlocks. 5.3 Progression states State Meaning Student-facing behaviour LOCKED Threshold not met and no approved override. Chapter unavailable; display score, threshold and revision
### Detailed p. 8
- [ ] actions. ELIGIBLE Score >70% or override approved. Chapter can be opened. OVERRIDE_PENDING Additional approval required. Keep locked and show pending review. UNLOCKED Access granted. Open next chapter and show unlock source. CORRECTED/REVOKED Result corrected or erroneous unlock handled Recalculate with audit history and explanation. under policy. 5.4 End-to-end progression workflow
- [ ] Student completes topic learning activities and submits the designated progression assessment.
- [ ] System validates attempt limits, availability, identity/session and assessment integrity.
- [ ] Score is finalized; subjective answers remain provisional until teacher marking is complete.
- [ ] System evaluates the strict >70% condition using the selected attempt policy.
- [ ] If above threshold, create an automatic progression event and unlock next chapter.
- [ ] If not above threshold, keep locked and recommend revision, practice and reassessment.
- [ ] Faculty reviews performance and may submit override with reason and evidence.
- [ ] If approval is configured, coordinator approves or rejects; unlock only after approval.
- [ ] Notify student and relevant staff; retain full progression history.
### Detailed p. 9
- [ ] 5.5 Edge cases
- [ ] Use raw score ratio or configured precision; never round 69.995% upward to qualify. Recommended comparison uses raw ratio.
- [ ] Zero-mark or invalid assessment cannot unlock automatically.
- [ ] Regrade triggers recalculation and a new audit event; do not silently erase prior decision.
- [ ] Board/class transfer does not carry unlocks to unrelated syllabus versions without approved equivalency.
- [ ] Teacher reassignment preserves original override author and approver.
- [ ] Accommodations may adjust timing or format; threshold changes only through authorized policy.
- [ ] Bulk unlock requires permission, reason, preview, confirmation and per-student audit events. 5.6 Required screens and buttons Screen Actions Student result View Score, Review Answers, Revise Topic, Retry, View Unlock Status, Ask Teacher. Locked chapter Why Locked, View Required Assessment, Revise, Practice, Request Teacher Review. Teacher profile View Attempts, Topic Progress, Assignment, Attendance, Review Performance, Unlock Next Chapter, Assign Remediation. Override dialog Select Target Chapter, Select Reason, Add Evidence, Submit Override, Cancel. Coordinator queue View Evidence, Approve, Reject with Reason, Request More Information, View Audit. Progression history View Score, Rule, Override Reason, Approver, Timestamp, Export Authorized Record.
- [ ] 6. Teacher and faculty portal
- [ ] Dashboard: timetable, assigned classes, grading queue, attendance, live classes, assessments and learner alerts.
- [ ] Class overview: enrolment, attendance, syllabus coverage, mastery distribution, low-score topics and submissions.
- [ ] Quick actions: Create Lesson, Upload Notes, Generate Concept Video, Create Assessment, Create Assignment, Schedule Live Class, Take Attendance, Grade Work, Review Progression.
- [ ] Lesson planner: board, class, subject, chapter, topic, outcomes, prerequisites, teaching method, duration, activities and resources.
- [ ] Rich editor supports text, equations, diagrams, tables, media, citations and accessibility descriptions.
- [ ] AI actions: outline, simplify, translate, examples, glossary, questions, misconceptions and video storyboard.
- [ ] Publishing: Draft → Review → Approved → Scheduled → Published → Superseded/Archived.
### Detailed p. 10
- [ ] Assessment builder: board blueprint, marks, duration, attempts, shuffle, sections, availability and progression designation.
- [ ] Grading: objective auto-marking; rubrics for subjective work; annotate, feedback, save draft, publish, return and moderation.
- [ ] Student performance timeline includes attempts, score trends, assignments, attendance, participation and interventions.
- [ ] Faculty cannot falsify marks or edit raw responses; corrections use an audited regrade workflow.
- [ ] 7. Parent and guardian portal
- [ ] Secure invitation and verification; support multiple guardians and multiple learners with consent and school approval.
- [ ] Dashboard: attendance, chapter completion, assessment trends, deadlines, exams and announcements.
- [ ] Show progression status and whether unlock was automatic or faculty-authorized, with an appropriate explanation.
- [ ] Alerts for absence, repeated missed work, learning decline and upcoming exams; configure channels and quiet hours.
- [ ] Contact teacher, request meeting, acknowledge notice, submit concern and download progress summary.
- [ ] Do not expose private student conversations or unrelated learner records.
- [ ] 8. School administration portal
- [ ] Manage school profile, campuses, academic years, classes, sections, streams, subjects, teachers, students and guardian links.
- [ ] Bulk import/export with template, validation, duplicate detection, preview, error report and rollback.
- [ ] Timetable builder handles teacher, room, lab, period, break and substitution conflicts.
- [ ] Configure exam calendar, attendance policy, grading scale, progression threshold and faculty override approvals.
- [ ] Review override audit and unusual patterns; export authorized progression reports.
### Detailed p. 11
- [ ] Reports: class performance, topic mastery, attendance, syllabus coverage, teacher workload and remediation outcomes.
- [ ] School settings cannot bypass platform security or access another tenant.
- [ ] 9. Platform super-admin console
- [ ] Tenant onboarding, school activation/suspension, plan assignment and tenant-level feature flags.
- [ ] Global board templates, curriculum release governance, language configuration and content licensing.
- [ ] Role templates, support access approvals, audit search, session revocation and security alerts.
- [ ] Plans, invoices, coupons, tax settings, payment reconciliation and refund approvals.
- [ ] Service health: API, database, storage, video jobs, AI usage, queues, notifications and errors.
- [ ] Feature flags, maintenance banner, release notes, incident messages and configuration history.
- [ ] 10. AI tutor and intelligent learning
- [ ] Tutor context: board, syllabus version, class, subject, chapter, topic, approved notes, transcript and learner level.
- [ ] Modes: Explain Simply, Explain Deeply, Analogy, Step-by-Step Solve, Socratic Hint, Exam Answer, Quiz Me, Summarize and Translate.
- [ ] Ground answers in approved materials; show citations and distinguish syllabus facts from enrichment.
- [ ] Math/science answers show steps, formula, substitutions, units and checks.
- [ ] During locked or graded assessments, obey the configured help policy and do not provide prohibited answer completion.
- [ ] Chat actions: Follow Up, Simplify, Show Source, Give Example, Create Practice, Save Note, Report Answer and Clear Chat.
- [ ] Safety: age-appropriate response, prompt-injection defence, uncertainty handling and teacher escalation.
- [ ] Generate notes, summaries, flashcards, glossary, concept maps, formula sheets, worked examples, worksheets and revision plans.
- [ ] Generated questions include answer key, explanation, difficulty, outcome mapping, source and duplicate check.
- [ ] Every asset stores model/provider, prompt version, source references, reviewer and publication history.
- [ ] High-impact academic content requires human approval before student publication.
### Detailed p. 12
- [ ] 11. AI animated concept-video generation Every topic in every supported subject and board must be eligible for an animated concept explainer. Video generation runs asynchronously; students must have text, notes or teacher-created alternatives while rendering is in progress. Generation workflow
- [ ] Select board, academic year, class, subject, chapter and topic.
- [ ] Retrieve approved learning outcomes, teacher notes, glossary, diagrams and prerequisite knowledge.
- [ ] Generate storyboard: hook, prerequisite recap, explanation, visual demonstration, worked example, misconception correction, recap and quick check.
- [ ] Generate scene narration, labels, equations, animation instructions, diagrams, transitions and duration.
- [ ] Create licensed/generated visual assets: 2D motion graphics, 3D models, whiteboard, process flow, map, timeline or simulation.
- [ ] Generate narration, language variants, captions, transcript and glossary.
- [ ] Render preview/final video, adaptive streaming versions and low-bandwidth option.
- [ ] Check factual accuracy, syllabus alignment, equations, spelling, pronunciation, captions, accessibility and age suitability.
- [ ] Teacher/reviewer edits and approves; publish to exact topic and retain versions.
- [ ] Measure completion, replay, feedback, quiz improvement, rendering time and cost. Subject Visual explainers Mathematics Graphs, geometry construction, algebra balance, 3D solids, probability and derivations. Physics Force vectors, motion, circuits, waves, optics, fields, energy and atomic models. Chemistry Molecules, bonding, electron shells, reactions, titration, periodic trends and particle models. Biology Cell structures, mitosis, physiology, genetics, plant transport, ecology and anatomy. Computer Science Algorithm traces, flowcharts, memory, networks, database operations, code execution and security. Languages/Humanities Story scenes, grammar, pronunciation, history timelines, maps, civics and literature context.
### Detailed p. 13
- [ ] Studio controls: Generate, Regenerate Storyboard, Edit Script, Edit Scene, Replace Visual, Change Voice, Translate, Set Duration, Select 2D/3D/Whiteboard, Preview, Render, Pause, Resume, Cancel.
- [ ] Review: Submit for Review, Approve, Reject, Request Changes, Schedule, Publish, Unpublish, Create Version and Compare Versions.
- [ ] Analytics: views, completion, drop-off, replay, caption usage, feedback, assessment lift, generation time and cost.
- [ ] Support reduced motion, transcript, captions, audio-only and low-bandwidth playback.
- [ ] Use owned, licensed or generated assets and preserve provenance.
- [ ] 12. Assessment and examination engine
- [ ] Question metadata: board, syllabus version, class, subject, paper, chapter, topic, outcome, cognitive skill, difficulty, marks, type and source.
- [ ] Question types: single/multiple choice, true/false, fill-in, matching, ordering, numerical, short/long answer, diagram, case/source-based and assertion-reason where relevant.
- [ ] Lifecycle: Draft, Verified, Approved, Active, Retired; preserve version and usage history.
- [ ] Assessment types: topic quiz, chapter test, unit test, periodic, term, mock/public exam, practical, viva, diagnostic and adaptive assessment.
- [ ] Configure duration, attempts, marks, sections, randomization, negative marking if applicable, availability, accommodations and result release.
- [ ] Exam controls: Start, Instructions, Previous, Next, Mark for Review, Clear, Save & Next, Question Palette, Submit Section, Submit Exam and Confirm.
- [ ] Autosave responses and recover after connection interruption; define server cutoff and dispute process.
- [ ] Results show score, section breakdown, time per question, correct/incorrect/unattempted, explanations and next steps.
- [ ] Objective auto-marking; rubric marking for subjective work; AI feedback reviewed by teacher.
- [ ] Analytics: topic coverage, item difficulty, distractor performance, outcome mastery and cohort trends.
- [ ] 13. Assignments, projects, practicals and portfolios
- [ ] Create assignment with instructions, curriculum mapping, marks, rubric, due date, file types and resubmission policy.
- [ ] Accept text, PDF, image, presentation, spreadsheet, audio/video and approved project links.
### Detailed p. 14
- [ ] Student actions: View Instructions, Download Reference, Upload, Replace, Save Draft, Submit, View Feedback and Request Clarification.
- [ ] Teacher actions: Review, Annotate, Apply Rubric, Add Feedback, Return for Revision, Grade and Publish.
- [ ] Group projects support member roles, contribution records and shared submissions.
- [ ] Practical/lab record includes objective, apparatus, procedure, observations, result, viva and teacher verification.
- [ ] Portfolio stores selected work, milestones, certificates and feedback.
- [ ] 14. Live classes, timetable and communication
- [ ] Schedule recurring or one-off sessions with subject, class, teacher, time, agenda, duration and join policy.
- [ ] Live room: audio/video, screen share, chat, raise hand, participant list, mute, remove, lock, polls, Q&A;, whiteboard and breakout groups.
- [ ] Teacher controls: Start, End, Mute All, Admit, Remove, Share Screen, Launch Poll, Share Resource and Record where consented.
- [ ] Student controls: Join, Leave, Raise Hand, Ask Question, Respond to Poll, Open Resource and Report Issue.
- [ ] Post-class: attendance reconciliation, permitted recording, transcript, notes, follow-up work and participation report.
- [ ] Moderated messaging for class announcements and approved teacher/student/guardian channels with retention controls.
- [ ] 15. Analytics and interventions
- [ ] Track topic status, attempts, mastery estimate, time-on-task, video completion, assignment completion and revision separately.
- [ ] Video completion is not proof of mastery.
- [ ] Teacher heatmaps show weak outcomes, misconceptions, low-performing questions and learners needing support.
### Detailed p. 15
- [ ] Early-warning models may estimate disengagement using permitted academic signals; show confidence and evidence.
- [ ] No high-stakes decision or permanent label may rely only on predictive output.
- [ ] Intervention record: reason, evidence, recommended action, owner, due date, status and outcome.
- [ ] Reports: student, guardian, class, subject, attendance, exam, syllabus coverage, intervention, AI usage and operations.
- [ ] PDF/CSV/XLSX export requires permissions, audit and secure expiry.
- [ ] 16. Content and digital asset management
- [ ] Library supports notes, PDF, DOCX, PPTX, image, audio, video, worksheets, lab manuals, links and interactive resources.
- [ ] Upload: map curriculum → validate → malware scan → extract metadata/OCR → preview → review → publish.
- [ ] Search title, extracted text, topic, board, class, subject, language, tags and author.
- [ ] Actions: Upload, Replace Version, Preview, Download if allowed, Rename, Tag, Map, Move, Archive, Restore and Delete with confirmation.
- [ ] Track copyright owner, license, expiry, download policy, watermark and takedown process.
- [ ] Storage lifecycle: quarantine, processing, available, failed, archived; checksum, deduplication, backup and restore tests.
- [ ] 17. Fees, subscriptions and payments
- [ ] Plans: school licence, individual learner, family, institution and AI/video add-ons.
- [ ] Limits: seats, storage, streaming, AI usage, live class capacity, support tier and validity.
- [ ] Checkout: billing details, tax, payment provider, transaction state, invoice and receipt.
- [ ] States: trial, active, past due, grace, suspended, cancelled, expired and refunded.
- [ ] Actions: Compare Plans, Subscribe, Upgrade, Downgrade, Apply Coupon, Pay, Retry, Download Invoice and Request Refund.
- [ ] Keep learner records and lawful academic-history access separate from subscription entitlement.
- [ ] 18. Notifications and integrations
- [ ] In-app and email; optional SMS/WhatsApp through approved providers.
- [ ] Events: class reminder, new lesson, assessment due, result published, chapter unlocked, override approved/rejected, assignment feedback and guardian alert.
- [ ] Preferences: channel, frequency, quiet hours and critical alerts.
### Detailed p. 16
- [ ] Integrations require secure credentials, webhooks, retries, delivery logs and provider abstraction.
- [ ] Optional calendar export/sync and approved identity integrations.
- [ ] 19. UX/UI and button catalogue Global design
- [ ] Role-aware navigation, breadcrumbs, search, filters, pagination and responsive layout.
- [ ] Every button has permission, loading/disabled state, validation, feedback and retry handling.
- [ ] Destructive actions require confirmation and identify affected records.
- [ ] Keyboard navigation, visible focus, semantic labels, contrast, screen-reader support, captions and reduced motion.
- [ ] Empty states explain the situation and provide a useful next action. Module Required actions Authentication Sign In, Register, Verify OTP, Forgot Password, Reset, Show/Hide Password, Sign Out, Revoke Sessions. Student learning Continue, Start Topic, Resume, Bookmark, Add Revision, Play, Pause, Captions, Transcript, Ask Doubt, Practice, Mark Complete. Assessment Start, Previous, Next, Mark Review, Clear, Save & Next, Submit, Confirm, Retry, Review Answers, Report Question. Progression View Score, Why Locked, Revise, Request Review, View Override Status, View Progression History. Faculty Create Lesson, Upload Notes, Generate Video, Create Assessment, Grade, Review Performance, Unlock Next Chapter, Assign Remediation. Override review Submit Override, Approve, Reject with Reason, Request Information, View Audit.
### Detailed p. 17
- [ ] Module Required actions Admin Create, Edit, Invite, Import, Export, Activate, Suspend, Assign Role, Approve, Reject, Publish, Archive, Restore. Billing Compare, Subscribe, Upgrade, Downgrade, Apply Coupon, Pay, Retry, Invoice, Refund. Video studio Generate, Edit Script, Edit Scene, Change Voice, Translate, Preview, Render, Pause, Resume, Cancel, Approve, Publish. Navigation areas Student Teacher Parent School admin Home / Dashboard Dashboard Overview School Dashboard My Subjects My Classes Linked Learners Users & Enrolment Learning / Chapters Curriculum & Lessons Progress Reports Academic Setup Assessments Question Bank & Tests Attendance Timetable Assignments Assignments & Grading Announcements Exams & Policies Live Classes Live Classes Contact Teacher Reports & Analytics AI Tutor / Videos AI Content Studio Notifications Progression Overrides Progress / Profile Learner Insights Profile / Settings Settings & Audit
- [ ] 20. Technical architecture Layer Responsibilities / options Frontend React + TypeScript; responsive role-based applications; accessible component system; typed API client. Backend Node.js + TypeScript modular API; identity, curriculum, learning, assessment, progression, content, live, billing and analytics. Database PostgreSQL with Prisma or equivalent ORM; relational constraints and transactions. Object storage S3-compatible storage for notes, media, recordings and exports; signed URLs and lifecycle. Video Render/transcode workers, HLS/DASH, CDN, captions, adaptive bitrate and DRM where required. Realtime WebSocket/event infrastructure and WebRTC/LiveKit or equivalent. AI Provider gateway, RAG, prompt registry, moderation, evaluation, job queue, caching and cost metering. Operations CI/CD, secrets manager, logs, metrics, traces, backups, alerts and incident management.
- [ ] Start with modular monolith or bounded services; split only when justified by scale/team ownership.
- [ ] Use background queues for AI, rendering, notifications, imports, exports and analytics.
- [ ] Use transactions for assessment finalization, score calculation, progression unlock, grade changes and payment state.
- [ ] Use idempotency keys and unique constraints to prevent duplicate submissions, unlocks and payment captures.
- [ ] Use API versioning, OpenAPI contracts, validation, pagination and consistent error responses.
### Detailed p. 18
- [ ] Separate development, staging and production; no demo credentials/debug routes in production.
- [ ] 21. Database and API requirements Domain Core entities Identity Tenant, School, Campus, User, Role, Permission, UserRole, GuardianLink, ConsentRecord, Session. Academic AcademicYear, Board, BoardVersion, Class, Section, Stream, Subject, SyllabusVersion, Unit, Chapter, Topic, LearningOutcome. Learning Course, Lesson, Activity, Video, Note, Resource, Bookmark, LearnerNote, TopicProgress, RevisionSchedule. Assessment Question, QuestionVersion, Blueprint, Assessment, Item, Attempt, Response, Score, Rubric, Grade, RecheckRequest. Progression ProgressionPolicy, ProgressionRule, Evaluation, ChapterUnlock, FacultyOverride, OverrideApproval, AuditEvent. AI media AIJob, PromptVersion, Storyboard, Scene, GeneratedAsset, NarrationTrack, CaptionTrack, ReviewDecision, ProviderUsage. School ops Timetable, Period, Room, TeacherAllocation, AttendanceSession, AttendanceRecord, CalendarEvent. Governance Notification, SupportTicket, AuditEvent, ModerationAction, Payment, Invoice, Subscription, ExportRequest.
### Detailed p. 19
- [ ] Progression data integrity
- [ ] Store earned marks, maximum marks, exact calculation inputs, finalized attempt ID and evaluation timestamp.
- [ ] Store policy version, threshold, comparison operator, attempt policy and result.
- [ ] Store unlock source as AUTO_SCORE or FACULTY_OVERRIDE.
- [ ] Store override reason, evidence, author, approver, submitted/approved/rejected timestamps and syllabus version.
- [ ] Audit events are append-only; corrections create new events rather than rewriting history. Minimum API domain catalogue Domain Required capabilities Identity Register, login, OTP verify, password reset, current user, session revoke. Curriculum Read boards, years, classes, subjects, chapters, topics; admin create/import/version/publish. Learning Read topic package, update progress, read learner progress, bookmarks. Assessment Create assessment, start attempt, save response, submit, get result, request regrade. Progression Read progression, evaluate after finalized score, create override, approve/reject, read audit. AI/video Create tutor request, content-generation job, video job, job status/cancel, review/publish. Assignments Create assignment, submit, read submissions, grade. Live/attendance Create class, join, create attendance session, update attendance. Admin/billing Tenant/user management, plans, checkout, webhooks, invoices, refunds, reconciliation. Background jobs
- [ ] AI generation states: queued, running, retrying, failed, completed, review-required and published.
- [ ] Video pipeline: storyboard, assets, narration, render, encode, caption, QA and publish.
- [ ] Notifications: render, send, retry, delivery status and dead-letter handling.
- [ ] Progression: idempotent evaluation after score finalization; transactionally unlock; notify after commit.
- [ ] Analytics: scheduled aggregation with traceable source events.
- [ ] 22. Security, privacy and child safety
- [ ] Password hashing, optional MFA, secure OTP, session expiry, refresh-token rotation and device controls.
- [ ] TLS, encryption at rest, managed secrets, key rotation, signed URLs and least-privilege service accounts.
- [ ] Tenant isolation at service/query layer; automated cross-tenant access tests.
- [ ] Rate limiting, input validation, output encoding, CSRF/XSS/SQL protections, upload validation and malware scanning.
- [ ] Moderated communication, abuse reporting, escalation, age-appropriate AI and guardian controls.
### Detailed p. 20
- [ ] Data minimization, clear notices, retention, correction/export/deletion workflows and vendor agreements.
- [ ] Audit grades, attendance, overrides, permissions, publication, exports, billing and support access.
- [ ] No student data used for model training without lawful basis, transparent notice and required consent.
- [ ] Obtain legal review for applicable Indian privacy, child-data, education, accessibility and payment obligations.
### Detailed p. 21
- [ ] 23. Non-functional requirements Area Acceptance target Performance Agree load profile; target p95 under 500 ms for ordinary cached/read APIs, excluding heavy reports and AI jobs. Availability Define SLOs; target 99.9% monthly for core learning services after production hardening. Scalability Horizontal API/worker scaling; queue-based AI/video workloads; CDN media delivery. Accessibility Target WCAG 2.2 AA: keyboard, captions, transcripts, focus, contrast and reduced motion. Reliability Autosave, idempotent submissions, retryable jobs, backups and recovery drills. Security No unresolved critical/high vulnerabilities before launch; penetration and tenant-isolation tests. Compatibility Responsive desktop/tablet/mobile, major browsers and low-bandwidth support. Observability API/database health, queue depth, video errors, AI spend, notification and security dashboards. AI quality Measure factuality, syllabus alignment, answer correctness, language quality and reviewer rejection rate. Video quality Test audio sync, captions, equations, visual accuracy, playback and adaptive bitrate.
- [ ] 24. Testing, acceptance criteria and release gates Mandatory progression acceptance tests Test Expected result 70.01% Automatic progression granted; next chapter unlocked. 70.00% No automatic unlock; chapter remains locked. 69.99% No automatic unlock; revision/reassessment recommended. 40%; override approved Unlock with FACULTY_OVERRIDE source; original score remains 40%. 40%; approval pending Chapter remains locked until approval. Override rejected Chapter stays locked; reason and audit recorded. Regrade 69% to 72% Recalculate and record new automatic unlock event. Duplicate submit/job Only one valid finalization and unlock event. Unrelated syllabus transfer No unlock carry-over without approved equivalency. Test matrix
- [ ] Boards/classes: all board contexts, Classes 9–12, academic-year rollover, language and subject combinations.
- [ ] Roles: student, guardian, teacher, coordinator, school admin, reviewer, support and super-admin.
- [ ] Devices: desktop, tablet, Android, keyboard-only, screen reader and unstable network.
- [ ] Workflows: enrolment, topic completion, pass/fail, override, reconnect, regrade, guardian unlink and subscription expiry.
- [ ] Security: cross-tenant access, role escalation, upload attack, session theft, unauthorized export and audit tampering. Definition of done
- [ ] Approved user story, acceptance criteria and role/permission mapping.
- [ ] UI states include loading, success, empty, error, offline, forbidden and validation.
- [ ] API validation, authorization, audit and rate limits implemented.
- [ ] Unit, integration, end-to-end, accessibility and security tests pass.
- [ ] Monitoring, runbooks, backup, rollback and documentation completed. Release gates
- [ ] Academic: syllabus and board assessment blueprint validated.
### Detailed p. 22
- [ ] Progression: all strict threshold and override tests pass.
- [ ] Safety/privacy: child protection, consent, permissions and AI guardrails approved.
- [ ] Engineering: performance, security, reliability and accessibility targets pass.
- [ ] Operations: monitoring, incident response, support, backup and restore ready.
### Detailed p. 23
- [ ] 25. Delivery roadmap and team responsibilities Phase Deliverables Owners 0 Discovery Personas, journeys, curriculum policy, backlog, acceptance criteria. Product owner, academic lead, UX. 1 Foundation Tenant, identity, RBAC, design system, database, CI/CD, audit, Architect, backend, frontend, DevOps, QA. monitoring. 2 Academic core Board/class/curriculum, enrolment, timetable, portal shells. Backend, frontend, academic team. 3 Learning Topic room, player, notes, practice, progress, assignments, notifications. Frontend, backend, content, QA. 4 Assessment Question bank, exam engine, strict >70% unlock, faculty override, audit. Backend, frontend, academic, QA. 5 AI suite Tutor, RAG, generation, study planner, moderation and evaluation. AI/ML, backend, academic reviewers. 6 Video studio Storyboard, scenes, narration, rendering, captions, review and publish. AI/media, frontend, backend. 7 School ops Guardian, reporting, billing, support and integrations. Frontend, backend, DevOps, QA. 8 Production Load/security/accessibility, training, monitoring and launch. All leads. Suggested team responsibilities
- [ ] Product owner/business analyst: requirements, priorities, acceptance and decisions.
- [ ] Academic lead/reviewers: board accuracy, content quality, assessment blueprints and approvals.
- [ ] UX/UI: journeys, prototypes, design system and accessibility.
- [ ] Frontend: portals, learning interfaces, dashboards and responsive states.
- [ ] Backend: APIs, domain logic, database, permissions, progression and integrations.
- [ ] AI/ML: tutor, retrieval, content generation, evaluation and media pipeline.
- [ ] Video/media: animation templates, render orchestration, streaming and captions.
- [ ] QA: functional, regression, integration, accessibility, performance and security.
- [ ] DevOps/SRE: environments, CI/CD, monitoring, secrets, backups, incident response and scale. Appendix A. Core end-to-end workflows A1. Student progression Login → choose board/class/year → open subject and chapter → complete topic learning package → submit required topic assessment → system finalizes score → if score >70%, unlock next chapter → otherwise keep locked and recommend revision → faculty may review overall performance and submit override → approval if required → unlock → retain progression history. A2. Teacher content publishing Select curriculum mapping → create lesson or AI draft → edit and validate → submit for review → reviewer approves → schedule/publish → student sees content → analytics capture usage and feedback. A3. Animated video Topic selection → approved source retrieval → storyboard → scene plan → animation and narration → render → captions/transcript → QA → teacher review → publish → measure learning impact. A4. Faculty override Open student performance → review assessment, assignments, participation and practical evidence → select next chapter → enter reason/evidence → submit → coordinator approval if required → unlock → notify → immutable audit record. Appendix B. Minimum launch checklist
- [ ] Tenant, school, academic year and board configuration complete.
### Detailed p. 24
- [ ] Official syllabus validated for every launch board/class/subject.
- [ ] Student, teacher, parent and admin permissions tested.
- [ ] Student learning and teacher publishing journeys work end to end.
- [ ] Strict >70% tested at 70.01%, 70.00% and 69.99%.
- [ ] Faculty override, approval, reason capture and audit history tested.
### Detailed p. 25
- [ ] Assessment autosave, grading, regrade and result publication tested.
- [ ] AI tutor has grounding, moderation, uncertainty and teacher escalation.
- [ ] Video generation includes review, captions, transcript and licensed assets.
- [ ] Live classes, attendance, notifications and support flows tested.
- [ ] Privacy, child safety, tenant isolation and secure media access reviewed.
- [ ] Backups, restore, monitoring, incident response and rollback verified.
- [ ] Teacher/admin training and support documentation ready. END OF REQUIREMENTS DOCUMENT. The mandatory baseline includes board-specific curriculum separation, strict greater-than-70% automatic progression, audited faculty override, and human review of AI-generated academic content.
