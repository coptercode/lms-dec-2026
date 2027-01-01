# Connect LearnSphere frontend to the Karthi backend

This update is restricted to `frontend/`. It was prepared from the previous Dharshini frontend snapshot including the latest Treasure Quest practice design.

## Local setup
1. Start the Karthi backend (with its own correctly configured database) on port 3000.
2. From the repository root, run `cd frontend`, `npm install`, `npm run build`, then `npm run dev`.
3. Open http://localhost:5173; open http://localhost:3000/api/docs.json to confirm the API contract on your actual running backend.
4. Sign in using development accounts created by the backend. Verify student courses, assessment attempt/submit, teacher dashboard and authorized progression/override flows. Verify logout and expired-session handling.

The development proxy forwards /api to http://localhost:3000; request paths are versioned under /api/v1. For a deployed frontend, configure a same-origin reverse proxy or VITE_API_BASE_URL plus the backend's production origin allowlist.

## Authentication and local practice
The access JWT is kept in sessionStorage (or memory if blocked), sent as Bearer, and cleared on 401/logout. MFA login challenges are supported. An expired access token requires signing in again; refresh tokens are not retained in browser storage. Production MFA enrollment and security hardening remain backend/team work.

Treasure Quest uses local storage only, keyed by student UUID for signed-in learners. The standalone guest game retains its existing guest storage; progress is not automatically assigned to a student account. Each saved game state includes a summary {done, keys, coins}; these local keys and rankings cannot grant exam privileges. Replace the local provider in public/quest-storage.js once the backend defines a real quest contract.

Backend owns academic lock state, assessment scores, override approval and authorization. Teachers cannot read another student's chapter progression via the current backend; their review screen supports an assessment-backed override request instead. Only school admins/coordinators can query such a student's lock state.

## Verification
Run the frontend contract fixture tests (Node 24):
```sh
node --test tests/api-contract.test.mjs
npm run build
```
Fixtures are based on the uploaded Karthi source. They do not replace testing against the running backend with real data.

## Git safety
Before applying the integration patch from your existing Dharshini checkout, use `git status` and `git apply --check <path-to-patch>`. The patch assumes the previously updated Treasure Quest files already exist. Review changes with `git diff -- frontend`. Do not overwrite any uncommitted changes. Stage only intended frontend files, and inspect `git diff --cached --name-only` before committing. Run the live backend checks first, then push to the actual remote Dharshini branch.

## Expanded frontend: requirements and module coverage

Open **All modules** from the dashboard or the left navigation. It automatically adapts to assigned role codes. Student pages have dedicated browsing and learning workflows; additional staff/admin actions are source-derived forms. Use the list/detail records to obtain record IDs, select a record, and choose an action. Complex nested payloads accept JSON; the backend still validates business rules, permissions, scopes and required fields. No data is fabricated; an empty result means the account has no records returned by that endpoint.

Open `REQUIREMENTS_MATRIX.md` for all 26 requirement areas, and `API_COVERAGE.csv` for 354 tracked routes (350 manifest entries + four nested AI routes). Live-session control and billing are provider-dependent in the supplied backend; calendar meeting links are available. Uploaded video playback uses an authenticated Blob fetch (not adaptive HLS). The AI tutor follows the canonical guarded endpoint; assistant chat is deliberately not exposed. Existing Treasure Quest stays local and cannot influence server grading.

### Verify on your Windows machine
In a separate backend directory (not the Dharshini root), prepare the backend owner's development PostgreSQL configuration in .env, then use the existing backend scripts (only use a dedicated development database):
```bat
npm install
copy .env.example .env
REM Edit .env to use a valid development DATABASE_URL and required secrets.
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```
Do not overwrite an existing .env. Do not run migrations or seed against a shared/production database without the database owner's approval. If the backend uses an already-provisioned team database, ask the backend owner for the approved setup and test accounts instead.

Check `http://localhost:3000/api/docs.json` is reachable, then in the frontend:
```bat
npm install
npm run build
node --test tests/*.test.mjs
npm run dev
```
The source build and fixture tests were verified in the workspace. Live backend and browser tests were not available; verify authorized roles, login, access denied responses, exam start/save/resume/submit, assignment attachments, lecture/material playback, and account logout. Do not push until results are confirmed.
