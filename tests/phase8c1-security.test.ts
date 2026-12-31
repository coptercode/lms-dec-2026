import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { RoleCode, UserStatus } from '../src/generated/prisma/client.js';
import { computeTotpCode } from '../src/shared/auth/mfa.js';
import { hashPassword } from '../src/shared/auth/password.js';
import { parseEnv } from '../src/shared/config/env.js';
import { checkDatabaseReady, createPrismaClient } from '../src/shared/db/prisma.js';
import { MockAuthMessageSender } from '../src/shared/notifications/auth-message-sender.js';
import { MockMalwareScanner } from '../src/shared/scanning/malware-scanner.js';
import { LocalStorageAdapter } from '../src/shared/storage/storage.js';

const env = parseEnv({
  ...process.env,
  RATE_LIMIT_MAX: '1000',
  AUTH_RATE_LIMIT_MAX: '500',
  TRUST_PROXY: 'false',
});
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

const runId = crypto.randomUUID().slice(0, 8);
const TEST_PASS = 'Str0ng!Pass#2026';

let superAdminId = '';
let superAdminToken = '';
let schoolAdminId = '';
let schoolAdminToken = '';
let schoolId = '';

async function login(email: string, targetApp = app): Promise<string> {
  const res = await request(targetApp)
    .post('/api/v1/auth/login')
    .send({ email, password: TEST_PASS });
  expect(res.status).toBe(200);
  return (res.body as { accessToken: string }).accessToken;
}

async function reauth(token: string, targetApp = app): Promise<void> {
  const res = await request(targetApp)
    .post('/api/v1/auth/reauth')
    .set('Authorization', `Bearer ${token}`)
    .send({ password: TEST_PASS });
  expect(res.status).toBe(200);
}

async function createUser(email: string, roleCode: RoleCode, targetSchoolId: string | null) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
  const user = await prisma.user.create({
    data: {
      email,
      fullName: `User ${roleCode}`,
      passwordHash: await hashPassword(TEST_PASS),
      schoolId: targetSchoolId,
      status: UserStatus.ACTIVE,
    },
  });
  await prisma.userRole.create({
    data: { userId: user.id, roleId: role.id, schoolId: targetSchoolId },
  });
  return user;
}

describe('Phase 8C-1: Security Hardening, MFA, Recovery, Proxy & Worker Separation', () => {
  beforeAll(async () => {
    const school = await prisma.school.create({
      data: { code: `P8C1-${runId}`, name: `Security School ${runId}` },
    });
    schoolId = school.id;

    const sa = await createUser(`p8c1-sa-${runId}@test.local`, RoleCode.SUPER_ADMIN, null);
    superAdminId = sa.id;
    const adm = await createUser(`p8c1-adm-${runId}@test.local`, RoleCode.SCHOOL_ADMIN, schoolId);
    schoolAdminId = adm.id;

    superAdminToken = await login(sa.email);
    schoolAdminToken = await login(adm.email);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('1. MFA enroll, confirm, single-use expiring challenge, replay guard & max-attempt lockout', async () => {
    const enroll = await request(app)
      .post('/api/v1/auth/mfa/enroll')
      .set('Authorization', `Bearer ${schoolAdminToken}`);
    expect(enroll.status).toBe(201);
    const { secret, recoveryCodes } = enroll.body as { secret: string; recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(8);

    const stepNow = Math.floor(Date.now() / 1000 / 30);
    const validCode = computeTotpCode(secret, stepNow);

    const confirm = await request(app)
      .post('/api/v1/auth/mfa/confirm')
      .set('Authorization', `Bearer ${schoolAdminToken}`)
      .send({ code: validCode });
    expect(confirm.status).toBe(200);

    // Issue single-use challenge
    const ch = await request(app)
      .post('/api/v1/auth/mfa/challenge')
      .set('Authorization', `Bearer ${schoolAdminToken}`);
    expect(ch.status).toBe(201);
    const challengeToken = (ch.body as { challengeToken: string }).challengeToken;

    // Replaying same TOTP step is rejected (and increments attempt counter)
    const replay = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: validCode });
    expect(replay.status).toBe(401);

    // Valid next step succeeds once
    const nextCode = computeTotpCode(secret, stepNow + 1);
    const ok = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: nextCode });
    expect(ok.status).toBe(200);

    // Reusing consumed challenge fails
    const reuse = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken, code: computeTotpCode(secret, stepNow + 2) });
    expect(reuse.status).toBe(401);

    // Lockout after 5 bad attempts
    const chLock = await request(app)
      .post('/api/v1/auth/mfa/challenge')
      .set('Authorization', `Bearer ${schoolAdminToken}`);
    const lockToken = (chLock.body as { challengeToken: string }).challengeToken;
    for (let i = 0; i < 5; i += 1) {
      await request(app)
        .post('/api/v1/auth/mfa/verify')
        .send({ challengeToken: lockToken, code: '000000' });
    }
    const locked = await request(app)
      .post('/api/v1/auth/mfa/verify')
      .send({ challengeToken: lockToken, code: computeTotpCode(secret, stepNow + 3) });
    expect(locked.status).toBe(403);

    // Audited self-recovery via one-time recovery code revokes sessions
    const recover = await request(app)
      .post('/api/v1/auth/mfa/recover')
      .set('Authorization', `Bearer ${schoolAdminToken}`)
      .send({ recoveryCode: recoveryCodes[0] });
    expect(recover.status).toBe(200);
    expect((recover.body as { sessionsRevoked: boolean }).sessionsRevoked).toBe(true);
    expect(
      await prisma.auditEvent.count({
        where: { actorId: schoolAdminId, action: 'MFA_DEVICE_RECOVERED_BY_CODE' },
      }),
    ).toBeGreaterThanOrEqual(1);
  });

  it('2. audited SUPER_ADMIN MFA reset works for other users, blocks self-reset, and revokes sessions', async () => {
    const newToken = await login(`p8c1-adm-${runId}@test.local`);
    schoolAdminToken = newToken;

    await reauth(superAdminToken);
    const selfReset = await request(app)
      .post(`/api/v1/platform/users/${superAdminId}/mfa-reset`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Trying self reset' });
    expect(selfReset.status).toBe(403);

    const adminReset = await request(app)
      .post(`/api/v1/platform/users/${schoolAdminId}/mfa-reset`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Confirmed lost authenticator device' });
    expect(adminReset.status).toBe(200);
    expect((adminReset.body as { sessionsRevoked: boolean }).sessionsRevoked).toBe(true);
    expect(
      await prisma.auditEvent.count({
        where: { entityId: schoolAdminId, action: 'MFA_RESET_BY_ADMIN' },
      }),
    ).toBeGreaterThanOrEqual(1);
  });

  it('3. in production, SUPER_ADMIN, SCHOOL_ADMIN and SUPPORT must enrol in MFA before accessing other endpoints', async () => {
    const prodEnv = parseEnv({
      ...process.env,
      NODE_ENV: 'production',
      AUTH_MESSAGE_SENDER: 'disabled',
      MALWARE_SCANNER: 'disabled',
      NOTIFICATION_PROVIDER: 'disabled',
      AI_PROVIDER: 'disabled',
      VIDEO_PROVIDER: 'disabled',
      PAYMENT_PROVIDER: 'disabled',
      MFA_ENCRYPTION_KEY: 'm'.repeat(40),
      PAYMENT_WEBHOOK_SECRET: 'w'.repeat(40),
    });
    const prodApp = createApp({
      env: prodEnv,
      checkReady: () => checkDatabaseReady(prisma),
      prisma,
      messageSender,
      storage,
      scanner,
    });

    const prodToken = await login(`p8c1-sa-${runId}@test.local`, prodApp);
    // Blocked from regular privileged endpoint until MFA enrolled
    const blocked = await request(prodApp)
      .get('/api/v1/platform/schools')
      .set('Authorization', `Bearer ${prodToken}`);
    expect(blocked.status).toBe(403);
    expect(JSON.stringify(blocked.body)).toContain('MFA_ENROLLMENT_REQUIRED');

    // Allowed to access /auth/mfa/enroll to enrol
    const enrollAllowed = await request(prodApp)
      .post('/api/v1/auth/mfa/enroll')
      .set('Authorization', `Bearer ${prodToken}`);
    expect(enrollAllowed.status).toBe(201);
  });

  it('4. trusted proxy false prevents bypassing rate limits with fake X-Forwarded-For headers', async () => {
    const strictEnv = parseEnv({
      ...process.env,
      RATE_LIMIT_MAX: '2',
      AUTH_RATE_LIMIT_MAX: '500',
      TRUST_PROXY: 'false',
    });
    const strictApp = createApp({
      env: strictEnv,
      checkReady: () => checkDatabaseReady(prisma),
      prisma,
      messageSender,
      storage,
      scanner,
    });

    const r1 = await request(strictApp).get('/api/v1/').set('X-Forwarded-For', '1.1.1.1');
    const r2 = await request(strictApp).get('/api/v1/').set('X-Forwarded-For', '2.2.2.2');
    const r3 = await request(strictApp).get('/api/v1/').set('X-Forwarded-For', '3.3.3.3');
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429); // fake headers did NOT bypass rate limit
  });

  it('5. security headers, CORS allow-list, path traversal guard, and API/worker separation', async () => {
    const res = await request(app)
      .get('/api/v1/')
      .set('Origin', 'https://evil.example.com');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();

    expect(() => storage.resolveSafePath('../../etc/passwd')).toThrow(/traversal/i);

    const serverSrc = await fs.readFile('src/server.ts', 'utf8');
    expect(serverSrc).not.toContain('JobWorker');
    expect(serverSrc).not.toContain('jobWorker.start');

    const backupScript = await fs.readFile('scripts/backup-restore-test.ps1', 'utf8');
    expect(backupScript).toContain('$SourceDb -ne "lms_test"');
  });
});
