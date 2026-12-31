import 'dotenv/config';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';
import { BoardCode, Medium, RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx] ?? 0;
}

async function main(): Promise<void> {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  if (!testDbUrl || !testDbUrl.includes('/lms_test')) {
    throw new Error('Load test MUST use TEST_DATABASE_URL pointing to lms_test only.');
  }

  // Rate limits adjusted ONLY for this in-process load-test instance.
  const env = parseEnv({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: testDbUrl,
    RATE_LIMIT_MAX: '100000',
    AUTH_RATE_LIMIT_MAX: '10000',
  });

  const prisma = createPrismaClient(testDbUrl);
  const app = createApp({
    env,
    checkReady: () => checkDatabaseReady(prisma),
    prisma,
    messageSender: new MockAuthMessageSender('test'),
    storage: new LocalStorageAdapter(env.LOCAL_STORAGE_DIR, env.STORAGE_SIGNING_SECRET),
    scanner: new MockMalwareScanner('test'),
  });

  const runId = crypto.randomUUID().slice(0, 8);
  const pass = 'Str0ng!Pass#2026';
  const pwHash = await hashPassword(pass);

  // Seed realistic test volume: 1 school, 100 users, 1 syllabus with 10 units & 50 topics
  const board = await prisma.board.findUniqueOrThrow({ where: { code: BoardCode.CBSE } });
  const cls = await prisma.class.findFirstOrThrow({ where: { level: 10 } });
  const school = await prisma.school.create({
    data: { code: `LOAD-${runId}`, name: `Load Test School ${runId}` },
  });
  const studentRole = await prisma.role.findUniqueOrThrow({ where: { code: RoleCode.STUDENT } });
  const usersData = Array.from({ length: 100 }, (_, i) => ({
    email: `load-stu-${String(i)}-${runId}@test.local`,
    fullName: `Load Student ${String(i)}`,
    passwordHash: pwHash,
    schoolId: school.id,
    status: UserStatus.ACTIVE,
  }));
  await prisma.user.createMany({ data: usersData });
  const seededUsers = await prisma.user.findMany({
    where: { schoolId: school.id },
    select: { id: true, email: true },
  });
  await prisma.userRole.createMany({
    data: seededUsers.map((u) => ({ userId: u.id, roleId: studentRole.id, schoolId: school.id })),
  });

  const subject = await prisma.subject.create({
    data: {
      boardId: board.id,
      code: `LOAD-SUB-${runId}`,
      name: 'Load Subject',
      subjectType: 'COMPULSORY',
    },
  });
  const syllabus = await prisma.syllabusVersion.create({
    data: {
      boardId: board.id,
      classId: cls.id,
      subjectId: subject.id,
      medium: Medium.ENGLISH,
      academicYearLabel: `2026-27-${runId}`,
      title: `Load Syllabus ${runId}`,
      versionNumber: 1,
      status: 'PUBLISHED',
      createdById: seededUsers[0]?.id ?? '',
    },
  });
  for (let u = 0; u < 5; u += 1) {
    const unit = await prisma.unit.create({
      data: {
        syllabusVersionId: syllabus.id,
        code: `U${String(u + 1)}`,
        title: `Unit ${String(u + 1)}`,
        sequenceOrder: u + 1,
      },
    });
    for (let c = 0; c < 4; c += 1) {
      const chapter = await prisma.chapter.create({
        data: {
          syllabusVersionId: syllabus.id,
          unitId: unit.id,
          code: `C${String(u * 4 + c + 1)}`,
          title: `Chapter ${String(u * 4 + c + 1)}`,
          sequenceOrder: c + 1,
        },
      });
      await prisma.topic.createMany({
        data: Array.from({ length: 3 }, (_, t) => ({
          syllabusVersionId: syllabus.id,
          chapterId: chapter.id,
          code: `T${String(u * 12 + c * 3 + t + 1)}`,
          title: `Topic ${String(t + 1)}`,
          sequenceOrder: t + 1,
          topicKey: crypto.randomUUID(),
        })),
      });
    }
  }

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${String(port)}`;

  // Authenticate 20 distinct users for concurrent load
  const activeUsers = seededUsers.slice(0, 20);
  const tokens: string[] = [];
  for (const u of activeUsers) {
    const resp = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: u.email, password: pass }),
    });
    if (!resp.ok) throw new Error(`Login failed for load user: ${String(resp.status)}`);
    const body = (await resp.json()) as { accessToken: string };
    tokens.push(body.accessToken);
  }

  const paths = [
    '/api/v1/users/me',
    '/api/v1/curriculum/boards',
    '/api/v1/curriculum/subjects',
    '/health/ready',
  ];
  const concurrency = 20;
  const requestsPerWorker = 15;
  const totalRequests = concurrency * requestsPerWorker;
  const latencies: number[] = [];
  let errors = 0;

  const startedAt = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async (_, w) => {
      const token = tokens[w % tokens.length] ?? '';
      for (let i = 0; i < requestsPerWorker; i += 1) {
        const p = paths[(w + i) % paths.length] ?? '/health/ready';
        const t0 = performance.now();
        try {
          const resp = await fetch(`${baseUrl}${p}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!resp.ok) errors += 1;
        } catch {
          errors += 1;
        } finally {
          latencies.push(performance.now() - t0);
        }
      }
    }),
  );
  const totalMs = performance.now() - startedAt;

  latencies.sort((a, b) => a - b);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const p99 = percentile(latencies, 99);
  const errorRate = (errors / totalRequests) * 100;

  const [dbUsers, dbTopics] = await Promise.all([prisma.user.count(), prisma.topic.count()]);

  console.log(
    JSON.stringify(
      {
        database: 'lms_test',
        dataSize: { totalUsersInDb: dbUsers, totalTopicsInDb: dbTopics, seededThisRun: { users: 100, units: 5, chapters: 20, topics: 60 } },
        concurrency,
        totalRequests,
        errors,
        errorRatePercent: Number(errorRate.toFixed(2)),
        totalDurationMs: Number(totalMs.toFixed(1)),
        latencyMs: {
          p50: Number(p50.toFixed(1)),
          p95: Number(p95.toFixed(1)),
          p99: Number(p99.toFixed(1)),
        },
        targetP95Under500Ms: p95 < 500,
      },
      null,
      2,
    ),
  );

  server.close();
  await prisma.$disconnect();

  if (p95 >= 500 || errors > 0) {
    process.exit(1);
  }
}

void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
