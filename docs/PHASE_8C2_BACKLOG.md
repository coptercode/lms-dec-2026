# Phase 8C-2 Backlog (Paused)

This list records every deferred backend capability so none are dropped while the frontend (`E:\lms-frontend`) is built.

- **Billing & plans**
  - Individual and family billing plans.
  - Plan limits enforced for storage, streaming, AI usage, live-class capacity, and support tier.
- **Curriculum**
  - Cross-board equivalency mapping (without merging official syllabi).
- **Student learning & revision**
  - Dedicated student study-plan / dashboard KPI endpoint.
  - Practice modes (timed drill, flashcards, adaptive practice).
  - Mistake notebook & spaced repetition scheduling.
  - Profile device management & language preferences.
- **Governance & access**
  - Temporary delegated access approval workflow (beyond `UserRole.expiresAt`).
- **AI & media**
  - AI translate, concept-map, and flashcard generators.
  - Real RAG vector search.
  - Real video transcoding, HLS/DASH adaptive streaming, and multi-language narration.
- **Assessments & projects**
  - Extra question types: fill-in-the-blank, matching, ordering, assertion-reason.
  - Negative marking, question/option randomization, and student accommodations.
  - Group project per-member contribution records.
- **Content management**
  - OCR / full-text search across extracted content.
  - Checksum-based deduplication & content takedown workflow.
- **Platform operations & integrations**
  - Maintenance banner, release notes, and incident messages.
  - Real SMTP / SMS / WhatsApp providers & calendar export/sync.
  - S3-compatible object storage adapter.
- **Dependency audit follow-ups**
  - Revisit transitive `prisma@7.10.1` (`effect`, `mysql2`) and `exceljs@4.4.0` (`unzipper`, `uuid`) advisories when non-breaking upgrades are available.
