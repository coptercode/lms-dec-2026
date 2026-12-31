# LMS Project (Monorepo)

Multi-tenant Learning Management System for Indian schools (initial prototype migrated from Google AI Studio into an npm workspaces monorepo).

- **Supported Boards (target):** TN State Board, CBSE, ICSE, ISC
- **Target Roles (6):** Student, Teacher, Parent, School Admin, Academic Coordinator, Super Admin

> **Current Phase:** Phase 0.2 — Monorepo Migration (local UI prototype with mock data; no database connection, no authentication, and external Gemini AI calls disabled by default).

## Workspace Structure

```text
LMS-Project/
├── apps/
│   ├── web/            # React 19 + TypeScript + Vite 8 + Tailwind CSS v4 (port 5173)
│   └── api/            # Node.js + Express 4 + TypeScript backend (port 3001, no Vite)
├── packages/
│   └── shared/         # Shared TypeScript interfaces & future validation schemas
├── scripts/
│   └── dev.mjs         # Cross-platform runner for api + web dev servers
├── package.json        # npm workspaces root scripts
├── .env.example        # Environment variable template
└── .gitignore
```

## Prerequisites

- Node.js `>= 22.12.0` (tested on `v24.18.0`)
- npm `>= 10` (tested on `11.16.0`)

## Local Development

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Build the shared package and run both dev servers (frontend on `127.0.0.1:5173`, backend on `127.0.0.1:3001`):

   ```bash
   npm run build:shared
   npm run dev
   ```

   - **Frontend:** `http://127.0.0.1:5173`
   - **Backend API:** `http://127.0.0.1:3001`
   - **Health check (direct):** `http://127.0.0.1:3001/api/health`
   - **Health check (via Vite proxy):** `http://127.0.0.1:5173/api/health`

   The Vite dev server proxies all `/api/*` requests to `http://127.0.0.1:3001`.

3. Run servers individually if needed:

   ```bash
   npm run dev:api
   npm run dev:web
   ```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts `apps/api` and `apps/web` together on `127.0.0.1` |
| `npm run dev:api` | Starts only the Express API server (`127.0.0.1:3001`) |
| `npm run dev:web` | Starts only the Vite frontend server (`127.0.0.1:5173`) |
| `npm run typecheck` | Builds `@lms/shared` and type-checks all 3 workspaces |
| `npm run lint` | Alias for `npm run typecheck` |
| `npm run build` | Builds `@lms/shared`, `@lms/api`, and `@lms/web` |
| `npm run start:api` | Runs the compiled API server (`apps/api/dist/server.js`) |
| `npm run clean` | Removes `dist/` build outputs across workspaces (Windows-safe) |

## AI Tutor Baseline Safety

External Gemini API calls are **disabled by default** (`ENABLE_AI_TUTOR="false"`). The AI Tutor drawer UI can still be inspected locally; `POST /api/tutor` returns HTTP `503` without making external requests.
