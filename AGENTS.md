# Project rules (LMS backend)
- Source of truth: docs/BACKEND_BUILD_PROMPT.md, then docs/LMS_detailed_requirements.pdf.
- Stack: Node.js 24 LTS, TypeScript strict, Express 5, PostgreSQL, Prisma 7 (pinned, not 8), Zod, Vitest, Supertest, Pino.
- Work one phase at a time. Show a plan and wait for approval. Stop after each phase.
- A phase is done only when typecheck and tests pass. Paste the real command output.
- Never commit or print .env or secrets. Ask before dropping or resetting a database.
- Authorize every endpoint on the server, scoped by tenant (school).
- Progression passes only if score is STRICTLY greater than the threshold (default 70). Never round.
- AI output is never published without human review.
