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
