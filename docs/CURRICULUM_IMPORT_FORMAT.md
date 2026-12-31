# Multi-Board Curriculum Import Format & Coverage Gap Inventory

This document defines the verified-data import structure for `POST /api/v1/curriculum/import` (`super_admin` only) and records the exact curriculum coverage audited read-only in `lms_db` on **2026-12-30**.

> **Important:** No official board syllabus or examination pattern rules are invented in this repository. Only verified official data should be imported using the endpoint below.

---

## Current `lms_db` Coverage Inventory (Read-Only Audit)

| Board Code | Board Name | Class 9 | Class 10 | Class 11 | Class 12 | Exam Patterns |
|---|---|---|---|---|---|---|
| `TN_STATE` | Tamil Nadu State Board | 0 subjects | 0 subjects | 0 subjects | 0 subjects | 0 |
| `CBSE` | CBSE | 0 subjects | **1 sample** (`MATH-10`, 2 chapters, 2 topics, school-scoped) | 0 subjects | 0 subjects | 0 |
| `ICSE` | ICSE | 0 subjects | 0 subjects | 0 subjects | 0 subjects | 0 |
| `ISC` | ISC | 0 subjects | 0 subjects | 0 subjects | 0 subjects | 0 |

### Existing Preserved Sample Record (`CBSE` / Class 10)
- Subject: `MATH-10` — `Mathematics` *(school-scoped, preserved untouched)*
  - Chapter 1: `Real Numbers` (1 topic)
  - Chapter 2: `Polynomials` (1 topic)

### Missing Official Curriculum Content
- **15 of 16** board × grade combinations currently have **0 subjects, 0 chapters, and 0 topics**.
- **CBSE Class 10** has only 1 partial sample subject (2 chapters, 2 topics) and no global board-wide syllabus.
- **All 4 boards** currently have **0 `ExamPattern` records** configured.

---

## Import Endpoint

- **Method & Path:** `POST /api/v1/curriculum/import`
- **Authorization:** `super_admin` only (`403` for all other roles)
- **Behavior:** Idempotent and **non-destructive**.
  - Existing global subjects (matched case-insensitively by `code` within `gradeLevelId` and `schoolId: null`), chapters (matched by `subjectId` + `orderIndex`), and topics (matched by `chapterId` + `orderIndex`) are **preserved** (never overwritten or deleted).
  - Duplicate subject codes or duplicate `orderIndex` values within the payload are rejected with `400`.
  - Runs atomically inside a PostgreSQL transaction and records a `CURRICULUM_IMPORTED` audit log.

### JSON Payload Structure (Placeholder Example Only)

```json
{
  "boardCode": "TN_STATE",
  "gradeNumber": 10,
  "subjects": [
    {
      "code": "<VERIFIED_SUBJECT_CODE>",
      "name": "<Verified Subject Name>",
      "description": "<Optional official syllabus description>",
      "chapters": [
        {
          "orderIndex": 1,
          "title": "<Verified Chapter Title>",
          "description": "<Optional chapter summary>",
          "topics": [
            {
              "orderIndex": 1,
              "title": "<Verified Topic Title>",
              "contentSummary": "<Optional topic summary>"
            }
          ]
        }
      ]
    }
  ]
}
```

### Supported `boardCode` & `gradeNumber` Values
- `boardCode`: `TN_STATE`, `CBSE`, `ICSE`, `ISC` (or any board created by `super_admin`)
- `gradeNumber`: `9`, `10`, `11`, `12`

### Schema Notes (No Migration Run)
- Current `Board` model has no `isActive` column, and `Subject`/`Chapter` have no `academicYearId` or `curriculumVersion` column.
- Adding `Board.isActive` and syllabus versioning columns would require an additive Prisma migration (awaiting approval if needed).
