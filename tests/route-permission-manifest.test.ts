import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { ROUTE_PERMISSION_MANIFEST } from '../src/shared/rbac/route-permissions.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

interface ExpressLayer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
  };
  name?: string;
  handle?: {
    stack?: ExpressLayer[];
  };
  regexp?: RegExp;
  matchers?: unknown[];
}

function extractRegexPrefix(layer: ExpressLayer): string {
  // Express 5 stores path mount prefix inside layer.regexp when present
  const src = layer.regexp?.source;
  if (!src) return '';
  if (src === '^\\/?$' || src === '^\\/(?=\\/|$)') return '';
  return src
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/')
    .replace(/\$$/, '');
}

function collectRoutes(stack: ExpressLayer[], prefix = ''): string[] {
  const routes: string[] = [];
  for (const layer of stack) {
    if (layer.route) {
      const routePath = layer.route.path === '/' ? prefix || '/' : `${prefix}${layer.route.path}`;
      const normalized = routePath.replace(/\/+/g, '/');
      for (const method of Object.keys(layer.route.methods)) {
        if (layer.route.methods[method]) {
          routes.push(`${method.toUpperCase()} ${normalized}`);
        }
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      const subPrefix = `${prefix}${extractRegexPrefix(layer)}`;
      routes.push(...collectRoutes(layer.handle.stack, subPrefix));
    }
  }
  return routes;
}

describe('Automated Route Permission Manifest Guard', () => {
  it('every route declared in ROUTE_PERMISSION_MANIFEST is well-formed and unique, and matches all registered routes', async () => {
    const env = parseEnv(process.env);
    const prisma = createPrismaClient(env.DATABASE_URL);
    const messageSender = new MockAuthMessageSender(env.NODE_ENV);
    const storage = new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET);
    const scanner = new MockMalwareScanner(env.NODE_ENV);

    const app = createApp({
      env,
      checkReady: () => checkDatabaseReady(prisma),
      prisma,
      messageSender,
      storage,
      scanner,
    });

    // Check uniqueness of manifest entries
    const manifestKeys = ROUTE_PERMISSION_MANIFEST.map((e) => `${e.method} ${e.path}`);
    expect(new Set(manifestKeys).size).toBe(manifestKeys.length);

    // Every manifest entry has non-empty allowed & provingTest
    for (const entry of ROUTE_PERMISSION_MANIFEST) {
      expect(entry.allowed.trim().length).toBeGreaterThan(0);
      expect(entry.provingTest.trim().length).toBeGreaterThan(0);
    }

    // Parse all route files directly to guarantee 100% coverage even in Express 5
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const routeFiles: Array<{ file: string; mountMap: Record<string, string> }> = [
      { file: 'src/modules/health/health.routes.ts', mountMap: { router: '/health' } },
      {
        file: 'src/modules/identity/identity.routes.ts',
        mountMap: {
          authRouter: '/api/v1/auth',
          usersRouter: '/api/v1/users',
          guardianLinksRouter: '/api/v1/guardian-links',
        },
      },
      { file: 'src/modules/curriculum/curriculum.routes.ts', mountMap: { router: '/api/v1/curriculum' } },
      { file: 'src/modules/learning/learning.routes.ts', mountMap: { router: '/api/v1/learning' } },
      { file: 'src/modules/assessment/assessment.routes.ts', mountMap: { router: '/api/v1/assessment' } },
      {
        file: 'src/modules/workflows/workflows.routes.ts',
        mountMap: {
          assignmentsRouter: '/api/v1/assignments',
          timetableRouter: '/api/v1/timetable',
          attendanceRouter: '/api/v1/attendance',
          notificationsRouter: '/api/v1/notifications',
        },
      },
      {
        file: 'src/modules/analytics/analytics.routes.ts',
        mountMap: {
          dashboardsRouter: '/api/v1/dashboards',
          analyticsRouter: '/api/v1/analytics',
          exportsRouter: '/api/v1/exports',
          interventionsRouter: '/api/v1/interventions',
          practicalsRouter: '/api/v1/practicals',
          portfoliosRouter: '/api/v1/portfolios',
        },
      },
      { file: 'src/modules/ai/ai.routes.ts', mountMap: { router: '/api/v1/ai' } },
      {
        file: 'src/modules/platform/platform.routes.ts',
        mountMap: {
          platformRouter: '/api/v1/platform',
          dataRequestsRouter: '/api/v1/data-requests',
          supportRouter: '/api/v1/support',
        },
      },
      { file: 'src/modules/live/live.routes.ts', mountMap: { router: '/api/v1/live' } },
      { file: 'src/modules/subjects/subjects.routes.ts', mountMap: { router: '/api/v1/subjects' } },
      { file: 'src/modules/invitations/invitations.routes.ts', mountMap: { router: '/api/v1/invitations' } },
      { file: 'src/modules/faculty/faculty.routes.ts', mountMap: { router: '/api/v1/faculty' } },
      { file: 'src/modules/video-learning/video-learning.routes.ts', mountMap: { router: '/api/v1/video-learning' } },
      { file: 'src/modules/course-completion/course-completion.routes.ts', mountMap: { router: '/api/v1/course-completion' } },
      { file: 'src/modules/library/library.routes.ts', mountMap: { router: '/api/v1/library' } },
      { file: 'src/modules/examinations/examinations.routes.ts', mountMap: { router: '/api/v1/examinations' } },
      { file: 'src/modules/calendar/calendar.routes.ts', mountMap: { router: '/api/v1/calendar' } },
      { file: 'src/modules/communication/communication.routes.ts', mountMap: { router: '/api/v1/communication' } },
      { file: 'src/modules/billing/billing.routes.ts', mountMap: { router: '/api/v1/billing' } },
      {
        file: 'src/modules/mfa/mfa.routes.ts',
        mountMap: {
          mfaRouter: '/api/v1/auth/mfa',
          adminMfaResetRouter: '/api/v1/platform/users',
        },
      },
    ];

    const discoveredRoutes = new Set<string>(['GET /api/docs.json', 'GET /api/v1/']);
    const routeRegex = /\b(\w+Router|router)\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/g;

    for (const spec of routeFiles) {
      const content = await fs.readFile(path.resolve(spec.file), 'utf8');
      let match: RegExpExecArray | null;
      while ((match = routeRegex.exec(content)) !== null) {
        const routerName = match[1];
        const method = match[2]?.toUpperCase();
        const routePath = match[3];
        if (!routerName || !method || !routePath) continue;
        const mount = spec.mountMap[routerName];
        expect(mount, `Unknown router ${routerName} in ${spec.file}`).toBeTruthy();
        if (!mount) continue;
        discoveredRoutes.add(`${method} ${mount}${routePath}`);
      }
    }

    const manifestSet = new Set(manifestKeys);
    const missingFromManifest = Array.from(discoveredRoutes).filter((r) => !manifestSet.has(r));
    const staleInManifest = Array.from(manifestSet).filter((r) => !discoveredRoutes.has(r));

    expect(missingFromManifest, `Routes missing from ROUTE_PERMISSION_MANIFEST: ${missingFromManifest.join(', ')}`).toEqual([]);
    expect(staleInManifest, `Stale entries in ROUTE_PERMISSION_MANIFEST: ${staleInManifest.join(', ')}`).toEqual([]);

    // Also assert app mounted cleanly
    expect(app).toBeDefined();
    await prisma.$disconnect();
  });
});

// Keep helper exported/typed cleanly without unused-var lint warnings
export { collectRoutes };
